//! Runs security scans in the background, and keeps track of them.
//!
//! A scan downloads the repo's tarball from GitHub with the user's token, unpacks it into
//! a folder of its own in the data folder, runs the checks, and writes the report. The
//! folder is removed when the scan ends, however it ends, and any left by a process that
//! stopped are removed at the next start.
//!
//! At most two scans run for each user, which the database enforces. Scans that a stopped
//! process left are failed at startup, and scans that stopped changing are failed every
//! few minutes. The program can list the running scans and cancel them.

use std::{
    collections::HashMap,
    fs, io,
    path::PathBuf,
    sync::{Arc, Mutex, Weak},
    time::{Duration, Instant},
};

use serde::Deserialize;
use specta::Type;
use tempfile::TempDir;
use tokio::task::AbortHandle;

use super::{
    checks::{Check, Finding, Group, Severity},
    github_checks,
    reports::{NewReport, ScanResult, StartingStatus},
    results::{SeverityCounts, apply_dismissals, capped, reviewed_score, top_concern},
    scanners::scan_folder,
    skills::audit_local_skills,
    tarball::{MAX_SIZE, unpack},
};
use crate::{
    Database, Error,
    date::Timestamp,
    github::{Address, AsUser, GitHub, GitHubError},
    work::{EndedWork, Outcome, WorkEnded},
};

/// How long one check may take.
const CHECK_LIMIT: Duration = Duration::from_secs(5 * 60);
/// A scan that hasn't changed for this long is stuck.
const STUCK_AFTER: chrono::TimeDelta = chrono::TimeDelta::minutes(30);
/// How often stuck scans are looked for.
const CLEAN_UP_EVERY: Duration = Duration::from_secs(5 * 60);
/// Why a stuck scan failed, as Next.js wrote it.
const ORPHANED: &str =
    "Report was orphaned — server may have restarted during scan. Please re-run.";
const CANCELLED: &str = "The scan was cancelled.";

/// What `POST /api/security/reports` takes.
#[derive(Clone, Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewScan {
    /// The repo on GitHub, as `owner/repo`.
    pub repo_name: Option<String>,
    pub repo_url: Option<String>,
    /// A repo that isn't in the user's vault. GitHub's own checks are skipped for it.
    pub is_external: Option<bool>,
    /// `quick`, `full` or `custom`, as the UI chose. Defaults to `custom`.
    pub preset: Option<String>,
    /// The IDs of the checks to run.
    pub selected_tests: Option<Vec<String>>,
}

/// Why a scan can't start as asked.
#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub enum InvalidScan {
    #[error("Missing required fields")]
    MissingFields,
    #[error("Unknown scan test \"{0}\"")]
    UnknownCheck(String),
    #[error("Only a repo on GitHub can be scanned, so repoName must be owner/repo")]
    NotOnGitHub,
}

/// A scan that can start.
struct ScanRequest {
    repo_name: String,
    repo_url: String,
    is_external: bool,
    preset: String,
    test_ids: Vec<String>,
    checks: Vec<Check>,
}

impl NewScan {
    fn checked(self) -> Result<ScanRequest, InvalidScan> {
        let (Some(repo_name), Some(repo_url), Some(test_ids)) = (
            crate::non_empty(self.repo_name),
            crate::non_empty(self.repo_url),
            self.selected_tests.filter(|tests| !tests.is_empty()),
        ) else {
            return Err(InvalidScan::MissingFields);
        };
        let checks = test_ids
            .iter()
            .map(|id| {
                id.parse()
                    .map_err(|_| InvalidScan::UnknownCheck(id.clone()))
            })
            .collect::<Result<Vec<Check>, _>>()?;
        if owner_and_repo(&repo_name).is_none() {
            return Err(InvalidScan::NotOnGitHub);
        }
        Ok(ScanRequest {
            repo_name,
            repo_url,
            is_external: self.is_external.unwrap_or(false),
            preset: crate::non_empty(self.preset).unwrap_or_else(|| "custom".to_owned()),
            test_ids,
            checks,
        })
    }
}

/// The owner and the name of a repo written as `owner/repo`, in the characters GitHub
/// allows in them.
fn owner_and_repo(name: &str) -> Option<(&str, &str)> {
    let (owner, repo) = name.split_once('/')?;
    let allowed = |part: &str| {
        !part.is_empty()
            && part != "."
            && part != ".."
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    };
    (allowed(owner) && allowed(repo)).then_some((owner, repo))
}

/// The result of asking for a scan.
#[derive(Debug, PartialEq, Eq)]
pub enum Started {
    /// The scan runs in the background, and writes the report with this ID.
    Scan(String),
    /// The user already has two scans running.
    TooMany,
    Invalid(InvalidScan),
}

/// A scan that is running in this process.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RunningScan {
    pub report_id: String,
    pub user_id: String,
    pub repo_name: String,
    pub started_at: Timestamp,
}

struct Running {
    scan: RunningScan,
    abort: AbortHandle,
}

struct Inner {
    database: Database,
    github: GitHub,
    /// The home folder, where a scan of the local skills looks.
    home: Option<PathBuf>,
    running: Mutex<HashMap<String, Running>>,
}

/// What a scan looks at.
enum Job {
    Repo(ScanRequest),
    /// The skills installed in the home folder.
    LocalSkills,
}

/// The name a scan of the local skills gives its report, so the next one finds it.
const LOCAL_SKILLS: &str = "Local Skills";
const LOCAL_SKILLS_TESTS: [&str; 1] = ["skill-audit"];

/// The scans of this process. Clones share them.
#[derive(Clone)]
pub struct Scans {
    inner: Arc<Inner>,
}

impl Scans {
    /// Fails the scans that a stopped process left, removes their folders, and cleans up
    /// stuck scans every few minutes from then on, while these scans exist. GitHub's
    /// tarballs are fetched with `github`. A scan of the local skills looks in the user's
    /// home folder.
    pub async fn start(database: Database, github: GitHub) -> Result<Self, Error> {
        Self::start_with_home(database, github, std::env::home_dir()).await
    }

    /// As [`Self::start`], with the home folder where a scan of the local skills looks.
    pub async fn start_with_home(
        database: Database,
        github: GitHub,
        home: Option<PathBuf>,
    ) -> Result<Self, Error> {
        let folder = database.scans_folder();
        if folder.exists()
            && let Err(error) = fs::remove_dir_all(&folder)
        {
            tracing::warn!(%error, "Couldn't remove the folders that earlier scans left");
        }
        for scan in database.unfinished_security_scans(None).await? {
            database
                .fail_security_scan(&scan.user_id, &scan.report_id, ORPHANED, None)
                .await?;
        }
        let scans = Self {
            inner: Arc::new(Inner {
                database,
                github,
                home,
                running: Mutex::default(),
            }),
        };
        let weak = Arc::downgrade(&scans.inner);
        tokio::spawn(clean_up_regularly(weak));
        Ok(scans)
    }

    /// Starts a scan of the user's, unless they already have two running.
    pub async fn begin(&self, user_id: &str, new: NewScan) -> Result<Started, Error> {
        let request = match new.checked() {
            Ok(request) => request,
            Err(invalid) => return Ok(Started::Invalid(invalid)),
        };
        let report = NewReport {
            repo_name: &request.repo_name,
            repo_url: &request.repo_url,
            is_external: request.is_external,
            preset: &request.preset,
            selected_tests: &request.test_ids,
            status: StartingStatus::Pending,
        };
        let Some(id) = self
            .inner
            .database
            .create_security_report(user_id, &report)
            .await?
        else {
            return Ok(Started::TooMany);
        };
        let repo_name = request.repo_name.clone();
        Ok(Started::Scan(self.spawn(
            id,
            user_id,
            repo_name,
            Job::Repo(request),
        )))
    }

    /// Starts a scan of the skills installed in the home folder, unless the user already
    /// has two scans running. Its report names the home folder as the repo's address.
    pub async fn begin_local_skills(&self, user_id: &str) -> Result<Started, Error> {
        let home = self
            .inner
            .home
            .as_ref()
            .map(|home| home.display().to_string())
            .unwrap_or_default();
        let tests = LOCAL_SKILLS_TESTS.map(str::to_owned);
        let report = NewReport {
            repo_name: LOCAL_SKILLS,
            repo_url: &home,
            is_external: false,
            preset: "custom",
            selected_tests: &tests,
            status: StartingStatus::Running,
        };
        let Some(id) = self
            .inner
            .database
            .create_security_report(user_id, &report)
            .await?
        else {
            return Ok(Started::TooMany);
        };
        Ok(Started::Scan(self.spawn(
            id,
            user_id,
            LOCAL_SKILLS.to_owned(),
            Job::LocalSkills,
        )))
    }

    /// Runs the job in the background, and lists it while it runs. Returns the report's ID.
    /// Once the program quits, the job doesn't run, and the next start fails its report.
    fn spawn(&self, id: String, user_id: &str, repo_name: String, job: Job) -> String {
        let scan = RunningScan {
            report_id: id.clone(),
            user_id: user_id.to_owned(),
            repo_name,
            started_at: Timestamp::now(),
        };
        // Held until the scan is listed, so that it can't end before that, and so that
        // quitting, which closes the work before it lists the scans, can't miss it.
        let mut running = self.inner.running.lock().expect("no thread panics with it");
        if self.inner.database.work().is_closed() {
            tracing::info!(
                report_id = id,
                "Didn't start a scan, because RepoVault is quitting"
            );
            return id;
        }
        let task = tokio::spawn(run(self.inner.clone(), scan.clone(), job));
        running.insert(
            id.clone(),
            Running {
                scan,
                abort: task.abort_handle(),
            },
        );
        id
    }

    /// The scans running in this process.
    pub fn running(&self) -> Vec<RunningScan> {
        let running = self.inner.running.lock().expect("no thread panics with it");
        let mut scans: Vec<RunningScan> = running
            .values()
            .map(|running| running.scan.clone())
            .collect();
        scans.sort_by(|a, b| {
            a.started_at
                .cmp(&b.started_at)
                .then(a.report_id.cmp(&b.report_id))
        });
        scans
    }

    /// Stops a running scan, and fails its report. Returns whether it was running.
    pub async fn cancel(&self, report_id: &str) -> Result<bool, Error> {
        let Some(running) = self.stop(report_id) else {
            return Ok(false);
        };
        self.inner
            .database
            .fail_security_scan(&running.user_id, report_id, CANCELLED, None)
            .await?;
        Ok(true)
    }

    /// Stops every running scan, and fails their reports.
    pub async fn cancel_all(&self) -> Result<(), Error> {
        for scan in self.running() {
            self.cancel(&scan.report_id).await?;
        }
        Ok(())
    }

    /// Deletes the user's report, and stops its scan if it is running. Returns whether
    /// there was one.
    pub async fn delete(&self, user_id: &str, report_id: &str) -> Result<bool, Error> {
        let deleted = self
            .inner
            .database
            .delete_security_report(user_id, report_id)
            .await?;
        if deleted {
            self.stop(report_id);
        }
        Ok(deleted)
    }

    /// Fails the scans that haven't changed for half an hour, and stops those that run
    /// here. Returns how many there were.
    pub async fn clean_up_stuck(&self) -> Result<usize, Error> {
        let before = Timestamp::now().plus(-STUCK_AFTER);
        let stuck = self
            .inner
            .database
            .unfinished_security_scans(Some(&before))
            .await?;
        let mut failed = 0;
        for scan in stuck {
            self.stop(&scan.report_id);
            if self
                .inner
                .database
                .fail_security_scan(&scan.user_id, &scan.report_id, ORPHANED, None)
                .await?
            {
                failed += 1;
            }
        }
        Ok(failed)
    }

    fn stop(&self, report_id: &str) -> Option<RunningScan> {
        let running = self
            .inner
            .running
            .lock()
            .expect("no thread panics with it")
            .remove(report_id)?;
        running.abort.abort();
        Some(running.scan)
    }
}

async fn clean_up_regularly(scans: Weak<Inner>) {
    let mut interval = tokio::time::interval(CLEAN_UP_EVERY);
    interval.tick().await;
    loop {
        interval.tick().await;
        let Some(inner) = scans.upgrade() else {
            return;
        };
        let scans = Scans { inner };
        match scans.clean_up_stuck().await {
            Ok(0) => {}
            Ok(failed) => tracing::info!(failed, "Failed scans that had stopped changing"),
            Err(error) => tracing::error!(%error, "Couldn't clean up stuck scans"),
        }
    }
}

/// Takes a scan off the list when it ends, however it ends.
struct Listed {
    scans: Weak<Inner>,
    report_id: String,
}

impl Drop for Listed {
    fn drop(&mut self) {
        if let Some(scans) = self.scans.upgrade()
            && let Ok(mut running) = scans.running.lock()
        {
            running.remove(&self.report_id);
        }
    }
}

async fn run(inner: Arc<Inner>, scan: RunningScan, job: Job) {
    let _listed = Listed {
        scans: Arc::downgrade(&inner),
        report_id: scan.report_id.clone(),
    };
    let started = Instant::now();
    let scanned = match &job {
        Job::Repo(request) => scan_repo(&inner, &scan, request, started).await,
        Job::LocalSkills => scan_local_skills(&inner, &scan, started).await,
    };
    let outcome = if scanned.is_ok() {
        Outcome::Finished
    } else {
        Outcome::Failed
    };
    if let Err(error) = scanned {
        tracing::error!(%error, report_id = scan.report_id, "A scan failed");
        let failed = inner
            .database
            .fail_security_scan(
                &scan.user_id,
                &scan.report_id,
                &error.to_string(),
                Some(milliseconds(started)),
            )
            .await;
        if let Err(error) = failed {
            tracing::error!(%error, report_id = scan.report_id, "Couldn't fail a scan");
        }
    }
    inner.database.work().ended(WorkEnded {
        user_id: scan.user_id.clone(),
        repo: scan.repo_name.clone(),
        work: EndedWork::Scan,
        outcome,
        started_at: scan.started_at,
        ended_at: Timestamp::now(),
    });
}

fn milliseconds(since: Instant) -> i32 {
    i32::try_from(since.elapsed().as_millis()).unwrap_or(i32::MAX)
}

/// The findings so far, and whether each check passed.
#[derive(Default)]
struct Progress {
    findings: Vec<Finding>,
    passed: Vec<(Check, bool)>,
    completed: i32,
}

impl Progress {
    fn record(&mut self, check: Check, findings: Vec<Finding>) {
        let passed = !findings
            .iter()
            .any(|finding| matches!(finding.severity, Severity::Critical | Severity::High));
        self.findings.extend(findings);
        self.result(check, passed);
    }

    fn fail(&mut self, finding: Finding) {
        let check = finding.test_id.parse().expect("a check's own finding");
        self.findings.push(finding);
        self.result(check, false);
    }

    fn result(&mut self, check: Check, passed: bool) {
        match self.passed.iter_mut().find(|(other, _)| *other == check) {
            Some((_, result)) => *result = passed,
            None => self.passed.push((check, passed)),
        }
        self.completed += 1;
    }
}

async fn scan_repo(
    inner: &Inner,
    scan: &RunningScan,
    request: &ScanRequest,
    started: Instant,
) -> Result<(), Error> {
    let database = &inner.database;
    let (user_id, id) = (scan.user_id.as_str(), scan.report_id.as_str());
    database.start_security_scan(user_id, id).await?;
    let github = inner.github.as_user(database, user_id).await?;
    let mut progress = Progress::default();

    let downloads = request
        .checks
        .iter()
        .any(|check| check.group() == Group::Local);
    let folder = if downloads {
        Some(download(inner, github.as_ref(), &request.repo_name).await)
    } else {
        None
    };
    for &check in request
        .checks
        .iter()
        .filter(|check| check.group() == Group::Local)
    {
        match folder
            .as_ref()
            .expect("a check of the files downloads the repo")
        {
            Ok(folder) => match run_check(check, folder.clone()).await {
                Ok(findings) => progress.record(check, findings),
                Err(error) => progress.fail(
                    Finding::new(check, Severity::High, format!("Scanner error: {error}"))
                        .fix("This scan encountered an internal error. Try re-running the report."),
                ),
            },
            Err(reason) => progress.fail(
                Finding::new(
                    check,
                    Severity::High,
                    format!("Scan skipped — download failed: {reason}"),
                )
                .fix(
                    "Check that the repository exists on GitHub and that your GitHub \
                     account can see it, then try again.",
                ),
            ),
        }
        database
            .record_scan_progress(user_id, id, progress.completed)
            .await?;
    }
    for &check in request
        .checks
        .iter()
        .filter(|check| check.group() == Group::GitHub)
    {
        match github.as_ref() {
            Some(github) if !request.is_external => {
                let (owner, repo) =
                    owner_and_repo(&request.repo_name).expect("checked when the scan started");
                match github_checks::run(check, github, owner, repo).await {
                    Ok(findings) => progress.record(check, findings),
                    Err(error) => progress.fail(
                        Finding::new(
                            check,
                            Severity::High,
                            format!("GitHub API scanner error: {error}"),
                        )
                        .fix("Check repository permissions and try again."),
                    ),
                }
            }
            _ => progress.fail(Finding::new(
                check,
                Severity::Medium,
                if request.is_external {
                    "GitHub API scan skipped for external repository"
                } else {
                    "GitHub API scan requires authenticated access — results may be incomplete"
                },
            )),
        }
        database
            .record_scan_progress(user_id, id, progress.completed)
            .await?;
    }
    drop(folder);

    let counts = SeverityCounts::of(&progress.findings);
    let findings = carry_forward(database, scan, capped(progress.findings)).await;
    let count = |passed: bool| {
        let count = progress
            .passed
            .iter()
            .filter(|(_, result)| *result == passed)
            .count();
        i32::try_from(count).unwrap_or(i32::MAX)
    };
    let result = scan_result(
        &counts,
        &findings,
        top_concern(&findings),
        Tests {
            passed: count(true),
            failed: count(false),
            completed: i32::try_from(request.test_ids.len()).unwrap_or(i32::MAX),
        },
        started,
    );
    database.complete_security_scan(user_id, id, &result).await
}

/// How many of a scan's checks passed, failed and ran.
struct Tests {
    passed: i32,
    failed: i32,
    completed: i32,
}

/// The result of a scan with these findings, already carried forward, and these
/// counts of their severities.
fn scan_result(
    counts: &SeverityCounts,
    findings: &[Finding],
    top_concern: Option<String>,
    tests: Tests,
    started: Instant,
) -> ScanResult {
    let grade = counts.grade();
    let (recommendation, recommendation_reason) = grade.recommendation();
    let reviewed = reviewed_score(findings);
    ScanResult {
        score: counts.score(),
        grade: grade.as_str(),
        recommendation,
        recommendation_reason,
        top_concern,
        severity_counts: serde_json::to_string(counts).expect("counts are JSON"),
        tests_passed: tests.passed,
        tests_failed: tests.failed,
        completed_tests: tests.completed,
        duration: milliseconds(started),
        findings: serde_json::to_string(findings).expect("findings are JSON"),
        reviewed_score: reviewed.map(|(score, _)| score),
        reviewed_grade: reviewed.map(|(_, grade)| grade.as_str()),
    }
}

/// Audits the skills in the home folder, and writes the report as Next.js did: one check,
/// all findings kept, and the first finding that isn't only information as the top
/// concern.
async fn scan_local_skills(
    inner: &Inner,
    scan: &RunningScan,
    started: Instant,
) -> Result<(), Error> {
    let database = &inner.database;
    let (user_id, id) = (scan.user_id.as_str(), scan.report_id.as_str());
    let home = inner.home.clone();
    let audited = tokio::task::spawn_blocking(move || match home {
        Some(home) => audit_local_skills(&home).map_err(|error| error.to_string()),
        None => Err("The home folder couldn't be found".to_owned()),
    })
    .await
    .unwrap_or_else(|error| Err(error.to_string()));
    let findings = match audited {
        Ok(findings) => findings,
        Err(reason) => {
            database
                .fail_security_scan(user_id, id, &reason, Some(milliseconds(started)))
                .await?;
            return Ok(());
        }
    };
    let counts = SeverityCounts::of(&findings);
    let failed = findings
        .iter()
        .any(|finding| matches!(finding.severity, Severity::Critical | Severity::High));
    let findings = carry_forward(database, scan, findings).await;
    let first_concern = findings
        .iter()
        .find(|finding| finding.severity != Severity::Info)
        .map(|finding| finding.message.clone());
    let result = scan_result(
        &counts,
        &findings,
        first_concern,
        Tests {
            passed: i32::from(!failed),
            failed: i32::from(failed),
            completed: 1,
        },
        started,
    );
    database.complete_security_scan(user_id, id, &result).await
}

/// Why a scan failed when GitHub refuses the user's token, or the user has none.
const SIGN_IN_AGAIN: &str = "GitHub no longer accepts your sign-in. Sign in with GitHub again";

/// Downloads and unpacks the repo, or says why that failed.
async fn download(
    inner: &Inner,
    github: Option<&AsUser<'_>>,
    repo_name: &str,
) -> Result<Arc<TempDir>, String> {
    let Some(github) = github else {
        return Err(SIGN_IN_AGAIN.to_owned());
    };
    let (owner, repo) = owner_and_repo(repo_name).expect("checked when the scan started");
    let address = Address::new(&["repos", owner, repo, "tarball"]);
    let url = github
        .download_address(&address)
        .await
        .map_err(|error| match error {
            GitHubError::TokenRefused => SIGN_IN_AGAIN.to_owned(),
            error if error.refusal(404).is_some() => {
                format!("GitHub has no repo {repo_name} that your account can see")
            }
            error => error.to_string(),
        })?;
    let folder = inner.database.scans_folder();
    let unpacked = async {
        fs::create_dir_all(&folder)?;
        let dir = Arc::new(
            tempfile::Builder::new()
                .prefix("scan-")
                .tempdir_in(&folder)?,
        );
        let archive = dir.path().join("repo.tar.gz");
        inner
            .github
            .download(&url, &archive, MAX_SIZE)
            .await
            .map_err(|error| error.to_string())?;
        let unpacking = dir.clone();
        tokio::task::spawn_blocking(move || {
            unpack(&archive, &unpacking.path().join("repo")).map_err(|error| error.to_string())?;
            fs::remove_file(&archive).map_err(|error| error.to_string())
        })
        .await
        .map_err(|error| error.to_string())??;
        Ok::<_, DownloadFailure>(dir)
    };
    unpacked.await.map_err(|failure| failure.0)
}

/// Why downloading failed, as the report says it.
struct DownloadFailure(String);

impl From<String> for DownloadFailure {
    fn from(reason: String) -> Self {
        Self(reason)
    }
}

impl From<io::Error> for DownloadFailure {
    fn from(error: io::Error) -> Self {
        Self(format!("the repo couldn't be saved: {error}"))
    }
}

/// Runs a check on the unpacked repo, within its time limit. The folder stays until
/// the check has ended, even one that ran out of time.
async fn run_check(check: Check, folder: Arc<TempDir>) -> Result<Vec<Finding>, String> {
    let task = tokio::task::spawn_blocking(move || scan_folder(check, &folder.path().join("repo")));
    match tokio::time::timeout(CHECK_LIMIT, task).await {
        Ok(Ok(Ok(findings))) => Ok(findings),
        Ok(Ok(Err(error))) => Err(error.to_string()),
        Ok(Err(error)) => Err(error.to_string()),
        Err(_) => Err(format!("Scan {check} timed out")),
    }
}

/// The findings with the dismissals of the user's latest other completed report of the
/// same repo. If that fails, the findings stay as they are, because the scan worked.
async fn carry_forward(
    database: &Database,
    scan: &RunningScan,
    findings: Vec<Finding>,
) -> Vec<Finding> {
    let earlier = database
        .earlier_findings(&scan.user_id, &scan.report_id, &scan.repo_name)
        .await;
    match earlier {
        Ok(Some((earlier_id, Some(text)))) => match serde_json::from_str::<Vec<Finding>>(&text) {
            Ok(earlier) => apply_dismissals(findings, &earlier_id, &earlier),
            Err(error) => {
                tracing::warn!(%error, report_id = scan.report_id, "Couldn't read the earlier report's findings");
                findings
            }
        },
        Ok(_) => findings,
        Err(error) => {
            tracing::warn!(%error, report_id = scan.report_id, "Couldn't carry dismissals forward");
            findings
        }
    }
}
