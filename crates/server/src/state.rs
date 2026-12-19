use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{broadcast, RwLock};
use uuid::Uuid;
use wakerace_shared::{
    ActivePunishment, ClientEvent, PhotoProofSubmission, RaceSummary, ServerEvent,
};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::StatusCode,
    response::IntoResponse,
};
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;

use crate::auth::verify_token;

#[derive(Clone)]
pub struct LiveRaceRecord {
    pub summary: RaceSummary,
    pub alarm_title: String,
    pub punishments: Vec<wakerace_shared::PunishmentConfig>,
}

#[derive(Clone)]
pub struct RoomHub {
    pub room_channels: Arc<RwLock<HashMap<Uuid, broadcast::Sender<ServerEvent>>>>,
    pub global_channel: broadcast::Sender<ServerEvent>,
}

impl RoomHub {
    pub fn new() -> Self {
        let (tx, _) = broadcast::channel(512);
        Self {
            room_channels: Arc::new(RwLock::new(HashMap::new())),
            global_channel: tx,
        }
    }

    pub async fn subscribe_room(&self, room_id: Uuid) -> broadcast::Receiver<ServerEvent> {
        let mut map = self.room_channels.write().await;
        let tx = map
            .entry(room_id)
            .or_insert_with(|| broadcast::channel(256).0);
        tx.subscribe()
    }

    pub async fn broadcast_room(&self, room_id: Uuid, event: ServerEvent) {
        let map = self.room_channels.read().await;
        if let Some(tx) = map.get(&room_id) {
            let _ = tx.send(event.clone());
        }
        let _ = self.global_channel.send(event);
    }
}

impl Default for RoomHub {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Clone)]
pub struct AppState {
    pub pool: sqlx::SqlitePool,
    pub jwt_secret: String,
    pub gemini_api_key: Option<String>,
    pub gemini_model: String,
    pub http: reqwest::Client,
    pub hub: RoomHub,
    pub active_races: Arc<RwLock<HashMap<Uuid, LiveRaceRecord>>>,
    pub pending_proofs: Arc<RwLock<HashMap<Uuid, PhotoProofSubmission>>>,
    pub proof_votes: Arc<RwLock<HashMap<Uuid, HashMap<Uuid, bool>>>>,
}

impl AppState {
    pub fn new(
        pool: sqlx::SqlitePool,
        jwt_secret: String,
        gemini_api_key: Option<String>,
        gemini_model: String,
    ) -> Self {
        Self {
            pool,
            jwt_secret,
            gemini_api_key,
            gemini_model,
            http: reqwest::Client::new(),
            hub: RoomHub::new(),
            active_races: Arc::new(RwLock::new(HashMap::new())),
            pending_proofs: Arc::new(RwLock::new(HashMap::new())),
            proof_votes: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub async fn emit_punishment(&self, punishment: ActivePunishment) {
        let room_id = punishment.room_id;
        self.hub
            .broadcast_room(room_id, ServerEvent::PunishmentIssued { punishment })
            .await;
    }
}

#[derive(Debug, Deserialize)]
pub struct WsQuery {
    pub token: String,
    pub room_id: Option<Uuid>,
}

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    Query(query): Query<WsQuery>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    let Ok(auth) = verify_token(&query.token, &state.jwt_secret) else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    ws.on_upgrade(move |socket| handle_socket(socket, state, auth.user_id, query.room_id))
        .into_response()
}

async fn handle_socket(
    socket: WebSocket,
    state: AppState,
    user_id: Uuid,
    initial_room: Option<Uuid>,
) {
    let (mut sender, mut receiver) = socket.split();

    let hello = ServerEvent::Connected { user_id };
    if let Ok(txt) = serde_json::to_string(&hello) {
        let _ = sender.send(Message::Text(txt.into())).await;
    }

    let mut global_rx = state.hub.global_channel.subscribe();
    let mut room_rx = if let Some(rid) = initial_room {
        Some(state.hub.subscribe_room(rid).await)
    } else {
        None
    };

    loop {
        tokio::select! {
            msg = receiver.next() => {
                match msg {
                    Some(Ok(Message::Text(txt))) => {
                        if let Ok(ev) = serde_json::from_str::<ClientEvent>(&txt) {
                            match ev {
                                ClientEvent::SubscribeRoom { room_id } => {
                                    room_rx = Some(state.hub.subscribe_room(room_id).await);
                                }
                                ClientEvent::UnsubscribeRoom { .. } => {
                                    room_rx = None;
                                }
                                ClientEvent::Ping => {
                                    if let Ok(pong) = serde_json::to_string(&ServerEvent::Pong) {
                                        let _ = sender.send(Message::Text(pong.into())).await;
                                    }
                                }
                            }
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    _ => {}
                }
            }
            ev = async {
                if let Some(rx) = room_rx.as_mut() {
                    rx.recv().await
                } else {
                    global_rx.recv().await
                }
            } => {
                if let Ok(event) = ev {
                    if let Ok(txt) = serde_json::to_string(&event) {
                        if sender.send(Message::Text(txt.into())).await.is_err() {
                            break;
                        }
                    }
                }
            }
        }
    }
}
