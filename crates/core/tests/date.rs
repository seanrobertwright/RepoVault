use repovault_core::date::Timestamp;
use sqlx::{Connection, SqliteConnection, sqlite::SqliteConnectOptions};

#[test]
fn reads_the_text_the_current_app_writes() {
    let text = "2026-03-01T09:30:00.250+00:00";
    assert_eq!(text.parse::<Timestamp>().unwrap().to_string(), text);
}

#[test]
fn reads_the_text_sqlite_defaults_write_as_utc() {
    let date: Timestamp = "2026-03-01 09:30:00".parse().unwrap();
    assert_eq!(date.to_string(), "2026-03-01T09:30:00.000+00:00");
}

#[test]
fn reads_other_iso_text() {
    for (text, expected) in [
        ("2026-03-01T09:30:00", "2026-03-01T09:30:00.000+00:00"),
        ("2026-03-01T09:30:00Z", "2026-03-01T09:30:00.000+00:00"),
        (
            "2026-03-01T01:30:00.5-08:00",
            "2026-03-01T09:30:00.500+00:00",
        ),
    ] {
        let date: Timestamp = text.parse().unwrap();
        assert_eq!(date.to_string(), expected, "{text}");
    }
}

#[test]
fn refuses_text_that_is_not_a_moment() {
    for text in [
        "",
        "yesterday",
        "2026-03-01",
        "2026-02-30 09:30:00",
        "1772357400000",
    ] {
        assert!(text.parse::<Timestamp>().is_err(), "{text:?}");
    }
}

#[test]
fn keeps_the_current_time_when_written_and_read_back() {
    let now = Timestamp::now();
    assert_eq!(now.to_string().parse::<Timestamp>().unwrap(), now);
}

#[tokio::test]
async fn goes_in_and_out_of_the_database_as_text() {
    let folder = tempfile::tempdir().unwrap();
    let options = SqliteConnectOptions::new()
        .filename(folder.path().join("date.db"))
        .create_if_missing(true);
    let mut db = SqliteConnection::connect_with(&options).await.unwrap();
    sqlx::raw_sql("CREATE TABLE Note (at DATETIME DEFAULT CURRENT_TIMESTAMP)")
        .execute(&mut db)
        .await
        .unwrap();

    let saved: Timestamp = "2026-03-01 09:30:00".parse().unwrap();
    sqlx::query("INSERT INTO Note (at) VALUES (?)")
        .bind(saved)
        .execute(&mut db)
        .await
        .unwrap();
    let text: String = sqlx::query_scalar("SELECT at FROM Note")
        .fetch_one(&mut db)
        .await
        .unwrap();
    assert_eq!(text, "2026-03-01T09:30:00.000+00:00");

    let read: Timestamp = sqlx::query_scalar("SELECT at FROM Note")
        .fetch_one(&mut db)
        .await
        .unwrap();
    assert_eq!(read, saved);

    let by_default: Timestamp = sqlx::query_scalar("INSERT INTO Note DEFAULT VALUES RETURNING at")
        .fetch_one(&mut db)
        .await
        .unwrap();
    assert!(by_default <= Timestamp::now() && by_default > saved);
    db.close().await.unwrap();
}

#[test]
fn writes_the_day_as_a_reader_does_in_utc() {
    let late = "2026-03-01T23:30:00-05:00".parse::<Timestamp>().unwrap();
    assert_eq!(late.long_date(), "March 2, 2026");
    let early = "2026-11-09 08:00:00".parse::<Timestamp>().unwrap();
    assert_eq!(early.long_date(), "November 9, 2026");
}

#[test]
fn writes_the_iso_day_in_utc() {
    let late = "2026-03-01T23:30:00-05:00".parse::<Timestamp>().unwrap();
    assert_eq!(late.iso_utc_day(), "2026-03-02");
    let early = "2026-11-09 08:00:00".parse::<Timestamp>().unwrap();
    assert_eq!(early.iso_utc_day(), "2026-11-09");
}
