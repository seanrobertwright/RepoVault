//! What the tests share.

/// The installation's key, the same at every start.
pub fn field_key() -> repovault_core::FieldKey {
    repovault_core::FieldKey::new(&repovault_core::MasterKey::parse(&"5a".repeat(32)).unwrap())
}
