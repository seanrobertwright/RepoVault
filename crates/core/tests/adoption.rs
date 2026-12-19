//! Opening a database that Prisma made, or that another version of this program did.

mod common;

use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

use common::{DB_PUSH, apply_prisma_migrations, connect, folder, run_sql, schema};
use repovault_core::{DataDir, Database, Error};
use sqlx::{AssertSqlSafe, Connection, migrate::Migrator};
use tempfile::TempDir;

/// What `prisma migrate deploy` makes; `DB_PUSH` is what `prisma db push` makes. A script
/// that 1.x had saved both as SQL.
const MIGRATE_DEPLOY: &str = include_str!("fixtures/migrate-deploy.sql");

const ONE_USER: &str = include_str!("fixtures/one-user.sql");
const SEVERAL_USERS: &str = concat!(
    include_str!("fixtures/one-user.sql"),
    include_str!("fixtures/several-users.sql")
);

/// Starts RepoVault's database in this folder, and stops it again.
async fn open(folder: &Path) -> Result<(), Error> {
    Database::open(DataDir::open(folder)?, common::field_key())
        .await?
        .close()
        .await;
    Ok(())
}

/// Every file in the folder that holds data. Leaves out empty files and the `-shm` file,
/// which SQLite rebuilds and Windows doesn't let anyone read while it's open.
fn files(folder: &Path) -> BTreeMap<String, Vec<u8>> {
    let mut files = BTreeMap::new();
    for entry in fs::read_dir(folder).unwrap() {
        let entry = entry.unwrap();
        let name = entry.file_name().into_string().unwrap();
        if entry.metadata().unwrap().len() > 0 && !name.ends_with("-shm") {
            let bytes = fs::read(entry.path()).unwrap_or_default();
            files.insert(name, bytes);
        }
    }
    files
}

/// Opens a database that must be refused without a change to any file, and returns why.
async fn refusal(folder: &Path) -> String {
    let before = files(folder);
    let message = open(folder).await.unwrap_err().to_string();
    let after = files(folder);
    assert!(
        before.keys().eq(after.keys()),
        "{:?} became {:?}",
        before.keys(),
        after.keys()
    );
    assert!(before == after, "a file changed");
    message
}

async fn texts(file: &Path, query: &str) -> Vec<String> {
    let mut db = connect(file).await;
    let texts = sqlx::query_scalar(AssertSqlSafe(query))
        .fetch_all(&mut db)
        .await
        .unwrap();
    db.close().await.unwrap();
    texts
}

/// Every value in every table RepoVault had before this program, one per line, sorted,
/// because SQLite reads a column through whichever index covers it. Leaves out
/// the GitHub ID of users, which adopting a database fills in, the tokens of linked
/// accounts, which it encrypts, the tables it drops (`upgrade.rs` checks those), and the
/// tables that later migrations add, such as the AI tables that adopting fills from the old ones
/// (`ai_settings.rs` and `ai_search.rs` check those).
async fn rows(file: &Path) -> Vec<String> {
    let columns = texts(
        file,
        "SELECT format('SELECT ''%w.%w ['' || rowid || ''] '' || quote(\"%w\") FROM \"%w\"',
                       t.name, c.name, c.name, t.name)
                || iif(t.name = 'sqlite_sequence', ' WHERE name NOT IN (''ai_usage'', ''ai_embedding'', ''AISettings'', ''AIUsage'', ''Embedding'')', '')
         FROM sqlite_schema t JOIN pragma_table_info(t.name) c
         WHERE t.type = 'table' AND t.name NOT IN ('_prisma_migrations', '_sqlx_migrations')
           AND t.name NOT IN ('auth_session', 'allowlist_entry', 'ai_settings', 'ai_usage',
                                'ai_embedding', 'Session', 'VerificationToken', 'AISettings',
                                'AIUsage', 'Embedding', 'GithubCache')
           AND t.name || '.' || c.name NOT IN ('User.githubId', 'Account.access_token',
                                                 'Account.refresh_token', 'Account.id_token')
         ORDER BY t.name, c.name",
    )
    .await;
    let mut rows = Vec::new();
    for column in columns {
        rows.extend(texts(file, &column).await);
    }
    rows.sort();
    rows
}

#[tokio::test]
async fn a_prisma_database_is_adopted_with_its_rows() {
    for (made_by, tables) in [("migrate deploy", MIGRATE_DEPLOY), ("db push", DB_PUSH)] {
        for (users, data) in [("one user", ONE_USER), ("several users", SEVERAL_USERS)] {
            let folder = folder();
            let file = folder.path().join("dev.db");
            run_sql(&file, tables).await;
            run_sql(&file, data).await;
            let before = rows(&file).await;
            assert!(before.iter().any(|row| row.contains("why I saved it")));

            open(folder.path())
                .await
                .unwrap_or_else(|error| panic!("{made_by}, {users}: {error}"));

            assert_eq!(rows(&file).await, before, "{made_by}, {users}");
            let history = "SELECT name FROM sqlite_schema WHERE name LIKE '\\_%' ESCAPE '\\'
                           AND type = 'table'";
            assert_eq!(
                texts(&file, history).await,
                ["_sqlx_migrations"],
                "{made_by}"
            );
        }
    }
}

#[tokio::test]
async fn an_older_schema_is_refused_with_what_is_missing() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    // Everything before the migration that gave commits a key of two columns.
    apply_prisma_migrations(&file, 12).await;
    run_sql(&file, "INSERT INTO User (id) VALUES ('ada');").await;

    let message = refusal(folder.path()).await;

    assert!(message.contains("dev.db"), "{message}");
    for difference in [
        "column CommitParent.repoId is missing",
        "foreign key CommitParent(repoId, childSha) is missing",
        "foreign key CommitParent(childSha) isn't expected",
    ] {
        assert!(message.contains(difference), "{difference}: {message}");
    }
}

#[tokio::test]
async fn every_kind_of_drift_is_refused_and_listed() {
    // The statement to change, what it becomes, and the difference that must be listed.
    for (statement, changed, difference) in [
        (
            r#"CREATE TABLE "ClassifierLock" ("#,
            r#"CREATE TABLE "Extra" (id TEXT); CREATE TABLE "ClassifierLock" ("#,
            "table Extra isn't expected",
        ),
        (
            r#"CREATE TABLE "ClassifierLock" ("#,
            r#"CREATE TABLE "Renamed" ("#,
            "table ClassifierLock is missing",
        ),
        (
            r#""topics" TEXT,"#,
            r#""topics" TEXT, "rating" INTEGER,"#,
            "column Repo.rating isn't expected",
        ),
        (r#""topics" TEXT,"#, "", "column Repo.topics is missing"),
        (
            r#""topics" TEXT,"#,
            r#""topics" BLOB,"#,
            "column Repo.topics is BLOB, not TEXT",
        ),
        (
            r#""topics" TEXT,"#,
            r#""topics" TEXT NOT NULL,"#,
            "column Repo.topics is TEXT NOT NULL, not TEXT",
        ),
        (
            "'#ff00ff'",
            "'#FF00FF'",
            "column Tag.color is TEXT NOT NULL DEFAULT '#FF00FF', not TEXT NOT NULL DEFAULT '#ff00ff'",
        ),
        (
            r#"PRIMARY KEY ("repoId", "childSha", "parentSha")"#,
            r#"PRIMARY KEY ("repoId", "childSha")"#,
            "column CommitParent.parentSha is TEXT NOT NULL, not TEXT NOT NULL PRIMARY KEY",
        ),
        (
            r#"CONSTRAINT "SyncJob_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE CASCADE"#,
            r#"CONSTRAINT "SyncJob_repoId_fkey" FOREIGN KEY ("repoId") REFERENCES "Repo" ("id") ON DELETE RESTRICT"#,
            "foreign key SyncJob(repoId) is to Repo(id) ON DELETE RESTRICT",
        ),
        (
            r#"CREATE INDEX "Repo_userId_idx" ON "Repo"("userId");"#,
            "",
            "index Repo_userId_idx is missing",
        ),
        (
            r#"CREATE UNIQUE INDEX "Repo_githubId_key""#,
            r#"CREATE INDEX "Repo_githubId_key""#,
            "index Repo_githubId_key is on Repo(githubId), not UNIQUE on Repo(githubId)",
        ),
        (
            r#""committedAt" DESC"#,
            r#""committedAt""#,
            "index Commit_repoId_committedAt_idx is on Commit(repoId, committedAt), \
             not on Commit(repoId, committedAt DESC)",
        ),
        (
            r#"ON "Repo"("userId");"#,
            r#"ON "Repo"("userId") WHERE "isFork";"#,
            "index Repo_userId_idx is on Repo(userId) WHERE ..., not on Repo(userId)",
        ),
        (
            r#""fullName" TEXT NOT NULL,"#,
            r#""fullName" TEXT NOT NULL UNIQUE,"#,
            "unique constraint Repo(fullName) isn't expected",
        ),
        (
            r#""fullName" TEXT NOT NULL,"#,
            r#""fullName" TEXT NOT NULL CHECK ("fullName" <> ''),"#,
            "table Repo is a table with CHECK, not a plain table",
        ),
        (
            r#"PRIMARY KEY AUTOINCREMENT DEFAULT 1"#,
            r#"PRIMARY KEY DEFAULT 1"#,
            "table AISettings is a plain table, not a table with AUTOINCREMENT",
        ),
        (
            r#"CREATE INDEX "Repo_userId_idx""#,
            r#"CREATE TRIGGER "Keep" BEFORE DELETE ON "Repo" BEGIN SELECT RAISE(ABORT, 'no'); END;
               CREATE INDEX "Repo_userId_idx""#,
            "trigger Keep isn't expected",
        ),
    ] {
        assert!(DB_PUSH.contains(statement), "{statement}");
        let folder = folder();
        let file = folder.path().join("dev.db");
        run_sql(&file, &DB_PUSH.replacen(statement, changed, 1)).await;

        let message = refusal(folder.path()).await;

        assert!(message.contains(difference), "{difference}: {message}");
        // Nothing is listed for the parts that are the same, or twice.
        assert!(message.matches("\n- ").count() <= 3, "{message}");
    }
}

#[tokio::test]
async fn formatting_and_column_order_do_not_matter() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    let table = "CREATE TABLE \"Tag\" (
    \"id\" TEXT NOT NULL PRIMARY KEY,
    \"name\" TEXT NOT NULL,
    \"color\" TEXT NOT NULL DEFAULT '#ff00ff',
    \"userId\" TEXT NOT NULL,
    \"createdAt\" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT \"Tag_userId_fkey\" FOREIGN KEY (\"userId\") REFERENCES \"User\" (\"id\") ON DELETE CASCADE ON UPDATE CASCADE
);";
    assert!(DB_PUSH.contains(table));
    let reformatted = "create table Tag (createdAt datetime default CURRENT_TIMESTAMP not null,
        -- Check the collation of `name`
        userId text not null references User (id) on update cascade on delete cascade,
        [color] text not null default '#ff00ff', name text not null, /* check */
        id text primary key not null);";
    run_sql(&file, &DB_PUSH.replacen(table, reformatted, 1)).await;

    open(folder.path())
        .await
        .unwrap_or_else(|error| panic!("{error}"));
}

/// Copies a folder's files to a new one. If a program has the database open, the copy is
/// what is left when that program is killed.
fn copy_of(from: &Path) -> TempDir {
    let copy = folder();
    for (name, bytes) in files(from) {
        fs::write(copy.path().join(name), bytes).unwrap();
    }
    copy
}

/// A folder with the Prisma database of a program that was killed. Its last changes are
/// only in the -wal file.
async fn killed_in_wal_mode(tables: &str, data: &str) -> TempDir {
    let running = folder();
    let mut db = connect(&running.path().join("dev.db")).await;
    for sql in ["PRAGMA journal_mode = WAL", tables, data] {
        sqlx::raw_sql(AssertSqlSafe(sql))
            .execute(&mut db)
            .await
            .unwrap();
    }
    let killed = copy_of(running.path());
    db.close().await.unwrap();
    let wal = fs::metadata(killed.path().join("dev.db-wal")).unwrap();
    assert!(wal.len() > 0);
    killed
}

#[tokio::test]
async fn changes_that_are_only_in_the_wal_file_are_adopted() {
    let folder = killed_in_wal_mode(MIGRATE_DEPLOY, ONE_USER).await;
    open(folder.path()).await.unwrap();
    let names = texts(&folder.path().join("dev.db"), "SELECT name FROM User").await;
    assert_eq!(names, ["Ada"]);
}

#[tokio::test]
async fn refusing_a_database_leaves_its_wal_file_alone() {
    let drifted = format!("{MIGRATE_DEPLOY} DROP INDEX Repo_userId_idx;");
    let folder = killed_in_wal_mode(&drifted, ONE_USER).await;
    let message = refusal(folder.path()).await;
    assert!(
        message.contains("index Repo_userId_idx is missing"),
        "{message}"
    );
}

/// The backups in the folder, oldest first.
fn backups(folder: &Path) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(folder.join("backups")) else {
        return Vec::new();
    };
    let mut files: Vec<_> = entries.map(|entry| entry.unwrap().path()).collect();
    files.sort();
    files
}

#[tokio::test]
async fn the_database_is_backed_up_before_it_is_adopted() {
    let folder = killed_in_wal_mode(MIGRATE_DEPLOY, ONE_USER).await;
    let original = {
        let copy = copy_of(folder.path());
        rows(&copy.path().join("dev.db")).await
    };

    open(folder.path()).await.unwrap();

    let backups = backups(folder.path());
    assert_eq!(backups.len(), 1, "{backups:?}");
    assert_eq!(rows(&backups[0]).await, original);
    let history = "SELECT migration_name FROM _prisma_migrations";
    assert_eq!(texts(&backups[0], history).await.len(), 13);

    // It holds the user's GitHub token.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(&backups[0]).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
}

#[tokio::test]
async fn a_new_database_or_one_that_is_up_to_date_is_not_backed_up() {
    let folder = folder();
    open(folder.path()).await.unwrap();
    open(folder.path()).await.unwrap();
    assert!(backups(folder.path()).is_empty());
}

/// Each user's ID and GitHub ID.
async fn github_ids(file: &Path) -> Vec<String> {
    texts(
        file,
        "SELECT id || ': ' || coalesce(githubId, 'none') FROM User ORDER BY id",
    )
    .await
}

#[tokio::test]
async fn the_github_id_comes_from_the_linked_github_account() {
    for tables in [MIGRATE_DEPLOY, DB_PUSH] {
        let folder = folder();
        let file = folder.path().join("dev.db");
        run_sql(&file, tables).await;
        run_sql(&file, SEVERAL_USERS).await;
        let before = github_ids(&file).await;
        assert!(before.iter().all(|id| id.ends_with(": none")), "{before:?}");

        open(folder.path()).await.unwrap();

        let expected = [
            "ada: 1001",
            "grace: 2002",
            "linked-elsewhere: none",
            "not-linked: none",
        ];
        assert_eq!(github_ids(&file).await, expected);
    }
}

#[tokio::test]
async fn a_github_id_that_is_already_filled_in_stays() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    run_sql(&file, DB_PUSH).await;
    // The second user's account has the ID that the first user already holds.
    let users = "INSERT INTO User (id, githubId) VALUES ('first', '1'), ('second', NULL);
                 INSERT INTO Account (id, userId, type, provider, providerAccountId)
                 VALUES ('a1', 'first', 'oauth', 'github', '9'),
                        ('a2', 'second', 'oauth', 'github', '1');";
    run_sql(&file, users).await;

    open(folder.path()).await.unwrap();

    assert_eq!(github_ids(&file).await, ["first: 1", "second: none"]);
}

/// Makes the database that the first version of this program made. It has one user.
async fn create_with_first_version(file: &Path, user: &str) {
    let migrations = Path::new(env!("CARGO_MANIFEST_DIR")).join("migrations");
    let mut db = connect(file).await;
    Migrator::new(migrations)
        .await
        .unwrap()
        .run_to(1, &mut db)
        .await
        .unwrap();
    db.close().await.unwrap();
    let rows = format!(
        "INSERT INTO User (id) VALUES ('{user}');
         INSERT INTO Account (id, userId, type, provider, providerAccountId)
         VALUES ('a', '{user}', 'oauth', 'github', '1');"
    );
    run_sql(file, &rows).await;
}

#[tokio::test]
async fn the_last_three_backups_are_kept() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    fs::create_dir(folder.path().join("backups")).unwrap();
    // The Next.js version made these, and promised to keep them.
    let others = ["2026-01-01T00-00-00-000Z-before-upgrade.db", "mine.db"];
    for name in others {
        fs::write(folder.path().join("backups").join(name), "").unwrap();
    }

    for user in ["first", "second", "third", "fourth", "fifth"] {
        if file.exists() {
            fs::remove_file(&file).unwrap();
        }
        create_with_first_version(&file, user).await;
        open(folder.path()).await.unwrap();
    }

    let (others_left, ours): (Vec<_>, Vec<_>) = backups(folder.path())
        .into_iter()
        .partition(|path| others.iter().any(|name| path.ends_with(name)));
    assert_eq!(others_left.len(), others.len());
    let mut users = Vec::new();
    for backup in ours {
        users.extend(texts(&backup, "SELECT id || coalesce(githubId, '') FROM User").await);
    }
    assert_eq!(users, ["third", "fourth", "fifth"]);
}

#[tokio::test]
async fn a_newer_database_is_refused() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    // It also lacks a migration, so it would be backed up and migrated if it were ours.
    create_with_first_version(&file, "ada").await;
    let newer =
        "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
                 VALUES (9999, 'from the future', TRUE, x'00', 1);";
    run_sql(&file, newer).await;

    let message = refusal(folder.path()).await;

    assert!(message.contains("dev.db"), "{message}");
    assert!(message.contains("newer version of RepoVault"), "{message}");
}

#[tokio::test]
async fn a_migration_that_fails_leaves_the_database_as_it_was() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    create_with_first_version(&file, "ada").await;
    let trigger =
        "CREATE TRIGGER fail BEFORE UPDATE ON User BEGIN SELECT RAISE(ABORT, 'on purpose'); END;";
    run_sql(&file, trigger).await;
    let before = fs::read(&file).unwrap();

    let message = open(folder.path()).await.unwrap_err().to_string();

    assert!(message.contains("on purpose"), "{message}");
    assert!(fs::read(&file).unwrap() == before, "the file changed");
}

#[tokio::test]
async fn an_adoption_that_fails_part_way_leaves_the_database_as_it_was() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    run_sql(&file, MIGRATE_DEPLOY).await;
    run_sql(&file, ONE_USER).await;
    // Damages the row with the GitHub ID. The backup copies rows without looking inside
    // them, so only the last step fails. A row starts with the length of its header, which
    // is this byte and one for each of the 12 columns.
    let mut damaged = fs::read(&file).unwrap();
    let row = b"ada-githubadaoauthgithub1001";
    let start = damaged.windows(row.len()).position(|bytes| bytes == row);
    let header = start.unwrap() - 13;
    assert_eq!(damaged[header], 13);
    damaged[header] = 127;
    fs::write(&file, &damaged).unwrap();

    let message = open(folder.path()).await.unwrap_err().to_string();

    assert!(message.contains("executing migration 2"), "{message}");
    assert!(fs::read(&file).unwrap() == damaged, "the file changed");
    assert_eq!(backups(folder.path()).len(), 1);
}

#[tokio::test]
async fn an_adopted_database_has_the_schema_of_a_new_one() {
    let new = folder();
    open(new.path()).await.unwrap();
    let expected = schema(&new.path().join("dev.db")).await;
    for tables in [MIGRATE_DEPLOY, DB_PUSH] {
        let folder = folder();
        let file = folder.path().join("dev.db");
        run_sql(&file, tables).await;
        open(folder.path()).await.unwrap();
        assert_eq!(schema(&file).await, expected);
    }
}

/// Copies the folder as a power cut during a write leaves it: some changes are in the
/// database file, and the pages they replaced are in a journal. SQLite puts them back the
/// next time it can write.
async fn cut_during_a_write(running: &Path) -> TempDir {
    let file = running.join("dev.db");
    let before = fs::read(&file).unwrap();
    let mut db = connect(&file).await;
    // With so small a cache, SQLite writes changes to the file before they're committed.
    let unfinished = "PRAGMA cache_size = 1; BEGIN; UPDATE Repo SET notes = 'lost';
                      DELETE FROM \"Commit\"; DROP TABLE Embedding; DROP TABLE SyncJob;";
    sqlx::raw_sql(unfinished).execute(&mut db).await.unwrap();
    let cut = copy_of(running);
    db.close().await.unwrap();
    assert!(cut.path().join("dev.db-journal").exists());
    assert!(fs::read(cut.path().join("dev.db")).unwrap() != before);
    cut
}

#[tokio::test]
async fn a_write_that_a_power_cut_ended_is_undone_first() {
    let running = folder();
    let file = running.path().join("dev.db");
    run_sql(&file, MIGRATE_DEPLOY).await;
    run_sql(&file, ONE_USER).await;
    let before = rows(&file).await;
    let cut = cut_during_a_write(running.path()).await;

    open(cut.path())
        .await
        .unwrap_or_else(|error| panic!("{error}"));

    assert_eq!(rows(&cut.path().join("dev.db")).await, before);
}

#[tokio::test]
async fn undoing_a_write_is_the_only_change_to_a_refused_database() {
    let running = folder();
    let file = running.path().join("dev.db");
    run_sql(&file, MIGRATE_DEPLOY).await;
    run_sql(&file, ONE_USER).await;
    run_sql(&file, "DROP INDEX Repo_userId_idx;").await;
    let before = fs::read(&file).unwrap();
    let cut = cut_during_a_write(running.path()).await;

    let message = open(cut.path()).await.unwrap_err().to_string();

    assert!(
        message.contains("index Repo_userId_idx is missing"),
        "{message}"
    );
    assert!(fs::read(cut.path().join("dev.db")).unwrap() == before);
    assert!(backups(cut.path()).is_empty());
}

#[tokio::test]
async fn syncs_that_a_stopped_process_left_are_failed_so_each_repo_has_one_at_most() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    run_sql(&file, DB_PUSH).await;
    // The Next.js version checked for a running sync in a transaction, so a repo can have
    // two.
    let rows = "INSERT INTO User (id) VALUES ('ada');
        INSERT INTO Repo (id, githubId, fullName, name, owner, url, userId, createdAt, updatedAt)
        VALUES ('repo', 1, 'acme/gadget', 'gadget', 'acme', 'https://github.com/acme/gadget',
                'ada', '2026-01-01T09:00:00.000+00:00', '2026-01-01T09:00:00.000+00:00');
        INSERT INTO SyncJob (id, repoId, kind, status, progress, startedAt) VALUES
            ('queued', 'repo', 'full', 'queued', 0, '2026-01-01T09:00:00.000+00:00'),
            ('running', 'repo', 'full', 'running', 0, '2026-01-01T09:00:00.000+00:00'),
            ('done', 'repo', 'full', 'completed', 9, '2026-01-01T08:00:00.000+00:00');";
    run_sql(&file, rows).await;

    open(folder.path()).await.unwrap();

    let jobs = texts(
        &file,
        "SELECT id || ': ' || status || ', ' || coalesce(lastError, '-') FROM SyncJob ORDER BY id",
    )
    .await;
    assert_eq!(
        jobs,
        [
            "done: completed, -",
            "queued: failed, server restart",
            "running: failed, server restart"
        ]
    );
    let mut db = connect(&file).await;
    let second = sqlx::raw_sql(
        "INSERT INTO SyncJob (id, repoId, kind, status, progress, startedAt) VALUES
            ('a', 'repo', 'full', 'queued', 0, '2026-01-02T09:00:00.000+00:00'),
            ('b', 'repo', 'full', 'running', 0, '2026-01-02T09:00:00.000+00:00')",
    )
    .execute(&mut db)
    .await;
    assert!(second.is_err(), "a repo took two unfinished syncs");
}
