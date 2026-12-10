//! The web server.

mod healthcheck;
mod settings;

use std::{
    error::Error,
    io::{self, IsTerminal},
    process::ExitCode,
};

use clap::{Parser, Subcommand};
use repovault_core::{DataDir, Database};
use settings::{Flags, Settings};
use tokio::net::TcpListener;

/// Serves RepoVault: the API and the UI, on one port.
#[derive(Parser)]
#[command(name = "repovault", version)]
struct Arguments {
    #[command(flatten)]
    flags: Flags,
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Checks that the server running with the same settings is ready, and fails if not
    Healthcheck,
}

#[tokio::main]
async fn main() -> ExitCode {
    let arguments = Arguments::parse();
    let result = match arguments.command {
        None => serve(arguments.flags).await,
        Some(Command::Healthcheck) => healthcheck::run(arguments.flags).await,
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

async fn serve(flags: Flags) -> Result<(), Box<dyn Error>> {
    let settings = Settings::read(flags)?;
    tracing_subscriber::fmt()
        .with_max_level(settings.log_level)
        .with_ansi(io::stdout().is_terminal())
        .init();

    let page = settings.ui_dir.join("index.html");
    if !page.is_file() {
        return Err(format!(
            "REPOVAULT_UI_DIR must be the folder with the built UI, but there is no {}. \
             `npm run build:shell` makes it in `dist`.",
            page.display()
        )
        .into());
    }
    let data_dir = DataDir::open(&settings.data_dir)
        .map_err(|error| format!("REPOVAULT_DATA_DIR: {error}."))?;
    let database = Database::open(data_dir).await?;

    let address = settings.address;
    let listener = TcpListener::bind(address).await.map_err(|error| {
        format!(
            "Can't listen on {address}, from REPOVAULT_BIND_ADDRESS and REPOVAULT_PORT: {error}"
        )
    })?;
    tracing::info!(
        %address,
        data_dir = %settings.data_dir.display(),
        "RepoVault is ready at {}", settings.public_url
    );
    axum::serve(
        listener,
        repovault_server::router(database, &settings.ui_dir),
    )
    .await?;
    Ok(())
}
