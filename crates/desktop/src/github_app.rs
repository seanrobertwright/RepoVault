//! The desktop app's own GitHub OAuth App. Its credentials are built into the program,
//! because the app has nowhere else to get them. PKCE keeps a sign-in safe, since anyone
//! can read the secret in the program.

use repovault_server::GitHubCredentials;

/// The variable that holds the client ID: at build time for every build, and when the app
/// starts for a development build.
pub const CLIENT_ID: &str = "REPOVAULT_DESKTOP_GITHUB_CLIENT_ID";
/// The same for the client secret.
pub const CLIENT_SECRET: &str = "REPOVAULT_DESKTOP_GITHUB_CLIENT_SECRET";

/// The credentials that the program was built with.
#[derive(Clone, Copy, Debug)]
pub struct BuiltIn {
    pub client_id: Option<&'static str>,
    pub client_secret: Option<&'static str>,
}

impl BuiltIn {
    /// What the variables held when this program was built.
    pub const fn this_build() -> Self {
        Self {
            client_id: option_env!("REPOVAULT_DESKTOP_GITHUB_CLIENT_ID"),
            client_secret: option_env!("REPOVAULT_DESKTOP_GITHUB_CLIENT_SECRET"),
        }
    }
}

/// The app that sign-in uses: the built-in credentials, each of which a variable that
/// `variable` reads replaces in a `development` build. `None` unless both are there.
pub fn github_app(
    built_in: BuiltIn,
    variable: impl Fn(&str) -> Option<String>,
    development: bool,
) -> Option<GitHubCredentials> {
    let value = |name: &str, built_in: Option<&str>| {
        let set = |value: &String| !value.trim().is_empty();
        let replaced = development.then(|| variable(name)).flatten().filter(set);
        replaced
            .or_else(|| built_in.map(str::to_owned))
            .filter(set)
            .map(|value| value.trim().to_owned())
    };
    Some(GitHubCredentials {
        client_id: value(CLIENT_ID, built_in.client_id)?,
        client_secret: value(CLIENT_SECRET, built_in.client_secret)?.into(),
        upstream: None,
    })
}
