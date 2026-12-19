//! Serving on a port until the server is told to stop, and stopping cleanly.

use std::{future::Future, io, time::Duration};

use axum::Router;
use repovault_core::{QUIT_TIME_LIMIT, Shutdown};
use tokio::{net::TcpListener, sync::oneshot};

/// How long running requests get to finish once the web server is told to stop.
pub const GRACE_PERIOD: Duration = Duration::from_secs(20);

/// Serves `router` on `listener` until `stop` resolves. Then it takes no more
/// connections and starts no new work, gives the running requests `grace` to finish, and
/// quits with `shutdown`: the running work is cancelled and the database is closed.
/// Requests still running after `grace` are dropped.
pub async fn serve(
    listener: TcpListener,
    router: Router,
    shutdown: Shutdown,
    stop: impl Future<Output = ()> + Send + 'static,
    grace: Duration,
) -> io::Result<()> {
    let (stopping, stopped) = oneshot::channel();
    let closing = shutdown.clone();
    let served = axum::serve(listener, router).with_graceful_shutdown(async move {
        stop.await;
        tracing::info!("RepoVault is stopping");
        closing.stop_new_work();
        let _ = stopping.send(());
    });
    let served = tokio::select! {
        served = served.into_future() => served,
        () = async {
            if stopped.await.is_err() {
                // The server ended without being told to stop.
                std::future::pending::<()>().await;
            }
            tokio::time::sleep(grace).await;
        } => {
            tracing::warn!(?grace, "Dropped the requests still running after the grace period");
            Ok(())
        }
    };
    shutdown.run(QUIT_TIME_LIMIT).await;
    served
}
