pub mod auth;
pub mod db;
pub mod friends;
pub mod races;
pub mod rooms;
pub mod state;
pub mod vision;

use axum::{
    routing::{delete, get, post, put},
    Router,
};
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;

use state::AppState;

pub fn build_router(state: AppState) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    Router::new()
        .route("/health", get(rooms::health))
        .route("/api/health", get(rooms::health))
        .route(
            "/api/ios-shortcut/status/{username}",
            get(races::ios_shortcut_status),
        )
        .route("/api/auth/register", post(auth::register))
        .route("/api/auth/login", post(auth::login))
        .route("/api/auth/guest", post(auth::guest))
        .route("/api/auth/me", get(auth::me))
        .route("/api/rooms", get(rooms::list_rooms).post(rooms::create_room))
        .route("/api/rooms/join", post(rooms::join_room))
        .route("/api/rooms/{room_id}", get(rooms::get_room_detail))
        .route("/api/rooms/{room_id}/leave", post(rooms::leave_room))
        .route(
            "/api/rooms/{room_id}/weekend-vote",
            post(rooms::toggle_weekend_vote),
        )
        .route("/api/rooms/{room_id}/joker", post(rooms::use_joker_pass))
        .route("/api/rooms/{room_id}/alarms", post(rooms::create_alarm))
        .route(
            "/api/rooms/{room_id}/alarms/{alarm_id}",
            delete(rooms::delete_alarm),
        )
        .route(
            "/api/rooms/{room_id}/alarms/{alarm_id}/toggle",
            post(rooms::toggle_alarm),
        )
        .route(
            "/api/rooms/{room_id}/alarms/{alarm_id}/start-race",
            post(races::start_race),
        )
        .route("/api/rooms/{room_id}/simulate-race", post(races::simulate_race))
        .route(
            "/api/rooms/{room_id}/messages",
            get(rooms::list_messages).post(rooms::post_message),
        )
        .route("/api/races/{race_id}", get(races::get_race))
        .route("/api/races/{race_id}/dismiss", post(races::dismiss_alarm))
        .route("/api/races/{race_id}/progress", post(races::report_progress))
        .route("/api/races/{race_id}/complete", post(races::complete_race))
        .route("/api/races/{race_id}/forfeit", post(races::forfeit_race))
        .route(
            "/api/races/{race_id}/photo-proof",
            post(races::submit_photo_proof),
        )
        .route(
            "/api/races/{race_id}/photo-proof/{proof_id}/vote",
            post(races::vote_photo_proof),
        )
        .route(
            "/api/punishments/active",
            get(races::get_my_active_punishments),
        )
        .route(
            "/api/punishments/{punishment_id}/redeem",
            post(races::redeem_punishment),
        )
        .route(
            "/api/punishments/{punishment_id}/approve-dare",
            post(races::approve_dare_punishment),
        )
        .route(
            "/api/punishments/{punishment_id}/sabotage",
            post(races::assign_sabotage),
        )
        .route("/api/profile/active-hours", put(friends::update_active_hours))
        .route("/api/stats/sync", post(friends::sync_stats))
        .route("/api/friends/hub", get(friends::get_friends_hub))
        .route("/api/friends/request", post(friends::send_friend_request))
        .route(
            "/api/friends/requests/{request_id}/respond",
            post(friends::respond_friend_request),
        )
        .route("/api/friends/{friend_user_id}", delete(friends::remove_friend))
        .route("/api/friends/challenges", post(friends::create_friend_challenge))
        .route(
            "/api/friends/challenges/{challenge_id}/respond",
            post(friends::respond_friend_challenge),
        )
        .route(
            "/api/friends/challenges/{challenge_id}/complete",
            post(friends::complete_friend_challenge),
        )
        .route(
            "/api/friends/challenges/{challenge_id}/fail",
            post(friends::fail_friend_challenge),
        )
        .route(
            "/api/friends/feed/{activity_id}/react",
            post(friends::react_feed_item),
        )
        .route("/ws", get(state::ws_handler))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
