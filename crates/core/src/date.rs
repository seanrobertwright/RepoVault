//! The one place that reads, writes and creates dates.

use std::{fmt, str::FromStr};

use chrono::{DateTime, SecondsFormat, SubsecRound, TimeDelta, Utc};
use sqlx::{
    Decode, Encode, Sqlite, Type, TypeInfo,
    encode::IsNull,
    error::BoxDynError,
    sqlite::{SqliteArgumentsBuffer, SqliteTypeInfo, SqliteValueRef},
};

use crate::Error;

/// A moment in UTC, to the millisecond. The API sends it as ISO text, such as
/// `2026-03-01T09:30:00.250Z`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, specta::Type)]
#[specta(type = String)]
pub struct Timestamp(DateTime<Utc>);

impl serde::Serialize for Timestamp {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.iso_utc())
    }
}

impl FromStr for Timestamp {
    type Err = Error;

    /// Reads ISO text, and the `YYYY-MM-DD HH:MM:SS` that SQLite's defaults write.
    /// Without a zone, the time is UTC.
    fn from_str(text: &str) -> Result<Self, Error> {
        DateTime::parse_from_rfc3339(text)
            .or_else(|_| DateTime::parse_from_rfc3339(&format!("{text}Z")))
            .map(|date| Self::from_utc(date.to_utc()))
            .map_err(|_| Error::InvalidDate(text.to_owned()))
    }
}

impl Timestamp {
    pub fn now() -> Self {
        Self::from_utc(Utc::now())
    }

    /// The moment `delta` later.
    pub fn plus(&self, delta: TimeDelta) -> Self {
        Self(self.0 + delta)
    }

    /// `2026-03-01T09:30:00.250Z`, the form the API sends.
    pub fn iso_utc(&self) -> String {
        self.0.to_rfc3339_opts(SecondsFormat::Millis, true)
    }

    /// Seconds since 1970, which cookies and signed values count in.
    pub fn unix_seconds(&self) -> i64 {
        self.0.timestamp()
    }

    /// Milliseconds since 1970, which the commit graph sends dates in.
    pub fn unix_millis(&self) -> i64 {
        self.0.timestamp_millis()
    }

    /// The time `earlier` was, as a duration before this one. Zero if it is later.
    pub fn since(&self, earlier: &Self) -> TimeDelta {
        (self.0 - earlier.0).max(TimeDelta::zero())
    }

    /// Reads a date in the form HTTP headers use, such as `Wed, 21 Oct 2026 07:28:00 GMT`.
    pub fn from_http_date(text: &str) -> Option<Self> {
        DateTime::parse_from_rfc2822(text.trim())
            .ok()
            .map(|date| Self::from_utc(date.to_utc()))
    }

    /// `March 1, 2026`, the day in UTC as a reader writes it, for exported reports.
    pub fn long_date(&self) -> String {
        self.0.format("%B %-d, %Y").to_string()
    }

    /// `2026-03-01T09-30-00-250Z`, for the names of files. They sort by time.
    pub(crate) fn file_name(&self) -> String {
        self.0.format("%Y-%m-%dT%H-%M-%S-%3fZ").to_string()
    }

    fn from_utc(date: DateTime<Utc>) -> Self {
        Self(date.trunc_subsecs(3))
    }
}

/// Writes `2026-03-01T09:30:00.250+00:00`, the form the database holds.
impl fmt::Display for Timestamp {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0.to_rfc3339_opts(SecondsFormat::Millis, false))
    }
}

// In the database a date is text, whatever type its column was given.
impl Type<Sqlite> for Timestamp {
    fn type_info() -> SqliteTypeInfo {
        <String as Type<Sqlite>>::type_info()
    }

    fn compatible(ty: &SqliteTypeInfo) -> bool {
        <String as Type<Sqlite>>::compatible(ty) || ty.name() == "DATETIME"
    }
}

impl Encode<'_, Sqlite> for Timestamp {
    fn encode_by_ref(&self, args: &mut SqliteArgumentsBuffer) -> Result<IsNull, BoxDynError> {
        <String as Encode<'_, Sqlite>>::encode(self.to_string(), args)
    }
}

impl Decode<'_, Sqlite> for Timestamp {
    fn decode(value: SqliteValueRef<'_>) -> Result<Self, BoxDynError> {
        Ok(<&str as Decode<'_, Sqlite>>::decode(value)?.parse()?)
    }
}
