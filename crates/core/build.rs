fn main() {
    // `sqlx::migrate!` reads this folder, and Cargo doesn't notice a file added to it.
    println!("cargo:rerun-if-changed=migrations");
}
