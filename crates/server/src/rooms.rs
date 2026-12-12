use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, NaiveTime, Timelike, Utc};
use rand::{distributions::Alphanumeric, Rng};
use serde::{Deserialize, Serialize};
use sqlx::Row;
use uuid::Uuid;
use wakerace_shared::{
    ActivePunishment, AlarmSound, LoserRule, MissionStep, PunishmentConfig, PunishmentStatus,
    RoomChatMessage, RoomDetail, RoomMember, RoomSummary, ServerEvent, SharedAlarm, TimezoneMode,
};

use crate::{auth::AuthUser, state::AppState};

fn err(status: StatusCode, msg: &str) -> (StatusCode, Json<serde_json::Value>) {
    (status, Json(serde_json::json!({ "error": msg })))
}

fn gen_invite_code() -> String {
    rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .filter(|c| c.is_ascii_alphanumeric())
        .take(6)
        .map(|c| (c as char).to_ascii_uppercase())
        .collect()
}

#[derive(Debug, Deserialize)]
pub struct CreateRoomReq {
    pub name: String,
    pub max_members: Option<u32>,
}

#[derive(Debug, Deserialize)]
pub struct JoinRoomReq {
    pub invite_code: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateAlarmReq {
    pub title: String,
    pub hour: u8,
    pub minute: u8,
    pub repeat_days: Vec<u8>,
    pub timezone_mode: TimezoneMode,
    pub sound: AlarmSound,
    pub fade_in_secs: u16,
    pub lock_window_minutes: u16,
    pub race_timeout_minutes: u16,
    pub wake_up_check_minutes: Option<u16>,
    pub missions: Vec<MissionStep>,
    pub loser_rule: LoserRule,
    pub punishments: Vec<PunishmentConfig>,
}

#[derive(Debug, Deserialize)]
pub struct ToggleAlarmReq {
    pub enabled: bool,
}

#[derive(Debug, Deserialize)]
pub struct PostMessageReq {
    pub body: String,
    pub kind: Option<String>,
}

pub async fn list_rooms(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<Vec<RoomSummary>>, (StatusCode, Json<serde_json::Value>)> {
    let rows = sqlx::query(
        "SELECT r.id, r.name, r.invite_code, r.owner_id, r.max_members, r.created_at,
                (SELECT COUNT(*) FROM room_members rm2 WHERE rm2.room_id = r.id) as member_count,
                (SELECT COUNT(*) FROM shared_alarms sa WHERE sa.room_id = r.id) as alarm_count
         FROM rooms r
         INNER JOIN room_members rm ON rm.room_id = r.id
         WHERE rm.user_id = ?
         ORDER BY r.created_at DESC",
    )
    .bind(auth.user_id.to_string())
    .fetch_all(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to query rooms"))?;

    let rooms = rows
        .into_iter()
        .map(|row| RoomSummary {
            id: Uuid::parse_str(row.get::<String, _>("id").as_str()).unwrap_or_default(),
            name: row.get("name"),
            invite_code: row.get("invite_code"),
            owner_id: Uuid::parse_str(row.get::<String, _>("owner_id").as_str()).unwrap_or_default(),
            max_members: row.get::<i64, _>("max_members") as u32,
            member_count: row.get::<i64, _>("member_count") as usize,
            alarm_count: row.get::<i64, _>("alarm_count") as usize,
            created_at: DateTime::parse_from_rfc3339(row.get::<String, _>("created_at").as_str())
                .map(|dt| dt.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
        .collect();

    Ok(Json(rooms))
}

pub async fn create_room(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateRoomReq>,
) -> Result<Json<RoomDetail>, (StatusCode, Json<serde_json::Value>)> {
    let name = req.name.trim();
    if name.len() < 2 {
        return Err(err(StatusCode::BAD_REQUEST, "Room name must be at least 2 characters"));
    }

    let room_id = Uuid::new_v4();
    let invite_code = gen_invite_code();
    let now = Utc::now().to_rfc3339();
    let max_members = req.max_members.unwrap_or(20).clamp(2, 20);

    sqlx::query(
        "INSERT INTO rooms (id, name, invite_code, owner_id, max_members, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(room_id.to_string())
    .bind(name)
    .bind(&invite_code)
    .bind(auth.user_id.to_string())
    .bind(max_members as i64)
    .bind(&now)
    .execute(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to create room"))?;

    sqlx::query("INSERT INTO room_members (room_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)")
        .bind(room_id.to_string())
        .bind(auth.user_id.to_string())
        .bind(&now)
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to join created room"))?;

    get_room_detail_inner(&state, room_id).await.map(Json)
}

pub async fn join_room(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<JoinRoomReq>,
) -> Result<Json<RoomDetail>, (StatusCode, Json<serde_json::Value>)> {
    let code = req.invite_code.trim().to_uppercase();
    let row = sqlx::query(
        "SELECT id, max_members, (SELECT COUNT(*) FROM room_members WHERE room_id = rooms.id) as member_count FROM rooms WHERE invite_code = ?",
    )
    .bind(&code)
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
    .ok_or_else(|| err(StatusCode::NOT_FOUND, "Invalid invite code"))?;

    let room_id = Uuid::parse_str(row.get::<String, _>("id").as_str()).unwrap_or_default();
    let max_members = row.get::<i64, _>("max_members");
    let member_count = row.get::<i64, _>("member_count");
    let already = sqlx::query("SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?")
        .bind(room_id.to_string())
        .bind(auth.user_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .is_some();

    if !already && member_count >= max_members {
        return Err(err(StatusCode::BAD_REQUEST, "Lobby is full (max capacity reached)"));
    }

    let now = Utc::now().to_rfc3339();

    sqlx::query("INSERT OR IGNORE INTO room_members (room_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)")
        .bind(room_id.to_string())
        .bind(auth.user_id.to_string())
        .bind(&now)
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to join room"))?;

    state
        .hub
        .broadcast_room(room_id, ServerEvent::RoomUpdated { room_id })
        .await;

    get_room_detail_inner(&state, room_id).await.map(Json)
}

pub async fn leave_room(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    // Anti-cheat lock window check: disallow leaving if an enabled alarm starts within its lock window
    let alarms = fetch_room_alarms(&state, room_id).await?;
    let now = Utc::now();
    for alarm in alarms.iter().filter(|a| a.enabled && a.lock_window_minutes > 0) {
        if let Some(alarm_time) = NaiveTime::from_hms_opt(alarm.hour as u32, alarm.minute as u32, 0) {
            let today_alarm = now.date_naive().and_time(alarm_time);
            let mut diff_mins = (today_alarm - now.naive_utc()).num_minutes();
            if diff_mins < 0 {
                diff_mins += 1440;
            }
            if diff_mins <= alarm.lock_window_minutes as i64 {
                return Err(err(
                    StatusCode::FORBIDDEN,
                    "Anti-cheat lock window active: cannot leave room right before an alarm!",
                ));
            }
        }
    }

    sqlx::query("DELETE FROM room_members WHERE room_id = ? AND user_id = ?")
        .bind(room_id.to_string())
        .bind(auth.user_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to leave room"))?;

    state
        .hub
        .broadcast_room(room_id, ServerEvent::RoomUpdated { room_id })
        .await;

    Ok(Json(serde_json::json!({ "left": true })))
}

pub async fn get_room_detail(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<Uuid>,
) -> Result<Json<RoomDetail>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    get_room_detail_inner(&state, room_id).await.map(Json)
}

pub async fn ensure_member(
    state: &AppState,
    room_id: Uuid,
    user_id: Uuid,
) -> Result<(), (StatusCode, Json<serde_json::Value>)> {
    let exists = sqlx::query("SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?")
        .bind(room_id.to_string())
        .bind(user_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;

    if exists.is_none() {
        return Err(err(StatusCode::FORBIDDEN, "You are not a member of this room"));
    }
    Ok(())
}

pub async fn get_room_detail_inner(
    state: &AppState,
    room_id: Uuid,
) -> Result<RoomDetail, (StatusCode, Json<serde_json::Value>)> {
    let room_row = sqlx::query(
        "SELECT id, name, invite_code, owner_id, max_members, weekly_pot_points, weekend_votes_json, created_at FROM rooms WHERE id = ?",
    )
        .bind(room_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Room not found"))?;

    let member_rows = sqlx::query(
        "SELECT u.id, u.username, u.display_name, rm.role, u.elo, u.streak, u.wins, u.losses
         FROM room_members rm
         INNER JOIN users u ON u.id = rm.user_id
         WHERE rm.room_id = ?
         ORDER BY u.elo DESC, u.wins DESC",
    )
    .bind(room_id.to_string())
    .fetch_all(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to query members"))?;

    let active_punishments = fetch_room_punishments(state, room_id).await?;

    let members = member_rows
        .into_iter()
        .map(|row| {
            let uid = Uuid::parse_str(row.get::<String, _>("id").as_str()).unwrap_or_default();
            let shame_badge = active_punishments.iter().find_map(|p| {
                if p.user_id == uid && p.status == PunishmentStatus::Active {
                    if let PunishmentConfig::ShameBadge { title, .. } = &p.config {
                        return Some(title.clone());
                    }
                }
                None
            });
            RoomMember {
                user_id: uid,
                username: row.get("username"),
                display_name: row.get("display_name"),
                role: row.get("role"),
                elo: row.get("elo"),
                streak: row.get("streak"),
                wins: row.get("wins"),
                losses: row.get("losses"),
                shame_badge,
            }
        })
        .collect();

    let alarms = fetch_room_alarms(state, room_id).await?;

    let weekend_free_votes: Vec<Uuid> = serde_json::from_str(
        room_row.get::<String, _>("weekend_votes_json").as_str(),
    )
    .unwrap_or_default();

    Ok(RoomDetail {
        id: room_id,
        name: room_row.get("name"),
        invite_code: room_row.get("invite_code"),
        owner_id: Uuid::parse_str(room_row.get::<String, _>("owner_id").as_str()).unwrap_or_default(),
        max_members: room_row.get::<i64, _>("max_members") as u32,
        created_at: DateTime::parse_from_rfc3339(room_row.get::<String, _>("created_at").as_str())
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
        weekly_pot_points: room_row.get("weekly_pot_points"),
        weekend_free_votes,
        members,
        alarms,
        active_punishments,
    })
}

pub async fn fetch_room_alarms(
    state: &AppState,
    room_id: Uuid,
) -> Result<Vec<SharedAlarm>, (StatusCode, Json<serde_json::Value>)> {
    let rows = sqlx::query("SELECT * FROM shared_alarms WHERE room_id = ? ORDER BY hour ASC, minute ASC")
        .bind(room_id.to_string())
        .fetch_all(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to query alarms"))?;

    let mut out = Vec::with_capacity(rows.len());
    for r in rows {
        let alarm = SharedAlarm {
            id: Uuid::parse_str(r.get::<String, _>("id").as_str()).unwrap_or_default(),
            room_id,
            title: r.get("title"),
            hour: r.get::<i64, _>("hour") as u8,
            minute: r.get::<i64, _>("minute") as u8,
            repeat_days: serde_json::from_str(r.get::<String, _>("repeat_days_json").as_str())
                .unwrap_or_default(),
            timezone_mode: serde_json::from_str(r.get::<String, _>("timezone_mode").as_str())
                .unwrap_or_default(),
            enabled: r.get::<i64, _>("enabled") != 0,
            sound: serde_json::from_str(r.get::<String, _>("sound").as_str()).unwrap_or_default(),
            fade_in_secs: r.get::<i64, _>("fade_in_secs") as u16,
            lock_window_minutes: r.get::<i64, _>("lock_window_minutes") as u16,
            race_timeout_minutes: r.get::<i64, _>("race_timeout_minutes") as u16,
            wake_up_check_minutes: r
                .get::<Option<i64>, _>("wake_up_check_minutes")
                .map(|v| v as u16),
            missions: serde_json::from_str(r.get::<String, _>("missions_json").as_str())
                .unwrap_or_default(),
            loser_rule: serde_json::from_str(r.get::<String, _>("loser_rule_json").as_str())
                .unwrap_or_default(),
            punishments: serde_json::from_str(r.get::<String, _>("punishments_json").as_str())
                .unwrap_or_default(),
            created_at: DateTime::parse_from_rfc3339(r.get::<String, _>("created_at").as_str())
                .map(|dt| dt.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        };
        out.push(alarm);
    }
    Ok(out)
}

pub async fn fetch_room_punishments(
    state: &AppState,
    room_id: Uuid,
) -> Result<Vec<ActivePunishment>, (StatusCode, Json<serde_json::Value>)> {
    let rows = sqlx::query("SELECT * FROM punishments WHERE room_id = ? ORDER BY created_at DESC LIMIT 50")
        .bind(room_id.to_string())
        .fetch_all(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to query punishments"))?;

    Ok(rows.into_iter().map(row_to_punishment).collect())
}

pub fn row_to_punishment(r: sqlx::sqlite::SqliteRow) -> ActivePunishment {
    ActivePunishment {
        id: Uuid::parse_str(r.get::<String, _>("id").as_str()).unwrap_or_default(),
        room_id: Uuid::parse_str(r.get::<String, _>("room_id").as_str()).unwrap_or_default(),
        race_id: Uuid::parse_str(r.get::<String, _>("race_id").as_str()).unwrap_or_default(),
        user_id: Uuid::parse_str(r.get::<String, _>("user_id").as_str()).unwrap_or_default(),
        username: r.get("username"),
        config: serde_json::from_str(r.get::<String, _>("config_json").as_str())
            .unwrap_or(PunishmentConfig::MandatorySelfie),
        status: serde_json::from_str(r.get::<String, _>("status").as_str())
            .unwrap_or(PunishmentStatus::Active),
        created_at: DateTime::parse_from_rfc3339(r.get::<String, _>("created_at").as_str())
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
        expires_at: r
            .get::<Option<String>, _>("expires_at")
            .and_then(|s| DateTime::parse_from_rfc3339(&s).ok())
            .map(|dt| dt.with_timezone(&Utc)),
        resolved_at: r
            .get::<Option<String>, _>("resolved_at")
            .and_then(|s| DateTime::parse_from_rfc3339(&s).ok())
            .map(|dt| dt.with_timezone(&Utc)),
    }
}

pub async fn create_alarm(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<Uuid>,
    Json(req): Json<CreateAlarmReq>,
) -> Result<Json<SharedAlarm>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    if req.hour > 23 || req.minute > 59 || req.missions.is_empty() {
        return Err(err(
            StatusCode::BAD_REQUEST,
            "Valid time (0-23:0-59) and at least 1 mission are required",
        ));
    }

    let id = Uuid::new_v4();
    let now = Utc::now();
    let alarm = SharedAlarm {
        id,
        room_id,
        title: req.title.trim().to_string(),
        hour: req.hour,
        minute: req.minute,
        repeat_days: req.repeat_days,
        timezone_mode: req.timezone_mode,
        enabled: true,
        sound: req.sound,
        fade_in_secs: req.fade_in_secs,
        lock_window_minutes: req.lock_window_minutes,
        race_timeout_minutes: req.race_timeout_minutes.max(1),
        wake_up_check_minutes: req.wake_up_check_minutes,
        missions: req.missions,
        loser_rule: req.loser_rule,
        punishments: req.punishments,
        created_at: now,
    };

    sqlx::query(
        "INSERT INTO shared_alarms
         (id, room_id, title, hour, minute, repeat_days_json, timezone_mode, enabled, sound, fade_in_secs, lock_window_minutes, race_timeout_minutes, wake_up_check_minutes, missions_json, loser_rule_json, punishments_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(alarm.id.to_string())
    .bind(room_id.to_string())
    .bind(&alarm.title)
    .bind(alarm.hour as i64)
    .bind(alarm.minute as i64)
    .bind(serde_json::to_string(&alarm.repeat_days).unwrap_or_default())
    .bind(serde_json::to_string(&alarm.timezone_mode).unwrap_or_default())
    .bind(serde_json::to_string(&alarm.sound).unwrap_or_default())
    .bind(alarm.fade_in_secs as i64)
    .bind(alarm.lock_window_minutes as i64)
    .bind(alarm.race_timeout_minutes as i64)
    .bind(alarm.wake_up_check_minutes.map(|v| v as i64))
    .bind(serde_json::to_string(&alarm.missions).unwrap_or_default())
    .bind(serde_json::to_string(&alarm.loser_rule).unwrap_or_default())
    .bind(serde_json::to_string(&alarm.punishments).unwrap_or_default())
    .bind(now.to_rfc3339())
    .execute(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to save alarm"))?;

    state
        .hub
        .broadcast_room(room_id, ServerEvent::RoomUpdated { room_id })
        .await;

    Ok(Json(alarm))
}

pub async fn toggle_alarm(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((room_id, alarm_id)): Path<(Uuid, Uuid)>,
    Json(req): Json<ToggleAlarmReq>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    sqlx::query("UPDATE shared_alarms SET enabled = ? WHERE id = ? AND room_id = ?")
        .bind(if req.enabled { 1 } else { 0 })
        .bind(alarm_id.to_string())
        .bind(room_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to update alarm"))?;

    state
        .hub
        .broadcast_room(room_id, ServerEvent::RoomUpdated { room_id })
        .await;

    Ok(Json(serde_json::json!({ "enabled": req.enabled })))
}

pub async fn delete_alarm(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((room_id, alarm_id)): Path<(Uuid, Uuid)>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    sqlx::query("DELETE FROM shared_alarms WHERE id = ? AND room_id = ?")
        .bind(alarm_id.to_string())
        .bind(room_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to delete alarm"))?;

    state
        .hub
        .broadcast_room(room_id, ServerEvent::RoomUpdated { room_id })
        .await;

    Ok(Json(serde_json::json!({ "deleted": true })))
}

pub async fn list_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<Uuid>,
) -> Result<Json<Vec<RoomChatMessage>>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    let rows = sqlx::query(
        "SELECT id, room_id, user_id, username, kind, body, created_at
         FROM room_messages WHERE room_id = ? ORDER BY created_at DESC LIMIT 60",
    )
    .bind(room_id.to_string())
    .fetch_all(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to load chat"))?;

    let mut msgs: Vec<RoomChatMessage> = rows
        .into_iter()
        .map(|r| RoomChatMessage {
            id: Uuid::parse_str(r.get::<String, _>("id").as_str()).unwrap_or_default(),
            room_id,
            user_id: r
                .get::<Option<String>, _>("user_id")
                .and_then(|s| Uuid::parse_str(&s).ok()),
            username: r.get("username"),
            kind: r.get("kind"),
            body: r.get("body"),
            created_at: DateTime::parse_from_rfc3339(r.get::<String, _>("created_at").as_str())
                .map(|dt| dt.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
        .collect();
    msgs.reverse();
    Ok(Json(msgs))
}

pub async fn post_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<Uuid>,
    Json(req): Json<PostMessageReq>,
) -> Result<Json<RoomChatMessage>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    let body = req.body.trim();
    if body.is_empty() {
        return Err(err(StatusCode::BAD_REQUEST, "Message cannot be empty"));
    }

    let user_row = sqlx::query("SELECT display_name FROM users WHERE id = ?")
        .bind(auth.user_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;
    let display_name = user_row
        .map(|r| r.get::<String, _>("display_name"))
        .unwrap_or(auth.username.clone());

    let msg = RoomChatMessage {
        id: Uuid::new_v4(),
        room_id,
        user_id: Some(auth.user_id),
        username: display_name,
        kind: req.kind.unwrap_or_else(|| "chat".to_string()),
        body: body.to_string(),
        created_at: Utc::now(),
    };

    sqlx::query(
        "INSERT INTO room_messages (id, room_id, user_id, username, kind, body, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(msg.id.to_string())
    .bind(room_id.to_string())
    .bind(auth.user_id.to_string())
    .bind(&msg.username)
    .bind(&msg.kind)
    .bind(&msg.body)
    .bind(msg.created_at.to_rfc3339())
    .execute(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to save message"))?;

    state
        .hub
        .broadcast_room(
            room_id,
            ServerEvent::RoomChatMessage {
                message: msg.clone(),
            },
        )
        .await;

    Ok(Json(msg))
}

#[derive(Debug, Serialize)]
pub struct HealthResp {
    pub ok: bool,
    pub gemini_enabled: bool,
    pub timestamp: DateTime<Utc>,
}

pub async fn health(State(state): State<AppState>) -> Json<HealthResp> {
    Json(HealthResp {
        ok: true,
        gemini_enabled: state
            .gemini_api_key
            .as_ref()
            .is_some_and(|k| !k.trim().is_empty()),
        timestamp: Utc::now(),
    })
}

pub fn _unused_timelike_marker() -> u32 {
    Utc::now().hour()
}

pub async fn toggle_weekend_vote(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<Uuid>,
) -> Result<Json<RoomDetail>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    let row = sqlx::query("SELECT weekend_votes_json FROM rooms WHERE id = ?")
        .bind(room_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Room not found"))?;

    let mut votes: Vec<Uuid> =
        serde_json::from_str(row.get::<String, _>("weekend_votes_json").as_str())
            .unwrap_or_default();

    if let Some(pos) = votes.iter().position(|id| *id == auth.user_id) {
        votes.remove(pos);
    } else {
        votes.push(auth.user_id);
    }

    sqlx::query("UPDATE rooms SET weekend_votes_json = ? WHERE id = ?")
        .bind(serde_json::to_string(&votes).unwrap_or_else(|_| "[]".into()))
        .bind(room_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to save vote"))?;

    state
        .hub
        .broadcast_room(room_id, ServerEvent::RoomUpdated { room_id })
        .await;

    get_room_detail_inner(&state, room_id).await.map(Json)
}

pub async fn use_joker_pass(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    let row = sqlx::query("SELECT display_name, vacation_passes FROM users WHERE id = ?")
        .bind(auth.user_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "User not found"))?;

    let passes: i64 = row.get("vacation_passes");
    if passes <= 0 {
        return Err(err(StatusCode::BAD_REQUEST, "No Joker passes remaining this month"));
    }
    let display_name: String = row.get("display_name");
    let remaining = passes - 1;

    sqlx::query("UPDATE users SET vacation_passes = ? WHERE id = ?")
        .bind(remaining)
        .bind(auth.user_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to update Joker pass"))?;

    let msg = RoomChatMessage {
        id: Uuid::new_v4(),
        room_id,
        user_id: None,
        username: "WakeRace Referee".into(),
        kind: "system".into(),
        body: format!("{display_name} activated a Joker Pass (sick/rest day). {remaining} left."),
        created_at: Utc::now(),
    };

    sqlx::query(
        "INSERT INTO room_messages (id, room_id, user_id, username, kind, body, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)",
    )
    .bind(msg.id.to_string())
    .bind(room_id.to_string())
    .bind(&msg.username)
    .bind(&msg.kind)
    .bind(&msg.body)
    .bind(msg.created_at.to_rfc3339())
    .execute(&state.pool)
    .await
    .ok();

    state
        .hub
        .broadcast_room(room_id, ServerEvent::RoomChatMessage { message: msg })
        .await;
    state
        .hub
        .broadcast_room(room_id, ServerEvent::RoomUpdated { room_id })
        .await;

    Ok(Json(serde_json::json!({ "remaining_passes": remaining })))
}
