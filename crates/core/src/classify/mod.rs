//! Classifying a saved repo's commits: what kind of change each one is, and which parts
//! of a program it touches. It starts after a sync that brought new commits, or by hand,
//! and runs in the background.
//!
//! The rules are the Next.js version's:
//!
//! 1. A commit whose message starts with `Revert ` or `Revert:` is a `revert`, without
//!    asking anyone.
//! 2. The other commits that aren't merges are sent to Claude Haiku 4.5 in batches of 20,
//!    newest first, with the files each one changed. Before each batch, the user's spend
//!    in the last day plus the batch's cost must stay below their daily limit, or the run
//!    stops there. A batch is marked `classifying` while it is out. A batch that fails
//!    stays that way, so it isn't asked about again until the next run after 65 minutes.
//! 3. A merge (a commit with two or more parents) then takes the type of its first parent,
//!    or `chore`, oldest first, so a merge of a merge sees its parent's type.
//!
//! A commit is classified again only when its classification was made by an older
//! [`CLASSIFYING_VERSION`]. Claude is reached through the `claude` CLI when it can answer,
//! and otherwise through an Anthropic API key: the user's own if Anthropic is their
//! provider, or the installation's. The user's chosen provider plays no other part. With
//! neither, nothing is classified, and the graph shows the commits as unclassified.
//!
//! A row in `ClassifierLock` marks a run, and its primary key lets each repo have only
//! one. A run that a stopped process left is cleaned up when the database is next opened.
//! Every query names the user, through the repo, except that clean-up, which is done for
//! every user.

mod prompt;

use std::{collections::HashMap, sync::Arc};

use chrono::TimeDelta;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{
    Ai, Database, Error,
    ai::{Call, HAIKU, Haiku, HaikuReply},
    database::is_unique_violation,
    date::Timestamp,
    github::{Address, GitHub},
    new_id,
    work::{EndedWork, Outcome, RunningWork, WorkEnded, WorkKind},
};
pub use prompt::CommitType;
use prompt::{CommitInput, DiffFile, TruncatedFiles};

/// Raise it to classify every commit again on the next run.
pub const CLASSIFYING_VERSION: i32 = 1;

/// How many commits Claude is asked about at once.
const BATCH: usize = 20;

/// How long a batch may stay `classifying` before a run asks about its commits again.
const STUCK_AFTER: TimeDelta = TimeDelta::minutes(65);

/// A commit with more files than this, or more changed lines than [`MOST_LINES`], is sent
/// with only its [`FILES_KEPT`] largest files.
const MOST_FILES: usize = 500;
const MOST_LINES: i64 = 10_000;
const FILES_KEPT: usize = 50;

/// What a batch is estimated to cost when the answer doesn't say, in tokens, and what it
/// may cost at most, in US cents, as the Next.js version estimated them.
const PROMPT_TOKENS: i32 = 800;
const TOKENS_PER_COMMIT: i32 = 250;
const ANSWER_TOKENS_PER_COMMIT: i32 = 40;
const ANSWER_TOKENS_PER_EXPLAINED_COMMIT: i32 = 120;
const BATCH_CENTS: i32 = 2;
const EXPLAINED_BATCH_CENTS: i32 = 4;

/// The `modelUsed` of a commit classified without asking anyone.
const REVERT_MODEL: &str = "deterministic-revert";
const MERGE_MODEL: &str = "deterministic-merge";

/// The `status` of a commit in a batch that is out to Claude, and of a labelled one.
const CLASSIFYING: &str = "classifying";
const CLASSIFIED: &str = "classified";

/// The user's repo with a `fullName`, binding the name and then the user.
const REPO_BY_NAME: &str =
    "SELECT id FROM Repo WHERE fullName = ? AND userId = ? ORDER BY rowid LIMIT 1";

/// What `POST /api/classify/repo/{owner}/{name}` answers when the repo is the user's: the
/// classification starts in the background, or is already running.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ClassifyAccepted {
    pub accepted: bool,
    pub repo_id: String,
}

/// What became of a request to classify a repo's commits.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ClassifyStart {
    /// It runs in the background, for the repo with this ID.
    Started(String),
    /// The repo with this ID is being classified already.
    AlreadyRunning(String),
    /// The user has no repo with this name.
    NoRepo,
}

/// A commit that a run hasn't classified yet.
#[derive(sqlx::FromRow)]
struct PendingCommit {
    sha: String,
    message: String,
}

/// One run, for the user's repo `owner/name`.
struct Job {
    user_id: String,
    repo_id: String,
    owner: String,
    name: String,
    /// When the sync that started it started, if a sync did.
    after_sync: Option<Timestamp>,
}

impl Database {
    /// Starts classifying the commits of the user's repo `owner/name` in the background,
    /// unless it is being classified already.
    pub async fn start_classification(
        &self,
        ai: Ai,
        github: Arc<GitHub>,
        user_id: &str,
        owner: &str,
        name: &str,
    ) -> Result<ClassifyStart, Error> {
        let Some(repo_id): Option<String> = sqlx::query_scalar(REPO_BY_NAME)
            .bind(format!("{owner}/{name}"))
            .bind(user_id)
            .fetch_optional(self.pool())
            .await?
        else {
            return Ok(ClassifyStart::NoRepo);
        };
        let job = Job {
            user_id: user_id.to_owned(),
            repo_id,
            owner: owner.to_owned(),
            name: name.to_owned(),
            after_sync: None,
        };
        self.start_locked(ai, github, job).await
    }

    /// Classifies the new commits of the user's repo after a sync that started at
    /// `sync_started_at`, unless it is being classified already. Returns whether it
    /// started. If it did, it ends as the sync, when it ends: see [`WorkEnded`].
    pub(crate) async fn classify_after_sync(
        &self,
        ai: Ai,
        github: Arc<GitHub>,
        user_id: &str,
        repo_id: &str,
        sync_started_at: Timestamp,
    ) -> Result<bool, Error> {
        let Some(full_name): Option<String> =
            sqlx::query_scalar("SELECT fullName FROM Repo WHERE id = ? AND userId = ?")
                .bind(repo_id)
                .bind(user_id)
                .fetch_optional(self.pool())
                .await?
        else {
            return Ok(false);
        };
        let (owner, name) = full_name.split_once('/').unwrap_or((&full_name, ""));
        let job = Job {
            user_id: user_id.to_owned(),
            repo_id: repo_id.to_owned(),
            owner: owner.to_owned(),
            name: name.to_owned(),
            after_sync: Some(sync_started_at),
        };
        let started = self.start_locked(ai, github, job).await?;
        Ok(matches!(started, ClassifyStart::Started(_)))
    }

    /// Takes the lock of the job's repo and runs the job in the background. The lock's
    /// primary key lets only one run per repo take it.
    async fn start_locked(
        &self,
        ai: Ai,
        github: Arc<GitHub>,
        job: Job,
    ) -> Result<ClassifyStart, Error> {
        let inserted = sqlx::query(
            "INSERT INTO ClassifierLock (repoId, startedAt) \
             SELECT id, ? FROM Repo WHERE id = ? AND userId = ?",
        )
        .bind(Timestamp::now())
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(self.pool())
        .await;
        match inserted {
            Ok(done) if done.rows_affected() == 1 => {}
            Ok(_) => return Ok(ClassifyStart::NoRepo),
            Err(error) if is_unique_violation(&error) => {
                return Ok(ClassifyStart::AlreadyRunning(job.repo_id));
            }
            Err(error) => return Err(error.into()),
        }
        let repo_id = job.repo_id.clone();
        self.run_classification(ai, github, job);
        Ok(ClassifyStart::Started(repo_id))
    }

    /// Runs the job, whose lock is held, in the background, and releases the lock at the
    /// end.
    fn run_classification(&self, ai: Ai, github: Arc<GitHub>, job: Job) {
        let work = RunningWork {
            id: new_id(),
            kind: WorkKind::Classify {
                repo: format!("{}/{}", job.owner, job.name),
            },
            started_at: Timestamp::now(),
        };
        let database = self.clone();
        let user_id = job.user_id.clone();
        let repo = format!("{}/{}", job.owner, job.name);
        // A classification that a sync started ends as that sync, which has finished.
        let (ended_work, started_at, failed) = match job.after_sync {
            Some(sync_started_at) => (
                EndedWork::Sync,
                sync_started_at,
                Outcome::SyncedButNotClassified,
            ),
            None => (EndedWork::Classify, work.started_at, Outcome::Failed),
        };
        self.work().start(work, &user_id, async move {
            let outcome = match database.classify(&ai, &github, &job).await {
                Ok(()) => Outcome::Finished,
                Err(error) => {
                    tracing::warn!(repo = job.repo_id, %error, "A classification failed");
                    failed
                }
            };
            if let Err(error) = database.release_classifier(&job.user_id, &job.repo_id).await {
                tracing::error!(repo = job.repo_id, %error, "A classifier lock couldn't be released");
            }
            database.work().ended(WorkEnded {
                user_id: job.user_id.clone(),
                repo,
                work: ended_work,
                outcome,
                started_at,
                ended_at: Timestamp::now(),
            });
        });
    }

    /// Releases the lock of the user's repo.
    async fn release_classifier(&self, user_id: &str, repo_id: &str) -> Result<(), Error> {
        sqlx::query(
            "DELETE FROM ClassifierLock WHERE repoId = ? \
             AND repoId IN (SELECT id FROM Repo WHERE userId = ?)",
        )
        .bind(repo_id)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }

    /// Ends a run that was cancelled: forgets the batch it had out, and releases the lock
    /// of the user's repo `full_name`.
    pub(crate) async fn end_cancelled_classification(
        &self,
        user_id: &str,
        full_name: &str,
    ) -> Result<(), Error> {
        let Some(repo_id): Option<String> = sqlx::query_scalar(REPO_BY_NAME)
            .bind(full_name)
            .bind(user_id)
            .fetch_optional(self.pool())
            .await?
        else {
            return Ok(());
        };
        sqlx::query(
            "DELETE FROM CommitClassification WHERE repoId = ? AND status = ? \
             AND repoId IN (SELECT id FROM Repo WHERE userId = ?)",
        )
        .bind(&repo_id)
        .bind(CLASSIFYING)
        .bind(user_id)
        .execute(self.pool())
        .await?;
        self.release_classifier(user_id, &repo_id).await
    }

    /// Cleans up after runs that a stopped process left: their locks, and the batches they
    /// had out, whose commits the next run asks about again. Only a process that stopped
    /// can have left them, because the data folder's lock lets one process at a time open
    /// the database, and this runs before any classification starts. It names no user
    /// because it is done for all of them. Returns how many runs there were.
    pub(crate) async fn end_unfinished_classifications(&self) -> Result<u64, Error> {
        let mut transaction = self.pool().begin().await?;
        sqlx::query("DELETE FROM CommitClassification WHERE status = ?")
            .bind(CLASSIFYING)
            .execute(&mut *transaction)
            .await?;
        let runs = sqlx::query("DELETE FROM ClassifierLock")
            .execute(&mut *transaction)
            .await?
            .rows_affected();
        transaction.commit().await?;
        Ok(runs)
    }

    async fn classify(&self, ai: &Ai, github: &GitHub, job: &Job) -> Result<(), Error> {
        let Some(haiku) = ai.haiku(&job.user_id).await? else {
            tracing::info!(
                repo = job.repo_id,
                "Commits aren't classified: neither the claude CLI nor an Anthropic key can answer"
            );
            return Ok(());
        };
        sqlx::query(
            "DELETE FROM CommitClassification WHERE repoId = ? AND status = ? \
             AND classifiedAt < ? AND repoId IN (SELECT id FROM Repo WHERE userId = ?)",
        )
        .bind(&job.repo_id)
        .bind(CLASSIFYING)
        .bind(Timestamp::now().plus(-STUCK_AFTER))
        .bind(&job.user_id)
        .execute(self.pool())
        .await?;
        let include_explanation: bool =
            sqlx::query_scalar("SELECT enableAiExplanations FROM UserSettings WHERE userId = ?")
                .bind(&job.user_id)
                .fetch_optional(self.pool())
                .await?
                .unwrap_or(false);

        let pending: Vec<PendingCommit> = sqlx::query_as(
            "SELECT c.sha, c.message FROM \"Commit\" c \
             JOIN Repo r ON r.id = c.repoId AND r.userId = ? \
             LEFT JOIN CommitClassification k ON k.repoId = c.repoId AND k.commitSha = c.sha \
             WHERE c.repoId = ? AND c.unreachable = 0 \
             AND (k.commitSha IS NULL OR k.classifyingVersion < ?) \
             ORDER BY c.committedAt DESC",
        )
        .bind(&job.user_id)
        .bind(&job.repo_id)
        .bind(CLASSIFYING_VERSION)
        .fetch_all(self.pool())
        .await?;
        let parents: HashMap<String, i64> = sqlx::query_as(
            "SELECT p.childSha, count(*) FROM CommitParent p \
             JOIN Repo r ON r.id = p.repoId AND r.userId = ? \
             WHERE p.repoId = ? GROUP BY p.childSha",
        )
        .bind(&job.user_id)
        .bind(&job.repo_id)
        .fetch_all(self.pool())
        .await?
        .into_iter()
        .collect();

        let mut asked = Vec::new();
        let mut merges = Vec::new();
        for commit in pending {
            if commit.message.starts_with("Revert ") || commit.message.starts_with("Revert:") {
                self.label(job, &commit.sha, CommitType::Revert, REVERT_MODEL)
                    .await?;
            } else if parents.get(&commit.sha).copied().unwrap_or(0) >= 2 {
                merges.push(commit.sha);
            } else {
                asked.push(commit);
            }
        }

        let batch_cents = if include_explanation {
            EXPLAINED_BATCH_CENTS
        } else {
            BATCH_CENTS
        };
        for batch in asked.chunks(BATCH) {
            let spend = self.ai_spend(&job.user_id, Timestamp::now()).await?;
            if spend.spend_cents + batch_cents >= spend.cap_cents {
                tracing::info!(
                    repo = job.repo_id,
                    "Classification stopped at the user's daily AI limit"
                );
                return Ok(());
            }
            self.ask_about(ai, github, &haiku, job, batch, include_explanation)
                .await?;
        }

        // Oldest first, so that a merge whose first parent is a merge sees its type.
        for sha in merges.iter().rev() {
            let first_parent: Option<Option<String>> = sqlx::query_scalar(
                "SELECT k.types FROM CommitParent p \
                 JOIN Repo r ON r.id = p.repoId AND r.userId = ? \
                 LEFT JOIN CommitClassification k \
                   ON k.repoId = p.repoId AND k.commitSha = p.parentSha \
                 WHERE p.repoId = ? AND p.childSha = ? AND p.parentIndex = 0",
            )
            .bind(&job.user_id)
            .bind(&job.repo_id)
            .bind(sha)
            .fetch_optional(self.pool())
            .await?;
            let kind = first_parent
                .flatten()
                .and_then(|types| serde_json::from_str::<Vec<CommitType>>(&types).ok())
                .and_then(|types| types.into_iter().next())
                .unwrap_or(CommitType::Chore);
            self.label(job, sha, kind, MERGE_MODEL).await?;
        }
        Ok(())
    }

    /// Asks Claude about one batch, and labels its commits if the answer fits.
    async fn ask_about(
        &self,
        ai: &Ai,
        github: &GitHub,
        haiku: &Haiku,
        job: &Job,
        batch: &[PendingCommit],
        include_explanation: bool,
    ) -> Result<(), Error> {
        let now = Timestamp::now();
        for commit in batch {
            sqlx::query(
                "INSERT INTO CommitClassification (repoId, commitSha, types, domains, modelUsed, \
                                                   status, classifiedAt) \
                 SELECT id, ?, '[]', '[]', ?, ?, ? FROM Repo WHERE id = ? AND userId = ? \
                 ON CONFLICT (repoId, commitSha) DO UPDATE \
                 SET status = excluded.status, classifiedAt = excluded.classifiedAt",
            )
            .bind(&commit.sha)
            .bind(HAIKU)
            .bind(CLASSIFYING)
            .bind(now)
            .bind(&job.repo_id)
            .bind(&job.user_id)
            .execute(self.pool())
            .await?;
        }

        let mut inputs = Vec::with_capacity(batch.len());
        for commit in batch {
            let (files, truncated_files) = self.diff(github, job, &commit.sha).await;
            inputs.push(CommitInput {
                sha: commit.sha.clone(),
                message: commit.message.clone(),
                files,
                truncated_files,
            });
        }

        let commits = i32::try_from(batch.len()).unwrap_or(i32::MAX);
        let estimated_input = PROMPT_TOKENS + commits * TOKENS_PER_COMMIT;
        let instructions = prompt::instructions(include_explanation);
        let data = prompt::data(&inputs);
        let reply = ai.ask_haiku(haiku, &instructions, &data).await;
        let (provider, labels, input_tokens, output_tokens) = match reply {
            Err(error) => {
                tracing::warn!(repo = job.repo_id, %error, "Claude didn't classify a batch");
                (haiku.provider(), None, estimated_input, 0)
            }
            Ok(HaikuReply {
                provider,
                text,
                input_tokens,
                output_tokens,
            }) => {
                let labels = match prompt::read(&text, &inputs) {
                    Ok(labels) => Some(labels),
                    Err(error) => {
                        tracing::warn!(repo = job.repo_id, %error, "A classification was rejected");
                        None
                    }
                };
                let per_commit = if include_explanation {
                    ANSWER_TOKENS_PER_EXPLAINED_COMMIT
                } else {
                    ANSWER_TOKENS_PER_COMMIT
                };
                (
                    provider,
                    labels,
                    input_tokens.unwrap_or(estimated_input),
                    output_tokens.unwrap_or(commits * per_commit),
                )
            }
        };
        self.record_ai_call(
            &job.user_id,
            &Call {
                feature: "classifier",
                provider,
                model: HAIKU,
                input_tokens,
                output_tokens,
            },
        )
        .await?;
        let Some(labels) = labels else {
            return Ok(());
        };
        let now = Timestamp::now();
        for label in labels {
            sqlx::query(
                "UPDATE CommitClassification SET types = ?, domains = ?, explanation = ?, \
                 modelUsed = ?, classifyingVersion = ?, status = ?, classifiedAt = ? \
                 WHERE repoId = ? AND commitSha = ? \
                 AND repoId IN (SELECT id FROM Repo WHERE userId = ?)",
            )
            .bind(serde_json::to_string(&[&label.kind]).expect("strings serialize"))
            .bind(serde_json::to_string(&label.domains).expect("strings serialize"))
            .bind(label.explanation.filter(|_| include_explanation))
            .bind(HAIKU)
            .bind(CLASSIFYING_VERSION)
            .bind(CLASSIFIED)
            .bind(now)
            .bind(&job.repo_id)
            .bind(&label.sha)
            .bind(&job.user_id)
            .execute(self.pool())
            .await?;
        }
        Ok(())
    }

    /// The files a commit changed, as GitHub lists them, and how many were left out of a
    /// large one. No files when GitHub doesn't say.
    async fn diff(
        &self,
        github: &GitHub,
        job: &Job,
        sha: &str,
    ) -> (Vec<DiffFile>, Option<TruncatedFiles>) {
        #[derive(Deserialize)]
        struct Answer {
            #[serde(default)]
            files: Vec<File>,
        }
        #[derive(Deserialize)]
        struct File {
            filename: String,
            additions: Option<i64>,
            deletions: Option<i64>,
            status: Option<String>,
        }
        let address = Address::new(&["repos", &job.owner, &job.name, "commits", sha]);
        let answer = match github.as_user(self, &job.user_id).await {
            Ok(Some(user)) => user.get_json::<Answer>(&address).await.ok(),
            _ => None,
        };
        let files: Vec<DiffFile> = answer
            .map(|answer| answer.files)
            .unwrap_or_default()
            .into_iter()
            .map(|file| DiffFile {
                filename: file.filename,
                additions: file.additions.unwrap_or(0),
                deletions: file.deletions.unwrap_or(0),
                status: file.status.unwrap_or_else(|| "modified".to_owned()),
            })
            .collect();
        let lines = |files: &[DiffFile]| -> i64 {
            files
                .iter()
                .map(|file| file.additions + file.deletions)
                .sum()
        };
        let total = lines(&files);
        if files.len() <= MOST_FILES && total <= MOST_LINES {
            return (files, None);
        }
        let count = files.len();
        let mut kept = files;
        kept.sort_by_key(|file| std::cmp::Reverse(file.additions + file.deletions));
        kept.truncate(FILES_KEPT);
        let omitted = total - lines(&kept);
        (
            kept,
            Some(TruncatedFiles {
                count,
                lines_omitted: omitted,
            }),
        )
    }

    /// Labels a commit without asking anyone.
    async fn label(
        &self,
        job: &Job,
        sha: &str,
        kind: CommitType,
        model: &str,
    ) -> Result<(), Error> {
        let now = Timestamp::now();
        sqlx::query(
            "INSERT INTO CommitClassification (repoId, commitSha, types, domains, modelUsed, \
                                               classifyingVersion, status, classifiedAt) \
             SELECT id, ?, ?, '[]', ?, ?, ?, ? FROM Repo WHERE id = ? AND userId = ? \
             ON CONFLICT (repoId, commitSha) DO UPDATE SET types = excluded.types, \
             domains = excluded.domains, modelUsed = excluded.modelUsed, \
             classifyingVersion = excluded.classifyingVersion, status = excluded.status, \
             classifiedAt = excluded.classifiedAt",
        )
        .bind(sha)
        .bind(serde_json::to_string(&[kind]).expect("strings serialize"))
        .bind(model)
        .bind(CLASSIFYING_VERSION)
        .bind(CLASSIFIED)
        .bind(now)
        .bind(&job.repo_id)
        .bind(&job.user_id)
        .execute(self.pool())
        .await?;
        Ok(())
    }
}
