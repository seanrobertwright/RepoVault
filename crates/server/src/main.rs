//! The web server.

mod healthcheck;
mod settings;

use std::{
    error::Error,
    io::{self, IsTerminal},
    process::ExitCode,
    time::Duration,
};

use clap::{Parser, Subcommand};
use repovault_core::{
    Ai, AiConfig, CliConfig, CliPolicy, CliProgram, DataDir, Database, FieldKey, InstanceSetting,
    LangfuseSettings, MasterKey, Shutdown, github::GitHub, security::Scans,
};
use repovault_server::{
    Build, GRACE_PERIOD, GitHubCredentials, GitHubSignIn, Instance, SignIn, Ui,
};
use secrecy::ExposeSecret;
use settings::{Flags, Settings};
use tokio::net::TcpListener;
use url::Url;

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

/// How long the program waits, once it has stopped, for blocking tasks that can't be
/// cancelled.
const BLOCKING_LIMIT: Duration = Duration::from_secs(1);

fn main() -> ExitCode {
    let arguments = Arguments::parse();
    let runtime = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(error) => {
            eprintln!("RepoVault can't start its runtime: {error}");
            return ExitCode::FAILURE;
        }
    };
    let result = runtime.block_on(async {
        match arguments.command {
            None => serve(arguments.flags).await,
            Some(Command::Healthcheck) => healthcheck::run(arguments.flags).await,
        }
    });
    // A blocking task can't be cancelled, so the program doesn't wait for it forever.
    runtime.shutdown_timeout(BLOCKING_LIMIT);
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

async fn serve(flags: Flags) -> Result<(), Box<dyn Error>> {
    let mut settings = Settings::read(flags)?;
    tracing_subscriber::fmt()
        .with_max_level(settings.log_level)
        .with_ansi(io::stdout().is_terminal())
        .init();
    settings.old.warn();

    let address = settings.address();
    let ui = Ui::open(&settings.ui_dir.value)
        .map_err(|error| format!("{}: {error}.", settings.ui_dir.source))?;
    let in_data_dir = |error| format!("{}: {error}.", settings.data_dir.source);
    let folder = DataDir::open(&settings.data_dir.value).map_err(|error| match error {
        not_writable @ repovault_core::Error::DataDirNotWritable { .. } => format!(
            "{}{}",
            in_data_dir(not_writable),
            fix_ownership(&settings.data_dir.value)
        ),
        error => in_data_dir(error),
    })?;
    let master_key = match settings.master_key.take() {
        Some(key) => key,
        None => MasterKey::from_data_dir(&folder).map_err(in_data_dir)?,
    };
    let field_key = FieldKey::new(&master_key);
    let database = Database::open(folder, field_key.clone()).await?;
    if let Some(old_key) = &settings.old_field_key {
        database.re_encrypt_fields(old_key, &field_key).await?;
    }
    // The variable wins over the list saved on the Settings → Instance page.
    if let Some(allowlist) = &settings.allowlist {
        let ended = database.replace_allowlist(allowlist).await?;
        if ended > 0 {
            tracing::info!(
                ended,
                "Ended the sessions of people no longer on the allowlist"
            );
        }
    }
    settings.refuse_open_to_everyone(database.allowlist_entries().await?.is_empty())?;

    let Settings {
        data_dir,
        bind_address,
        port,
        public_url,
        github_client_id,
        github_client_secret,
        instance,
        test_upstream,
        deployment_mode,
        default_ai_keys,
        ..
    } = settings;
    // Checked when the settings were read, as an http or https address.
    let search_address = instance
        .values
        .get(&InstanceSetting::SearxngUrl)
        .and_then(|address| Url::parse(address.expose_secret()).ok());
    let value = |setting| instance.values.get(&setting).cloned();
    // Each was checked when the settings were read.
    let langfuse = LangfuseSettings {
        base_url: value(InstanceSetting::LangfuseBaseUrl)
            .and_then(|address| Url::parse(address.expose_secret()).ok()),
        public_key: value(InstanceSetting::LangfusePublicKey)
            .map(|key| key.expose_secret().to_owned()),
        secret_key: value(InstanceSetting::LangfuseSecretKey),
    };
    // Paths from the environment win over those saved on the Settings → Instance page.
    let cli_paths = CliProgram::ALL
        .into_iter()
        .filter_map(|program| {
            let path = instance.values.get(&program.setting()?)?;
            Some((program, path.expose_secret().trim().into()))
        })
        .collect();
    let ai = Ai::new(
        database.clone(),
        field_key.clone(),
        AiConfig {
            mode: deployment_mode,
            default_keys: default_ai_keys,
            upstream: test_upstream.clone(),
            time_limit: None,
            search_address,
            langfuse,
            cli: CliConfig {
                policy: CliPolicy::Web,
                paths: cli_paths,
                ..CliConfig::default()
            },
        },
    );
    let instance = Instance {
        field_key,
        environment: instance,
        empty_allowlist_allowed: bind_address.value.is_loopback(),
    };
    let github = GitHub::new(test_upstream.clone());
    // Fails the scans that a stopped server left, before anyone can start one.
    let scans = Scans::start(database.clone(), GitHub::new(test_upstream.clone())).await?;
    let shutdown = Shutdown::new(database.clone(), scans.clone());
    let sign_in = SignIn::new(
        GitHubSignIn {
            github: GitHubCredentials {
                client_id: github_client_id,
                client_secret: github_client_secret,
                upstream: test_upstream,
            },
            public_url: public_url.parse()?,
        },
        &master_key,
    );

    let listener = TcpListener::bind(address).await.map_err(|error| {
        format!(
            "Can't listen on {address}, from {} and {}: {error}",
            bind_address.source, port.source
        )
    })?;
    tracing::info!(
        %address,
        data_dir = %data_dir.value.display(),
        "RepoVault is ready at {public_url}"
    );
    let router = repovault_server::router(
        database,
        ai.clone(),
        ui,
        Build::Web,
        Some(sign_in.into()),
        Some(instance),
        github,
        scans,
    );
    let stopping = ai.clone();
    let stop = async move {
        stop_signal().await;
        // First, so that a chat waiting on a program ends instead of holding the server
        // open for the grace period.
        stopping.stop_programs();
    };
    let served = repovault_server::serve(listener, router, shutdown, stop, GRACE_PERIOD).await;
    // No program the server started outlives it.
    ai.stop_programs();
    served?;
    tracing::info!("RepoVault has stopped");
    Ok(())
}

/// The user and group the Docker image runs as.
const IMAGE_USER: &str = "10001:10001";

/// How to give a Docker volume that a root container left to [`IMAGE_USER`].
fn fix_ownership(data_dir: &std::path::Path) -> String {
    let data_dir = data_dir.display();
    format!(
        " If it is a Docker volume from an older version, Docker Compose gives it to \
         RepoVault's user before the server starts. Without Docker Compose, run: docker run \
         --rm --user 0 --volume <volume>:{data_dir} --entrypoint chown \
         ghcr.io/seanrobertwright/repovault:{} -R {IMAGE_USER} {data_dir}",
        env!("CARGO_PKG_VERSION")
    )
}

/// Resolves when the server is told to stop: by `SIGTERM`, as a container is stopped, or
/// by Ctrl+C.
async fn stop_signal() {
    let interrupted = async {
        if let Err(error) = tokio::signal::ctrl_c().await {
            tracing::error!(%error, "Ctrl+C can't stop the server");
            std::future::pending::<()>().await;
        }
    };
    #[cfg(unix)]
    let terminated = async {
        use tokio::signal::unix::{SignalKind, signal};
        match signal(SignalKind::terminate()) {
            Ok(mut terminate) => {
                terminate.recv().await;
            }
            Err(error) => {
                tracing::error!(%error, "SIGTERM can't stop the server");
                std::future::pending::<()>().await;
            }
        }
    };
    #[cfg(not(unix))]
    let terminated = std::future::pending::<()>();
    tokio::select! {
        () = interrupted => {}
        () = terminated => {}
    }
}
