use std::path::{Path, PathBuf};

use axum::{
    Router,
    extract::Request,
    http::{HeaderName, HeaderValue, StatusCode, header},
    middleware::{Next, from_fn},
    response::{Html, IntoResponse, Response},
    routing::get,
};
use tower_http::services::ServeDir;

const NEVER_CACHE: (HeaderName, &str) = (header::CACHE_CONTROL, "no-store");

/// For files the build names after their content.
const CACHE_FOR_A_YEAR: HeaderValue =
    HeaderValue::from_static("public, max-age=31536000, immutable");

/// For files whose content can change under the same name. Browsers keep them, but ask
/// whether they are still current.
const CHECK_FIRST: HeaderValue = HeaderValue::from_static("no-cache");

/// The page that every address of the UI starts from.
const PAGE: &str = "index.html";

/// A folder with the built UI.
#[derive(Clone, Debug)]
pub struct Ui {
    folder: PathBuf,
}

#[derive(Debug, thiserror::Error)]
#[error("there is no built UI, because {} is missing. `npm run build:shell` makes one in `dist`", .0.display())]
pub struct MissingPage(PathBuf);

impl Ui {
    /// Refuses a folder without the page.
    pub fn open(folder: &Path) -> Result<Self, MissingPage> {
        let page = folder.join(PAGE);
        if !page.is_file() {
            return Err(MissingPage(page));
        }
        Ok(Self {
            folder: folder.to_owned(),
        })
    }

    /// Serves the files. Addresses that aren't a file get the page, whose router knows
    /// them or shows its own not-found page.
    pub(crate) fn routes(self) -> Router {
        let file = self.folder.join(PAGE);
        let page = get(move || send_page(file.clone()));
        let files = ServeDir::new(self.folder)
            .append_index_html_on_directories(false)
            .fallback(page.clone());
        Router::new()
            .route(&format!("/{PAGE}"), page)
            .fallback_service(files)
            .layer(from_fn(set_caching))
    }
}

/// Says how long a file can be reused. The page has already said so itself.
async fn set_caching(request: Request, next: Next) -> Response {
    let hashed = request.uri().path().starts_with("/assets/");
    let mut response = next.run(request).await;
    let found = response.status().is_success() || response.status() == StatusCode::NOT_MODIFIED;
    let caching = if hashed && found {
        CACHE_FOR_A_YEAR
    } else {
        CHECK_FIRST
    };
    response
        .headers_mut()
        .entry(header::CACHE_CONTROL)
        .or_insert(caching);
    response
}

async fn send_page(file: PathBuf) -> Response {
    match tokio::fs::read(&file).await {
        Ok(page) => ([NEVER_CACHE], Html(page)).into_response(),
        Err(error) => {
            tracing::error!(%error, file = %file.display(), "The page can't be read");
            (StatusCode::INTERNAL_SERVER_ERROR, [NEVER_CACHE]).into_response()
        }
    }
}
