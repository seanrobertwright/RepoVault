//! Each test has its own data folder, so each has its own database file.

use std::{fs, path::Path};

use repovault_core::{DataDir, Database};
use sqlx::{Connection, Row, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;

fn folder() -> TempDir {
    tempfile::tempdir().unwrap()
}

/// Opens a database file the way another program would.
async fn connect(file: &Path) -> SqliteConnection {
    let options = SqliteConnectOptions::new()
        .filename(file)
        .create_if_missing(true);
    SqliteConnection::connect_with(&options).await.unwrap()
}

/// Makes a database by running the Prisma migrations in order.
async fn create_with_prisma(file: &Path) {
    let migrations = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../prisma/migrations");
    let mut scripts: Vec<_> = fs::read_dir(migrations)
        .unwrap()
        .map(|entry| entry.unwrap().path().join("migration.sql"))
        .filter(|script| script.exists())
        .collect();
    scripts.sort();
    assert!(!scripts.is_empty());

    let mut db = connect(file).await;
    for script in scripts {
        let sql = fs::read_to_string(&script).unwrap();
        sqlx::raw_sql(sqlx::AssertSqlSafe(sql))
            .execute(&mut db)
            .await
            .unwrap_or_else(|error| panic!("{}: {error}", script.display()));
    }
    db.close().await.unwrap();
}

/// Every table, column, key and index, one per line, sorted. Formatting and the order
/// of columns and statements make no difference.
async fn schema(file: &Path) -> Vec<String> {
    let mut lines = Vec::new();
    let mut db = connect(file).await;
    for query in [
        "SELECT 'object', type, name, tbl_name, instr(upper(sql), 'AUTOINCREMENT') > 0 AS counts,
                instr(upper(sql), 'CHECK') > 0 AS checks
         FROM sqlite_schema",
        "SELECT 'table', name, type, wr, strict FROM pragma_table_list WHERE schema = 'main'",
        "SELECT 'column', t.name, c.name AS column, c.type, c.\"notnull\", c.dflt_value, c.pk, c.hidden
         FROM sqlite_schema t JOIN pragma_table_xinfo(t.name) c WHERE t.type = 'table'",
        "SELECT 'foreign key', t.name, f.id, f.seq, f.\"table\", f.\"from\", f.\"to\", f.on_update,
                f.on_delete, f.match
         FROM sqlite_schema t JOIN pragma_foreign_key_list(t.name) f WHERE t.type = 'table'",
        "SELECT 'index', t.name, i.name AS index_name, i.\"unique\", i.origin, i.partial
         FROM sqlite_schema t JOIN pragma_index_list(t.name) i WHERE t.type = 'table'",
        "SELECT 'index column', i.name, x.seqno, x.name AS column, x.desc, x.coll, x.key
         FROM sqlite_schema i JOIN pragma_index_xinfo(i.name) x WHERE i.type = 'index'",
    ] {
        for row in sqlx::query(query).fetch_all(&mut db).await.unwrap() {
            let values: Vec<_> = (0..row.len())
                .map(|index| {
                    row.try_get_unchecked::<Option<String>, _>(index)
                        .unwrap()
                        .unwrap_or_else(|| "NULL".to_owned())
                })
                .collect();
            lines.push(values.join(" | "));
        }
    }
    db.close().await.unwrap();
    lines.retain(|line| !line.contains("_sqlx_migrations"));
    lines.sort();
    lines
}

#[tokio::test]
async fn a_new_database_has_the_schema_the_prisma_migrations_make() {
    let ours = folder();
    let database = Database::open(DataDir::open(ours.path()).unwrap())
        .await
        .unwrap();
    database.close().await;

    let prisma = folder();
    create_with_prisma(&prisma.path().join("prisma.db")).await;

    let expected = schema(&prisma.path().join("prisma.db")).await;
    assert!(
        expected
            .iter()
            .any(|line| line.starts_with("column | Repo"))
    );
    assert_eq!(schema(&ours.path().join("dev.db")).await, expected);
}

#[tokio::test]
async fn opening_it_again_keeps_what_is_in_it() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    let open = async || Database::open(DataDir::open(folder.path()).unwrap()).await;

    open().await.unwrap().close().await;
    let mut db = connect(&file).await;
    sqlx::raw_sql("INSERT INTO User (id) VALUES ('kept')")
        .execute(&mut db)
        .await
        .unwrap();
    db.close().await.unwrap();

    open().await.unwrap().close().await;
    let users: Vec<String> = sqlx::query_scalar("SELECT id FROM User")
        .fetch_all(&mut connect(&file).await)
        .await
        .unwrap();
    assert_eq!(users, ["kept"]);
}

#[tokio::test]
async fn a_database_it_did_not_make_is_refused_unchanged() {
    let folder = folder();
    let file = folder.path().join("dev.db");
    create_with_prisma(&file).await;
    let before = fs::read(&file).unwrap();

    let error = Database::open(DataDir::open(folder.path()).unwrap())
        .await
        .unwrap_err();

    assert!(error.to_string().contains("dev.db"), "{error}");
    assert!(
        error.to_string().contains("wasn't made by this version"),
        "{error}"
    );
    assert!(fs::read(&file).unwrap() == before, "the file changed");
}

#[tokio::test]
async fn a_folder_in_use_is_refused_until_it_is_released() {
    let folder = folder();
    let database = Database::open(DataDir::open(folder.path()).unwrap())
        .await
        .unwrap();

    let error = DataDir::open(folder.path()).unwrap_err();
    assert!(error.to_string().contains("another RepoVault"), "{error}");

    drop(database);
    DataDir::open(folder.path()).unwrap();
}

#[test]
fn a_missing_folder_is_created() {
    let folder = folder();
    let path = folder.path().join("new/data");
    DataDir::open(&path).unwrap();
    assert!(path.is_dir());
}

#[test]
fn a_path_that_cannot_be_a_folder_is_refused() {
    let folder = folder();
    let path = folder.path().join("file");
    fs::write(&path, "").unwrap();

    let error = DataDir::open(&path).unwrap_err().to_string();
    assert!(error.contains("can't be written to"), "{error}");
    assert!(error.contains(&path.display().to_string()), "{error}");
}

/// Not even root can write to `/proc`.
#[cfg(target_os = "linux")]
#[test]
fn a_read_only_folder_is_refused() {
    let error = DataDir::open(Path::new("/proc")).unwrap_err().to_string();
    assert!(error.contains("can't be written to"), "{error}");
}
