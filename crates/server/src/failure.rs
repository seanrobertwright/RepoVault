//! Why signing in failed, on the web or on the desktop, and the code the UI explains it by.

/// Why signing in failed. Each flow uses only the cases that can happen to it.
#[derive(Clone, Copy, Debug)]
pub(crate) enum Failure {
    /// The time to finish signing in ran out, or the browser has no state cookie.
    Expired,
    /// The browser came back with a state that this sign-in didn't give.
    WrongState,
    /// The user declined at GitHub.
    Declined,
    /// GitHub didn't give a token or a user, for example for a code used before.
    GitHub,
    /// Web: the account isn't on the allowlist.
    NotAllowed,
    /// Desktop: the account isn't the one that owns the app.
    NotOwner,
    /// Desktop: an imported database waits for another GitHub account.
    NotImportedAccount,
    /// Desktop: no port on `127.0.0.1` could be opened.
    PortUnavailable,
    /// Desktop: the browser couldn't be opened.
    NoBrowser,
    /// Desktop: the program was built without the desktop GitHub OAuth App's credentials.
    NoGitHubApp,
    Server,
}

impl Failure {
    pub(crate) fn code(self) -> &'static str {
        match self {
            Self::Expired => "sign_in_expired",
            Self::WrongState => "state_mismatch",
            Self::Declined => "github_declined",
            Self::GitHub => "github_failed",
            Self::NotAllowed => "not_allowed",
            Self::NotOwner => "not_owner",
            Self::NotImportedAccount => "not_imported_account",
            Self::PortUnavailable => "port_unavailable",
            Self::NoBrowser => "browser_unavailable",
            Self::NoGitHubApp => "github_app_missing",
            Self::Server => "server_error",
        }
    }
}
