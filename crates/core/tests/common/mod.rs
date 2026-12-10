//! What the database tests share.

use std::{fs, path::Path};

use sqlx::{Connection, Row, SqliteConnection, sqlite::SqliteConnectOptions};
use tempfile::TempDir;

pub fn folder() -> TempDir {
    tempfile::tempdir().unwrap()
}

/// Opens a database file the way another program would.
pub async fn connect(file: &Path) -> SqliteConnection {
    let options = SqliteConnectOptions::new()
        .filename(file)
        .create_if_missing(true);
    SqliteConnection::connect_with(&options).await.unwrap()
}

/// Makes a database by running the first `count` Prisma migrations, or all if there are fewer.
pub async fn apply_prisma_migrations(file: &Path, count: usize) {
    let migrations = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../prisma/migrations");
    let mut scripts: Vec<_> = fs::read_dir(migrations)
        .unwrap()
        .map(|entry| entry.unwrap().path().join("migration.sql"))
        .filter(|script| script.exists())
        .collect();
    scripts.sort();
    assert!(!scripts.is_empty());

    let mut db = connect(file).await;
    for script in scripts.into_iter().take(count) {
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
pub async fn schema(file: &Path) -> Vec<String> {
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
