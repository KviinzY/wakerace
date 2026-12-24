use std::net::SocketAddr;
use tracing::info;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};
use wakerace_server::{build_router, db, state::AppState};

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "wakerace_server=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "sqlite://wakerace.db?mode=rwc".to_string());
    let jwt_secret = std::env::var("JWT_SECRET")
        .unwrap_or_else(|_| "wakerace-dev-secret-change-in-production".to_string());
    let gemini_api_key = std::env::var("GEMINI_API_KEY").ok();
    let gemini_model = std::env::var("GEMINI_MODEL")
        .unwrap_or_else(|_| "gemini-3.5-flash-lite".to_string());
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);

    let pool = db::init_pool(&database_url)
        .await
        .expect("Failed to initialize SQLite database");

    let state = AppState::new(pool, jwt_secret, gemini_api_key, gemini_model);
    let sweeper_state = state.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(20)).await;
            wakerace_server::friends::sweep_expired_challenges(&sweeper_state).await;
        }
    });
    info!("Friend dare & duel expiry sweeper enabled every 20 seconds");

    let app = build_router(state);

    let keepalive_base = std::env::var("KEEPALIVE_URL")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            std::env::var("RENDER_EXTERNAL_URL")
                .ok()
                .filter(|s| !s.trim().is_empty())
        });
    if let Some(base) = keepalive_base {
        let ping_url = format!("{}/health", base.trim_end_matches('/'));
        tokio::spawn(async move {
            let client = reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(30))
                .build()
                .unwrap_or_default();
            loop {
                tokio::time::sleep(std::time::Duration::from_secs(600)).await;
                if let Err(err) = client.get(&ping_url).send().await {
                    tracing::warn!("Keep-alive ping failed for {ping_url}: {err}");
                }
            }
        });
        info!("Keep-alive self-ping enabled every 10 minutes");
    }

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    info!("WakeRace server listening on http://{addr}");

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind port");
    axum::serve(listener, app).await.expect("Server error");
}
