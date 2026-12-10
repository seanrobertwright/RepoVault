//! The Windows desktop app.

mod commands;
mod downloads;
mod key;
mod links;
mod transport;

use axum::Router;
use tauri::{Builder, Context, Manager, Runtime};

pub use downloads::Downloads;
pub use key::{KeyError, master_key};
pub use transport::answer;

/// The scheme that the window loads the UI and the API through.
const SCHEME: &str = "app";

/// The app's configuration: `tauri.conf.json`, the capability file and the list of commands.
pub fn context<R: Runtime>() -> Context<R> {
    tauri::generate_context!()
}

/// Gives the app its scheme and its commands. Both use the managed [`Router`], so it has
/// to be there before the window is.
pub fn configure<R: Runtime>(builder: Builder<R>) -> Builder<R> {
    builder
        .register_asynchronous_uri_scheme_protocol(SCHEME, |context, request, responder| {
            let router = context.app_handle().state::<Router>().inner().clone();
            tauri::async_runtime::spawn(async move {
                responder.respond(answer(router, request).await);
            });
        })
        .invoke_handler(tauri::generate_handler![commands::save_response])
}
