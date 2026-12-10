//! Compares the schema of two databases. Formatting and the order of columns and
//! statements make no difference.

use std::collections::BTreeMap;

use sqlx::{AssertSqlSafe, SqliteConnection};

/// The parts a schema is made of, such as a column or an index, with what each one is.
/// Leaves out the tables that record migrations and SQLite's own.
pub struct Schema(BTreeMap<Part, String>);

/// The table comes first, so that the parts of a table are listed together.
#[derive(PartialEq, Eq, PartialOrd, Ord)]
struct Part {
    table: String,
    name: String,
}

/// Each query returns the table, the part's name and what the part is.
const PARTS: [&str; 4] = [
    r#"SELECT t.name, 'column ' || t.name || '.' || c.name,
              iif(c.type = '', 'untyped', upper(c.type))
                || iif(c."notnull", ' NOT NULL', '')
                || coalesce(' DEFAULT ' || c.dflt_value, '')
                || iif(c.pk, ' PRIMARY KEY (position ' || c.pk || ')', '')
                || iif(c.hidden, ' GENERATED', '')
       FROM tables t JOIN pragma_table_xinfo(t.name) c"#,
    r#"SELECT t.name,
              'foreign key ' || t.name || '(' || group_concat(f."from", ', ' ORDER BY f.seq) || ')',
              'to ' || f."table"
                || coalesce('(' || group_concat(f."to", ', ' ORDER BY f.seq) || ')', '')
                || ' ON DELETE ' || f.on_delete || ' ON UPDATE ' || f.on_update
       FROM tables t JOIN pragma_foreign_key_list(t.name) f
       GROUP BY t.name, f.id"#,
    // The column query covers primary keys. Other indexes without a name of their own
    // come from a constraint, so they're told apart by their columns.
    r#"SELECT "table", iif(origin = 'c', 'index ' || name, 'unique constraint ' || "on"),
              iif("unique", 'UNIQUE ', '') || 'on ' || "on" || iif(partial, ' WHERE ...', '')
       FROM (SELECT t.name AS "table", i.name, i.origin, i."unique", i.partial,
                    t.name || '(' || group_concat(
                      coalesce(c.name, 'an expression')
                        || iif(c.coll = 'BINARY', '', ' COLLATE ' || c.coll)
                        || iif(c.desc, ' DESC', ''),
                      ', ' ORDER BY c.seqno) || ')' AS "on"
             FROM tables t JOIN pragma_index_list(t.name) i JOIN pragma_index_xinfo(i.name) c
             WHERE i.origin <> 'pk' AND c.key
             GROUP BY t.name, i.name)"#,
    "SELECT tbl_name, type || ' ' || name, 'on ' || tbl_name
     FROM sqlite_schema WHERE type IN ('trigger', 'view')",
];

/// The tables that `PARTS` reads.
const TABLES: &str = r"SELECT name, sql FROM sqlite_schema
     WHERE type = 'table' AND name NOT LIKE 'sqlite\_%' ESCAPE '\'
       AND name NOT IN ('_prisma_migrations', '_sqlx_migrations')";

/// What SQLite tells about a table only in the statement that made it.
const CLAUSES: [&str; 8] = [
    "AUTOINCREMENT",
    "CHECK",
    "COLLATE",
    "CONFLICT",
    "DEFERRABLE",
    "STRICT",
    "VIRTUAL",
    "WITHOUT",
];

impl Schema {
    pub async fn read(db: &mut SqliteConnection) -> Result<Self, sqlx::Error> {
        let mut schema = Self(BTreeMap::new());
        let tables: Vec<(String, String)> = sqlx::query_as(TABLES).fetch_all(&mut *db).await?;
        for (table, sql) in tables {
            let name = format!("table {table}");
            schema.add(table, name, describe_table(&sql));
        }
        for parts in PARTS {
            let query = format!("WITH tables AS ({TABLES}) {parts}");
            let parts: Vec<(String, String, String)> = sqlx::query_as(AssertSqlSafe(query))
                .fetch_all(&mut *db)
                .await?;
            for (table, name, definition) in parts {
                schema.add(table, name, definition);
            }
        }
        Ok(schema)
    }

    /// Two foreign keys can have the same columns, so a part can have two definitions.
    fn add(&mut self, table: String, name: String, definition: String) {
        self.0
            .entry(Part { table, name })
            .and_modify(|first| *first = format!("{first} and {definition}"))
            .or_insert(definition);
    }

    /// Everything in `found` that isn't as it is here, one sentence each. Empty if the
    /// two are the same.
    pub fn differences(&self, found: &Self) -> Vec<String> {
        let missing = self
            .only_here(found)
            .map(|part| format!("{part} is missing"));
        let changed = self.0.iter().filter_map(|(part, expected)| {
            let found = found.0.get(part).filter(|found| *found != expected)?;
            Some(format!("{} is {found}, not {expected}", part.name))
        });
        let unexpected = found
            .only_here(self)
            .map(|part| format!("{part} isn't expected"));
        missing.chain(changed).chain(unexpected).collect()
    }

    /// The names of the parts that `other` doesn't have. A table stands for all its parts.
    fn only_here(&self, other: &Self) -> impl Iterator<Item = &str> {
        self.0.keys().filter_map(|part| {
            let table = Part {
                table: part.table.clone(),
                name: format!("table {}", part.table),
            };
            let whole_table = self.0.contains_key(&table) && !other.0.contains_key(&table);
            (!other.0.contains_key(part) && (!whole_table || *part == table))
                .then_some(part.name.as_str())
        })
    }
}

fn describe_table(sql: &str) -> String {
    let sql = without_quotes_and_comments(sql).to_uppercase();
    let words: Vec<_> = sql
        .split(|letter: char| !letter.is_alphanumeric() && letter != '_')
        .collect();
    let clauses: Vec<_> = CLAUSES
        .into_iter()
        .filter(|clause| words.contains(clause))
        .collect();
    if clauses.is_empty() {
        "a plain table".to_owned()
    } else {
        format!("a table with {}", clauses.join(", "))
    }
}

/// Replaces names in quotes, text and comments with a space, which leaves the keywords.
fn without_quotes_and_comments(sql: &str) -> String {
    const PAIRS: [(&str, &str); 6] = [
        ("--", "\n"),
        ("/*", "*/"),
        ("'", "'"),
        ("\"", "\""),
        ("`", "`"),
        ("[", "]"),
    ];
    let mut kept = String::new();
    let mut rest = sql;
    while let Some(letter) = rest.chars().next() {
        if let Some((open, close)) = PAIRS.iter().find(|(open, _)| rest.starts_with(open)) {
            let inside = &rest[open.len()..];
            rest = inside.split_once(close).map_or("", |(_, after)| after);
            kept.push(' ');
        } else {
            kept.push(letter);
            rest = &rest[letter.len_utf8()..];
        }
    }
    kept
}
