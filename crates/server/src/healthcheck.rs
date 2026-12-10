use std::{
    error::Error,
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    time::Duration,
};

use repovault_server::api::{Health, HealthStatus};
use reqwest::{Client, redirect::Policy};

use crate::settings::{Flags, Settings};

/// Longer than the server waits for its database, so its own answer arrives first.
const LIMIT: Duration = Duration::from_secs(5);

/// Asks the running server for its status.
pub async fn run(flags: Flags) -> Result<(), Box<dyn Error>> {
    let address = reachable(Settings::read(flags)?.address());
    let client = Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .timeout(LIMIT)
        .build()?;
    let health: Health = async {
        let request = client.get(format!("http://{address}/healthz"));
        request.send().await?.json().await
    }
    .await
    .map_err(|error| format!("RepoVault didn't answer on {address}: {error}"))?;
    match health.status {
        HealthStatus::Ok => Ok(()),
        HealthStatus::Unavailable => Err("The database isn't answering".into()),
    }
}

/// A server that listens on every address is reached through loopback.
fn reachable(mut address: SocketAddr) -> SocketAddr {
    if address.ip().is_unspecified() {
        address.set_ip(match address.ip() {
            IpAddr::V4(_) => Ipv4Addr::LOCALHOST.into(),
            IpAddr::V6(_) => Ipv6Addr::LOCALHOST.into(),
        });
    }
    address
}
