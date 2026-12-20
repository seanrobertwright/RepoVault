//! Windows notifications: when long work ends while the user is in another window, the
//! app tells them which repo it was and how it ended, and nothing more.

mod common;

use repovault_core::{EndedWork, Outcome, SyncOutcome, WorkEnded, date::Timestamp};
use repovault_desktop::{LONG_WORK, Notice, WindowState, notice};

const ELSEWHERE: WindowState = WindowState {
    focused: false,
    minimised: false,
};

/// Work on `acme/alpha` that took `seconds`.
fn ended(work: EndedWork, seconds: i64) -> WorkEnded {
    let started = 1_800_000_000;
    WorkEnded {
        user_id: "ada".to_owned(),
        repo: "acme/alpha".to_owned(),
        work,
        started_at: Timestamp::from_unix_seconds(started).unwrap(),
        ended_at: Timestamp::from_unix_seconds(started + seconds).unwrap(),
    }
}

fn long(work: EndedWork) -> WorkEnded {
    ended(work, 31)
}

#[test]
fn work_that_took_about_30_seconds_or_more_is_told() {
    assert_eq!(LONG_WORK.as_secs(), 30);
    let sync = |seconds| ended(EndedWork::Sync(SyncOutcome::Finished), seconds);

    assert_eq!(notice(&sync(29), ELSEWHERE, LONG_WORK), None);
    assert!(notice(&sync(30), ELSEWHERE, LONG_WORK).is_some());
    assert!(notice(&sync(3600), ELSEWHERE, LONG_WORK).is_some());
}

#[test]
fn it_is_told_only_while_the_window_is_minimised_or_not_in_focus() {
    let sync = long(EndedWork::Sync(SyncOutcome::Finished));
    let window = |focused, minimised| WindowState { focused, minimised };

    assert_eq!(notice(&sync, window(true, false), LONG_WORK), None);
    assert!(notice(&sync, window(false, false), LONG_WORK).is_some());
    assert!(notice(&sync, window(false, true), LONG_WORK).is_some());
    // Windows can report a minimised window as the one in focus.
    assert!(notice(&sync, window(true, true), LONG_WORK).is_some());
}

#[test]
fn failed_work_is_told_too() {
    let failed = [
        EndedWork::Sync(SyncOutcome::Failed),
        EndedWork::Sync(SyncOutcome::FinishedButNotClassified),
        EndedWork::Classify(Outcome::Failed),
        EndedWork::Scan(Outcome::Failed),
    ];
    for work in failed {
        assert!(
            notice(&long(work), ELSEWHERE, LONG_WORK).is_some(),
            "{work:?}"
        );
    }
}

#[test]
fn the_text_names_the_repo_and_how_the_work_ended() {
    let cases = [
        (EndedWork::Sync(SyncOutcome::Finished), "The sync finished."),
        (EndedWork::Sync(SyncOutcome::Failed), "The sync failed."),
        (
            EndedWork::Sync(SyncOutcome::FinishedButNotClassified),
            "The sync finished, but its commits couldn't be classified.",
        ),
        (
            EndedWork::Classify(Outcome::Finished),
            "Its commits are classified.",
        ),
        (
            EndedWork::Classify(Outcome::Failed),
            "Classifying its commits failed.",
        ),
        (
            EndedWork::Scan(Outcome::Finished),
            "The security scan finished.",
        ),
        (
            EndedWork::Scan(Outcome::Failed),
            "The security scan failed.",
        ),
    ];
    for (work, body) in cases {
        assert_eq!(
            notice(&long(work), ELSEWHERE, LONG_WORK),
            Some(Notice {
                title: "acme/alpha".to_owned(),
                body: body.to_owned(),
            }),
            "{work:?}"
        );
    }
}

// The app, end to end: work that ends tells the notifier, unless the user turned it off.
// The test's window is never in focus, and work this short counts as long.

mod app {
    use std::{
        sync::{Arc, Mutex, mpsc},
        time::Duration,
    };

    use repovault_core::{
        DataDir, Database, GitHubUser, NotificationSetting,
        github::GitHub,
        security::{Scans, Started},
    };
    use repovault_desktop::{Notice, Notifier, notify_when_work_ends};
    use tauri::{WebviewUrl, WebviewWindowBuilder, async_runtime::block_on, test::mock_builder};
    use tempfile::TempDir;

    const SHOWN_WITHIN: Duration = Duration::from_secs(10);

    /// Tells the test what it showed, and clicks each one.
    struct Shown(Mutex<mpsc::Sender<Notice>>);

    impl Notifier for Shown {
        fn show(&self, notice: Notice, clicked: Box<dyn Fn() + Send + Sync>) {
            clicked();
            self.0.lock().unwrap().send(notice).unwrap();
        }
    }

    struct App {
        _app: tauri::App<tauri::test::MockRuntime>,
        database: Database,
        scans: Scans,
        shown: mpsc::Receiver<Notice>,
        user_id: String,
        _folder: TempDir,
    }

    fn app() -> App {
        let folder = tempfile::tempdir().unwrap();
        let home = folder.path().join("home");
        std::fs::create_dir_all(&home).unwrap();
        let (database, scans, user_id) = block_on(async {
            let database = Database::open(
                DataDir::open(&folder.path().join("data")).unwrap(),
                crate::common::field_key(),
            )
            .await
            .unwrap();
            let scans = Scans::start_with_home(database.clone(), GitHub::new(None), Some(home))
                .await
                .unwrap();
            let user = GitHubUser {
                id: 101,
                login: "ada".to_owned(),
                name: None,
                email: None,
                avatar_url: None,
            };
            let user_id = database
                .sign_in_with_github(&user, &"token-ada".to_owned().into(), "repo")
                .await
                .unwrap()
                .unwrap();
            (database, scans, user_id)
        });
        let app = repovault_desktop::configure(mock_builder())
            .build(repovault_desktop::context())
            .unwrap();
        WebviewWindowBuilder::new(&app, "main", WebviewUrl::default())
            .build()
            .unwrap();
        let (tell, shown) = mpsc::channel();
        notify_when_work_ends(
            app.handle(),
            &database,
            Arc::new(Shown(Mutex::new(tell))),
            Duration::ZERO,
        );
        App {
            _app: app,
            database,
            scans,
            shown,
            user_id,
            _folder: folder,
        }
    }

    impl App {
        /// Scans the local skills, and waits for the scan to end.
        fn scan(&self) {
            block_on(async {
                let Started::Scan(_) = self.scans.begin_local_skills(&self.user_id).await.unwrap()
                else {
                    panic!("the scan didn't start");
                };
                while !self.scans.running().is_empty() {
                    tokio::time::sleep(Duration::from_millis(20)).await;
                }
            });
        }
    }

    #[test]
    fn work_that_ends_while_the_window_is_not_in_focus_is_told() {
        let app = app();

        app.scan();

        assert_eq!(
            app.shown.recv_timeout(SHOWN_WITHIN).expect("it was told"),
            Notice {
                title: "Local Skills".to_owned(),
                body: "The security scan finished.".to_owned(),
            }
        );
    }

    #[test]
    fn nothing_is_told_once_the_user_turns_them_off() {
        let app = app();
        block_on(
            app.database
                .change_notification_setting(&app.user_id, NotificationSetting { enabled: false }),
        )
        .unwrap();

        app.scan();

        assert!(app.shown.recv_timeout(Duration::from_secs(1)).is_err());
    }
}
