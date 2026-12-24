use std::collections::HashSet;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Duration, Timelike, Utc};
use serde::{Deserialize, Serialize};
use sqlx::Row;
use uuid::Uuid;
use wakerace_shared::{
    ActivePunishment, ActivityFeedItem, BlockDurationMode, CompleteFriendChallengeReq,
    CreateFriendChallengeReq, FriendChallenge, FriendChallengeKind, FriendChallengeStatus,
    FriendH2HStats, FriendInfo, FriendRequestItem, FriendRequestStatus, FriendsHubResponse,
    MissionStep, PunishmentConfig, PunishmentStatus, ReactFeedReq, RespondFriendChallengeReq,
    RespondFriendRequestReq, SendFriendRequestReq, ServerEvent, SyncStatsReq, UpdateActiveHoursReq,
    WeeklyLeaderboardEntry,
};

use crate::auth::{ensure_user_friend_code, AuthUser};
use crate::state::AppState;

fn err(status: StatusCode, msg: &str) -> (StatusCode, Json<serde_json::Value>) {
    (status, Json(serde_json::json!({ "error": msg })))
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct StoredUserStats {
    #[serde(default)]
    last_date: String,
    #[serde(default)]
    today_reps: u32,
    #[serde(default)]
    total_reps: u32,
    #[serde(default)]
    weekly_reps: u32,
    #[serde(default)]
    weekly_points: u32,
    #[serde(default)]
    week_key: String,
    #[serde(default)]
    alarms_completed: u32,
    #[serde(default)]
    duels_won: u32,
}

fn current_week_key(now: DateTime<Utc>) -> String {
    format!("{}", now.format("%G-W%V"))
}

pub const MIN_ACTIVE_HOURS: u8 = 4;

pub fn active_window_hours(start_hour: u8, end_hour: u8) -> u8 {
    if start_hour == 0 && end_hour >= 24 {
        return 24;
    }
    let s = start_hour % 24;
    if end_hour >= 24 {
        return 24 - s;
    }
    let e = end_hour % 24;
    if e > s {
        e - s
    } else if e < s {
        (24 - s) + e
    } else {
        0
    }
}

pub fn is_within_active_hours(
    start_hour: u8,
    end_hour: u8,
    tz_offset_minutes: i32,
    now: DateTime<Utc>,
) -> bool {
    if start_hour == 0 && end_hour >= 24 {
        return true;
    }
    let local = now + Duration::minutes(tz_offset_minutes as i64);
    let hour = local.hour() as u8;
    if start_hour < end_hour {
        hour >= start_hour && hour < end_hour
    } else if start_hour > end_hour {
        hour >= start_hour || hour < end_hour
    } else {
        true
    }
}

fn canonical_pair(a: Uuid, b: Uuid) -> (String, String) {
    let sa = a.to_string();
    let sb = b.to_string();
    if sa <= sb {
        (sa, sb)
    } else {
        (sb, sa)
    }
}

fn compute_friend_punishment_expiry(
    cfg: &PunishmentConfig,
    now: DateTime<Utc>,
) -> Option<DateTime<Utc>> {
    match cfg {
        PunishmentConfig::PhoneLockdown {
            duration_minutes, ..
        } => Some(now + Duration::minutes((*duration_minutes).max(1) as i64)),
        PunishmentConfig::AppBlock { duration_mode, .. } => match duration_mode {
            BlockDurationMode::Minutes { minutes } => {
                Some(now + Duration::minutes((*minutes).max(1) as i64))
            }
            BlockDurationMode::Hours { hours } => {
                Some(now + Duration::hours((*hours).max(1) as i64))
            }
            BlockDurationMode::UntilEndOfDay => {
                let tomorrow = now.date_naive().succ_opt().unwrap_or(now.date_naive());
                tomorrow
                    .and_hms_opt(0, 0, 0)
                    .map(|ndt| DateTime::<Utc>::from_naive_utc_and_offset(ndt, Utc))
            }
            BlockDurationMode::UntilRedemption => None,
        },
        PunishmentConfig::ShameBadge { duration_hours, .. } => {
            Some(now + Duration::hours((*duration_hours).max(1) as i64))
        }
        _ => Some(now + Duration::hours(24)),
    }
}

async fn issue_friend_punishment(
    state: &AppState,
    user_id: Uuid,
    username: &str,
    challenge_id: Uuid,
    cfg: &PunishmentConfig,
) {
    if let PunishmentConfig::PointsPenalty {
        elo_loss,
        break_streak,
    } = cfg
    {
        if *break_streak {
            let _ = sqlx::query(
                "UPDATE users SET losses = losses + 1, streak = 0, elo = MAX(100, elo - ?) WHERE id = ?",
            )
            .bind(elo_loss)
            .bind(user_id.to_string())
            .execute(&state.pool)
            .await;
        } else {
            let _ = sqlx::query(
                "UPDATE users SET losses = losses + 1, elo = MAX(100, elo - ?) WHERE id = ?",
            )
            .bind(elo_loss)
            .bind(user_id.to_string())
            .execute(&state.pool)
            .await;
        }
        return;
    }

    let now = Utc::now();
    let expires_at = compute_friend_punishment_expiry(cfg, now);
    let punishment = ActivePunishment {
        id: Uuid::new_v4(),
        room_id: Uuid::nil(),
        race_id: challenge_id,
        user_id,
        username: username.to_string(),
        config: cfg.clone(),
        status: PunishmentStatus::Active,
        created_at: now,
        expires_at,
        resolved_at: None,
    };

    let _ = sqlx::query(
        "INSERT INTO punishments (id, room_id, race_id, user_id, username, config_json, status, created_at, expires_at, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)",
    )
    .bind(punishment.id.to_string())
    .bind(punishment.room_id.to_string())
    .bind(punishment.race_id.to_string())
    .bind(punishment.user_id.to_string())
    .bind(&punishment.username)
    .bind(serde_json::to_string(&punishment.config).unwrap_or_default())
    .bind(serde_json::to_string(&punishment.status).unwrap_or_default())
    .bind(punishment.created_at.to_rfc3339())
    .bind(punishment.expires_at.map(|d| d.to_rfc3339()))
    .execute(&state.pool)
    .await;

    state.emit_punishment(punishment).await;
}

async fn post_activity(
    state: &AppState,
    user_id: Uuid,
    username: &str,
    display_name: &str,
    kind: &str,
    summary: String,
    reps_count: u32,
) {
    let item = ActivityFeedItem {
        id: Uuid::new_v4(),
        user_id,
        username: username.to_string(),
        display_name: display_name.to_string(),
        kind: kind.to_string(),
        summary,
        reps_count,
        hype_count: 0,
        roast_count: 0,
        my_reaction: None,
        created_at: Utc::now(),
    };

    let _ = sqlx::query(
        "INSERT INTO activity_feed (id, user_id, username, display_name, kind, summary, reps_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(item.id.to_string())
    .bind(item.user_id.to_string())
    .bind(&item.username)
    .bind(&item.display_name)
    .bind(&item.kind)
    .bind(&item.summary)
    .bind(item.reps_count as i64)
    .bind(item.created_at.to_rfc3339())
    .execute(&state.pool)
    .await;

    let _ = state
        .hub
        .global_channel
        .send(ServerEvent::ActivityFeedUpdated { item });
}

fn parse_dt(s: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(s)
        .map(|d| d.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now())
}

fn parse_opt_dt(s: Option<String>) -> Option<DateTime<Utc>> {
    s.and_then(|v| DateTime::parse_from_rfc3339(&v).ok())
        .map(|d| d.with_timezone(&Utc))
}

fn row_to_challenge(row: &sqlx::sqlite::SqliteRow) -> Option<FriendChallenge> {
    let id = Uuid::parse_str(row.get::<String, _>("id").as_str()).ok()?;
    let sender_id = Uuid::parse_str(row.get::<String, _>("sender_id").as_str()).ok()?;
    let recipient_id = Uuid::parse_str(row.get::<String, _>("recipient_id").as_str()).ok()?;
    let turn_user_id = Uuid::parse_str(row.get::<String, _>("turn_user_id").as_str()).ok()?;
    let kind: FriendChallengeKind = serde_json::from_str(row.get::<String, _>("kind").as_str()).ok()?;
    let status: FriendChallengeStatus =
        serde_json::from_str(row.get::<String, _>("status").as_str()).ok()?;
    let mission: MissionStep =
        serde_json::from_str(row.get::<String, _>("mission_json").as_str()).ok()?;
    let punishment: PunishmentConfig =
        serde_json::from_str(row.get::<String, _>("punishment_json").as_str()).ok()?;
    let winner_id = row
        .get::<Option<String>, _>("winner_id")
        .and_then(|w| Uuid::parse_str(&w).ok());
    let parent_challenge_id = row
        .get::<Option<String>, _>("parent_challenge_id")
        .and_then(|w| Uuid::parse_str(&w).ok());

    Some(FriendChallenge {
        id,
        sender_id,
        sender_name: row.get("sender_name"),
        recipient_id,
        recipient_name: row.get("recipient_name"),
        kind,
        status,
        turn_user_id,
        mission,
        punishment,
        deadline_minutes: row.get::<i64, _>("deadline_minutes").max(1) as u32,
        created_at: parse_dt(row.get::<String, _>("created_at").as_str()),
        accepted_at: parse_opt_dt(row.get("accepted_at")),
        expires_at: parse_opt_dt(row.get("expires_at")),
        completed_at: parse_opt_dt(row.get("completed_at")),
        sender_elapsed_ms: row.get("sender_elapsed_ms"),
        recipient_elapsed_ms: row.get("recipient_elapsed_ms"),
        sender_failed: row.get::<i64, _>("sender_failed") != 0,
        recipient_failed: row.get::<i64, _>("recipient_failed") != 0,
        winner_id,
        reverse_available: row.get::<i64, _>("reverse_available") != 0,
        reverse_used: row.get::<i64, _>("reverse_used") != 0,
        parent_challenge_id,
        note: row.get("note"),
    })
}

pub async fn sweep_expired_challenges(state: &AppState) {
    let active_status = serde_json::to_string(&FriendChallengeStatus::Active).unwrap_or_default();
    let rows = sqlx::query("SELECT * FROM friend_challenges WHERE status = ?")
        .bind(&active_status)
        .fetch_all(&state.pool)
        .await
        .unwrap_or_default();

    let now = Utc::now();
    for r in rows {
        let Some(mut ch) = row_to_challenge(&r) else {
            continue;
        };
        let Some(exp) = ch.expires_at else {
            continue;
        };
        if exp > now {
            continue;
        }

        if ch.kind == FriendChallengeKind::LiveDuel {
            let s_done = ch.sender_elapsed_ms.is_some();
            let r_done = ch.recipient_elapsed_ms.is_some();
            if s_done && !r_done {
                ch.status = FriendChallengeStatus::Completed;
                ch.completed_at = Some(now);
                ch.recipient_failed = true;
                ch.winner_id = Some(ch.sender_id);
                issue_friend_punishment(state, ch.recipient_id, &ch.recipient_name, ch.id, &ch.punishment).await;
            } else if r_done && !s_done {
                ch.status = FriendChallengeStatus::Completed;
                ch.completed_at = Some(now);
                ch.sender_failed = true;
                ch.winner_id = Some(ch.recipient_id);
                issue_friend_punishment(state, ch.sender_id, &ch.sender_name, ch.id, &ch.punishment).await;
            } else {
                ch.status = FriendChallengeStatus::Failed;
                ch.completed_at = Some(now);
                ch.sender_failed = true;
                ch.recipient_failed = true;
                issue_friend_punishment(state, ch.sender_id, &ch.sender_name, ch.id, &ch.punishment).await;
                issue_friend_punishment(state, ch.recipient_id, &ch.recipient_name, ch.id, &ch.punishment).await;
            }
        } else {
            ch.status = FriendChallengeStatus::Failed;
            ch.completed_at = Some(now);
            ch.recipient_failed = true;
            issue_friend_punishment(state, ch.recipient_id, &ch.recipient_name, ch.id, &ch.punishment).await;
        }

        let _ = sqlx::query(
            "UPDATE friend_challenges
             SET status = ?, completed_at = ?, sender_failed = ?, recipient_failed = ?, winner_id = ?
             WHERE id = ?",
        )
        .bind(serde_json::to_string(&ch.status).unwrap_or_default())
        .bind(ch.completed_at.map(|d| d.to_rfc3339()))
        .bind(if ch.sender_failed { 1 } else { 0 })
        .bind(if ch.recipient_failed { 1 } else { 0 })
        .bind(ch.winner_id.map(|w| w.to_string()))
        .bind(ch.id.to_string())
        .execute(&state.pool)
        .await;

        let _ = state
            .hub
            .global_channel
            .send(ServerEvent::FriendChallengeUpdated { challenge: ch });
    }
}

async fn update_mutual_streaks_for_user(state: &AppState, user_id: Uuid, today_key: &str) {
    let accepted = serde_json::to_string(&FriendRequestStatus::Accepted).unwrap_or_default();
    let uid_str = user_id.to_string();
    let rows = sqlx::query(
        "SELECT id, user_a, user_b, mutual_streak, last_mutual_date FROM friendships
         WHERE status = ? AND (user_a = ? OR user_b = ?)",
    )
    .bind(&accepted)
    .bind(&uid_str)
    .bind(&uid_str)
    .fetch_all(&state.pool)
    .await
    .unwrap_or_default();

    let yesterday_key = (Utc::now() - Duration::days(1))
        .format("%Y-%m-%d")
        .to_string();

    for r in rows {
        let fid: String = r.get("id");
        let ua: String = r.get("user_a");
        let ub: String = r.get("user_b");
        let other = if ua == uid_str { ub } else { ua };
        let last_mutual: Option<String> = r.get("last_mutual_date");
        if last_mutual.as_deref() == Some(today_key) {
            continue;
        }

        let other_stats_raw: Option<String> = sqlx::query("SELECT stats_json FROM users WHERE id = ?")
            .bind(&other)
            .fetch_optional(&state.pool)
            .await
            .ok()
            .flatten()
            .map(|row| row.get("stats_json"));
        let other_stats: StoredUserStats = other_stats_raw
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        if other_stats.last_date == today_key && other_stats.today_reps > 0 {
            let cur_streak: i64 = r.get("mutual_streak");
            let next_streak = if last_mutual.as_deref() == Some(yesterday_key.as_str()) {
                cur_streak + 1
            } else {
                1
            };
            let _ = sqlx::query(
                "UPDATE friendships SET mutual_streak = ?, last_mutual_date = ? WHERE id = ?",
            )
            .bind(next_streak)
            .bind(today_key)
            .bind(&fid)
            .execute(&state.pool)
            .await;
        }
    }
}

pub async fn update_active_hours(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateActiveHoursReq>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    if req.active_start_hour > 23 || req.active_end_hour > 24 || req.active_end_hour == 0 {
        return Err(err(
            StatusCode::BAD_REQUEST,
            "Active hours must have start 0..23 and end 1..24",
        ));
    }
    let span = active_window_hours(req.active_start_hour, req.active_end_hour);
    if span < MIN_ACTIVE_HOURS {
        return Err(err(
            StatusCode::BAD_REQUEST,
            "Active Hours must be at least 4 hours per day (max 20h protected).",
        ));
    }

    sqlx::query(
        "UPDATE users SET active_start_hour = ?, active_end_hour = ?, tz_offset_minutes = ? WHERE id = ?",
    )
    .bind(req.active_start_hour as i64)
    .bind(req.active_end_hour as i64)
    .bind(req.tz_offset_minutes as i64)
    .bind(auth.user_id.to_string())
    .execute(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to update active hours"))?;

    Ok(Json(serde_json::json!({
        "active_start_hour": req.active_start_hour,
        "active_end_hour": req.active_end_hour,
        "active_hours": span,
        "tz_offset_minutes": req.tz_offset_minutes,
    })))
}

pub async fn sync_stats(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SyncStatsReq>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let row = sqlx::query("SELECT username, display_name, stats_json FROM users WHERE id = ?")
        .bind(auth.user_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "User not found"))?;

    let username: String = row.get("username");
    let display_name: String = row.get("display_name");
    let mut stored: StoredUserStats = row
        .try_get::<String, _>("stats_json")
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();

    let today_key = Utc::now().format("%Y-%m-%d").to_string();
    let effective_date = if req.date_key.trim().is_empty() {
        today_key.clone()
    } else {
        req.date_key.trim().to_string()
    };

    stored.last_date = effective_date.clone();
    stored.today_reps = req.today_reps;
    stored.total_reps = stored.total_reps.max(req.total_reps);
    stored.weekly_reps = req.weekly_reps;
    stored.weekly_points = req.weekly_points;
    stored.week_key = current_week_key(Utc::now());
    stored.alarms_completed = stored.alarms_completed.max(req.alarms_completed);
    stored.duels_won = stored.duels_won.max(req.duels_won);

    sqlx::query("UPDATE users SET stats_json = ? WHERE id = ?")
        .bind(serde_json::to_string(&stored).unwrap_or_default())
        .bind(auth.user_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to save stats"))?;

    if req.today_reps > 0 {
        update_mutual_streaks_for_user(&state, auth.user_id, &effective_date).await;
    }

    if let Some(summary) = req.event_summary.filter(|s| !s.trim().is_empty()) {
        post_activity(
            &state,
            auth.user_id,
            &username,
            &display_name,
            req.event_kind.as_deref().unwrap_or("workout"),
            summary,
            req.event_reps.unwrap_or(0),
        )
        .await;
    }

    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn get_friends_hub(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<FriendsHubResponse>, (StatusCode, Json<serde_json::Value>)> {
    sweep_expired_challenges(&state).await;

    let me_row = sqlx::query(
        "SELECT id, username, display_name, elo, streak, friend_code, active_start_hour, active_end_hour, tz_offset_minutes, stats_json
         FROM users WHERE id = ?",
    )
    .bind(auth.user_id.to_string())
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
    .ok_or_else(|| err(StatusCode::NOT_FOUND, "User not found"))?;

    let my_username: String = me_row.get("username");
    let my_display_name: String = me_row.get("display_name");
    let my_streak = me_row.get::<i64, _>("streak").max(0) as u32;
    let raw_fc: String = me_row.try_get("friend_code").unwrap_or_default();
    let my_friend_code = ensure_user_friend_code(&state.pool, auth.user_id, &raw_fc).await;
    let my_active_start = me_row.try_get::<i64, _>("active_start_hour").unwrap_or(0).clamp(0, 23) as u8;
    let my_active_end = me_row.try_get::<i64, _>("active_end_hour").unwrap_or(24).clamp(1, 24) as u8;
    let my_tz = me_row.try_get::<i64, _>("tz_offset_minutes").unwrap_or(0) as i32;
    let my_stats: StoredUserStats = me_row
        .try_get::<String, _>("stats_json")
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();

    let uid_str = auth.user_id.to_string();

    // Load challenges involving me (newest first)
    let ch_rows = sqlx::query(
        "SELECT * FROM friend_challenges WHERE sender_id = ? OR recipient_id = ? ORDER BY created_at DESC LIMIT 80",
    )
    .bind(&uid_str)
    .bind(&uid_str)
    .fetch_all(&state.pool)
    .await
    .unwrap_or_default();

    let challenges: Vec<FriendChallenge> = ch_rows.iter().filter_map(row_to_challenge).collect();

    // Load friendships involving me
    let fs_rows = sqlx::query(
        "SELECT id, user_a, user_b, requester_id, status, mutual_streak, created_at
         FROM friendships WHERE user_a = ? OR user_b = ? ORDER BY created_at DESC",
    )
    .bind(&uid_str)
    .bind(&uid_str)
    .fetch_all(&state.pool)
    .await
    .unwrap_or_default();

    let accepted_str = serde_json::to_string(&FriendRequestStatus::Accepted).unwrap_or_default();
    let pending_str = serde_json::to_string(&FriendRequestStatus::Pending).unwrap_or_default();

    let today_prefix = Utc::now().format("%Y-%m-%d").to_string();
    let week_key = current_week_key(Utc::now());

    let mut friends: Vec<FriendInfo> = Vec::new();
    let mut incoming_requests: Vec<FriendRequestItem> = Vec::new();
    let mut outgoing_requests: Vec<FriendRequestItem> = Vec::new();
    let mut friend_user_ids: HashSet<Uuid> = HashSet::new();

    for fs in fs_rows {
        let id = Uuid::parse_str(fs.get::<String, _>("id").as_str()).unwrap_or_else(|_| Uuid::nil());
        let ua = fs.get::<String, _>("user_a");
        let ub = fs.get::<String, _>("user_b");
        let requester_str: String = fs.get("requester_id");
        let status: String = fs.get("status");
        let other_str = if ua == uid_str { ub } else { ua };

        let Some(other_row) = sqlx::query(
            "SELECT id, username, display_name, elo, streak, friend_code, active_start_hour, active_end_hour, stats_json
             FROM users WHERE id = ?",
        )
        .bind(&other_str)
        .fetch_optional(&state.pool)
        .await
        .ok()
        .flatten() else {
            continue;
        };

        let other_id =
            Uuid::parse_str(other_row.get::<String, _>("id").as_str()).unwrap_or_else(|_| Uuid::nil());
        let other_username: String = other_row.get("username");
        let other_display: String = other_row.get("display_name");
        let other_raw_fc: String = other_row.try_get("friend_code").unwrap_or_default();
        let other_fc = ensure_user_friend_code(&state.pool, other_id, &other_raw_fc).await;

        if status == accepted_str {
            friend_user_ids.insert(other_id);
            let mut h2h = FriendH2HStats::default();
            let mut mandatory_sent_today = false;
            let mut offers_sent_today = 0u32;

            for ch in &challenges {
                let between = (ch.sender_id == auth.user_id && ch.recipient_id == other_id)
                    || (ch.sender_id == other_id && ch.recipient_id == auth.user_id);
                if !between {
                    continue;
                }

                if ch.sender_id == auth.user_id
                    && ch.created_at.format("%Y-%m-%d").to_string() == today_prefix
                {
                    if ch.kind == FriendChallengeKind::MandatoryDaily {
                        mandatory_sent_today = true;
                    } else if matches!(
                        ch.kind,
                        FriendChallengeKind::CustomOffer | FriendChallengeKind::LiveDuel
                    ) {
                        offers_sent_today += 1;
                    }
                }

                if ch.kind == FriendChallengeKind::LiveDuel {
                    if let Some(winner) = ch.winner_id {
                        if winner == auth.user_id {
                            h2h.duels_won += 1;
                        } else if winner == other_id {
                            h2h.duels_lost += 1;
                        }
                    } else if ch.status == FriendChallengeStatus::Declined {
                        if ch.sender_id == auth.user_id {
                            h2h.friend_dodged += 1;
                        } else {
                            h2h.you_dodged += 1;
                        }
                    }
                } else if ch.sender_id == auth.user_id {
                    match ch.status {
                        FriendChallengeStatus::Completed => h2h.sent_completed += 1,
                        FriendChallengeStatus::Failed => h2h.sent_failed += 1,
                        FriendChallengeStatus::Declined => h2h.friend_dodged += 1,
                        _ => {}
                    }
                } else {
                    match ch.status {
                        FriendChallengeStatus::Completed => h2h.received_completed += 1,
                        FriendChallengeStatus::Failed => h2h.received_failed += 1,
                        FriendChallengeStatus::Declined => h2h.you_dodged += 1,
                        _ => {}
                    }
                }
            }

            let stats: StoredUserStats = other_row
                .try_get::<String, _>("stats_json")
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();
            let today_reps = if stats.last_date == today_prefix {
                stats.today_reps
            } else {
                0
            };
            let weekly_points = if stats.week_key == week_key {
                stats.weekly_points
            } else {
                0
            };

            friends.push(FriendInfo {
                user_id: other_id,
                username: other_username,
                display_name: other_display,
                friend_code: other_fc,
                elo: other_row.get("elo"),
                streak: other_row.get::<i64, _>("streak").max(0) as u32,
                mutual_streak: fs.get::<i64, _>("mutual_streak").max(0) as u32,
                active_start_hour: other_row.try_get::<i64, _>("active_start_hour").unwrap_or(0).clamp(0, 23) as u8,
                active_end_hour: other_row.try_get::<i64, _>("active_end_hour").unwrap_or(24).clamp(1, 24) as u8,
                today_reps,
                total_reps: stats.total_reps,
                weekly_points,
                h2h,
                mandatory_sent_today,
                offers_sent_today,
            });
        } else if status == pending_str {
            let created_at = parse_dt(fs.get::<String, _>("created_at").as_str());
            if requester_str == uid_str {
                outgoing_requests.push(FriendRequestItem {
                    id,
                    from_user_id: auth.user_id,
                    from_username: my_username.clone(),
                    from_display_name: my_display_name.clone(),
                    from_friend_code: my_friend_code.clone(),
                    to_user_id: other_id,
                    to_username: other_username,
                    to_display_name: other_display,
                    created_at,
                });
            } else {
                incoming_requests.push(FriendRequestItem {
                    id,
                    from_user_id: other_id,
                    from_username: other_username,
                    from_display_name: other_display,
                    from_friend_code: other_fc,
                    to_user_id: auth.user_id,
                    to_username: my_username.clone(),
                    to_display_name: my_display_name.clone(),
                    created_at,
                });
            }
        }
    }

    // Build Activity Feed for self + friends
    let feed_rows = sqlx::query(
        "SELECT id, user_id, username, display_name, kind, summary, reps_count, created_at
         FROM activity_feed ORDER BY created_at DESC LIMIT 80",
    )
    .fetch_all(&state.pool)
    .await
    .unwrap_or_default();

    let mut feed: Vec<ActivityFeedItem> = Vec::new();
    for r in feed_rows {
        let Some(fid) = Uuid::parse_str(r.get::<String, _>("id").as_str()).ok() else {
            continue;
        };
        let Some(fuid) = Uuid::parse_str(r.get::<String, _>("user_id").as_str()).ok() else {
            continue;
        };
        if fuid != auth.user_id && !friend_user_ids.contains(&fuid) {
            continue;
        }
        let react_rows = sqlx::query(
            "SELECT user_id, reaction FROM activity_reactions WHERE activity_id = ?",
        )
        .bind(fid.to_string())
        .fetch_all(&state.pool)
        .await
        .unwrap_or_default();

        let mut hype_count = 0u32;
        let mut roast_count = 0u32;
        let mut my_reaction = None;
        for rr in react_rows {
            let r_uid: String = rr.get("user_id");
            let reaction: String = rr.get("reaction");
            if reaction == "hype" {
                hype_count += 1;
            } else if reaction == "roast" {
                roast_count += 1;
            }
            if r_uid == uid_str {
                my_reaction = Some(reaction);
            }
        }

        feed.push(ActivityFeedItem {
            id: fid,
            user_id: fuid,
            username: r.get("username"),
            display_name: r.get("display_name"),
            kind: r.get("kind"),
            summary: r.get("summary"),
            reps_count: r.get::<i64, _>("reps_count").max(0) as u32,
            hype_count,
            roast_count,
            my_reaction,
            created_at: parse_dt(r.get::<String, _>("created_at").as_str()),
        });
        if feed.len() >= 40 {
            break;
        }
    }

    // Build Weekly Leaderboard (self + friends)
    let mut lb_entries: Vec<WeeklyLeaderboardEntry> = vec![WeeklyLeaderboardEntry {
        user_id: auth.user_id,
        username: my_username,
        display_name: my_display_name,
        is_me: true,
        weekly_points: if my_stats.week_key == week_key {
            my_stats.weekly_points
        } else {
            0
        },
        weekly_reps: if my_stats.week_key == week_key {
            my_stats.weekly_reps
        } else {
            0
        },
        streak: my_streak,
        duels_won: my_stats.duels_won,
        rank: 1,
    }];

    for f in &friends {
        // Compute friend weekly reps & duels won via users table
        let f_stats: StoredUserStats = sqlx::query("SELECT stats_json FROM users WHERE id = ?")
            .bind(f.user_id.to_string())
            .fetch_optional(&state.pool)
            .await
            .ok()
            .flatten()
            .and_then(|r| r.try_get::<String, _>("stats_json").ok())
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        lb_entries.push(WeeklyLeaderboardEntry {
            user_id: f.user_id,
            username: f.username.clone(),
            display_name: f.display_name.clone(),
            is_me: false,
            weekly_points: f.weekly_points,
            weekly_reps: if f_stats.week_key == week_key {
                f_stats.weekly_reps
            } else {
                0
            },
            streak: f.streak,
            duels_won: f_stats.duels_won.max(f.h2h.duels_won),
            rank: 1,
        });
    }

    lb_entries.sort_by(|a, b| {
        b.weekly_points
            .cmp(&a.weekly_points)
            .then_with(|| b.weekly_reps.cmp(&a.weekly_reps))
            .then_with(|| b.streak.cmp(&a.streak))
    });
    for (idx, entry) in lb_entries.iter_mut().enumerate() {
        entry.rank = (idx + 1) as u32;
    }

    Ok(Json(FriendsHubResponse {
        my_friend_code,
        active_start_hour: my_active_start,
        active_end_hour: my_active_end,
        tz_offset_minutes: my_tz,
        friends,
        incoming_requests,
        outgoing_requests,
        challenges,
        feed,
        weekly_leaderboard: lb_entries,
    }))
}

pub async fn send_friend_request(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SendFriendRequestReq>,
) -> Result<Json<FriendRequestItem>, (StatusCode, Json<serde_json::Value>)> {
    let query_val = req.identifier.trim().trim_start_matches('@');
    if query_val.is_empty() {
        return Err(err(
            StatusCode::BAD_REQUEST,
            "Enter a friend code or username",
        ));
    }

    let upper_code = query_val.to_uppercase();
    let lower_user = query_val.to_lowercase();

    let target_row = sqlx::query(
        "SELECT id, username, display_name, friend_code FROM users
         WHERE UPPER(friend_code) = ? OR LOWER(username) = ? LIMIT 1",
    )
    .bind(&upper_code)
    .bind(&lower_user)
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
    .ok_or_else(|| err(StatusCode::NOT_FOUND, "No user found with that code or username"))?;

    let target_id =
        Uuid::parse_str(target_row.get::<String, _>("id").as_str()).unwrap_or_else(|_| Uuid::nil());
    if target_id == auth.user_id {
        return Err(err(StatusCode::BAD_REQUEST, "You cannot add yourself"));
    }

    let (ua, ub) = canonical_pair(auth.user_id, target_id);
    if let Some(existing) = sqlx::query("SELECT id, status FROM friendships WHERE user_a = ? AND user_b = ?")
        .bind(&ua)
        .bind(&ub)
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
    {
        let status: String = existing.get("status");
        let accepted = serde_json::to_string(&FriendRequestStatus::Accepted).unwrap_or_default();
        let pending = serde_json::to_string(&FriendRequestStatus::Pending).unwrap_or_default();
        if status == accepted {
            return Err(err(StatusCode::CONFLICT, "Already friends"));
        }
        if status == pending {
            return Err(err(StatusCode::CONFLICT, "Friend request already pending"));
        }
        // Re-open previously declined friendship
        let now = Utc::now().to_rfc3339();
        let req_id_str: String = existing.get("id");
        sqlx::query(
            "UPDATE friendships SET requester_id = ?, status = ?, created_at = ? WHERE id = ?",
        )
        .bind(auth.user_id.to_string())
        .bind(&pending)
        .bind(&now)
        .bind(&req_id_str)
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to update request"))?;
    } else {
        let req_id = Uuid::new_v4();
        let pending = serde_json::to_string(&FriendRequestStatus::Pending).unwrap_or_default();
        let now = Utc::now().to_rfc3339();
        sqlx::query(
            "INSERT INTO friendships (id, user_a, user_b, requester_id, status, mutual_streak, last_mutual_date, created_at)
             VALUES (?, ?, ?, ?, ?, 0, NULL, ?)",
        )
        .bind(req_id.to_string())
        .bind(&ua)
        .bind(&ub)
        .bind(auth.user_id.to_string())
        .bind(&pending)
        .bind(&now)
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to create request"))?;
    }

    let me_row = sqlx::query("SELECT username, display_name, friend_code FROM users WHERE id = ?")
        .bind(auth.user_id.to_string())
        .fetch_one(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;

    let fid = sqlx::query("SELECT id, created_at FROM friendships WHERE user_a = ? AND user_b = ?")
        .bind(&ua)
        .bind(&ub)
        .fetch_one(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;

    let raw_fc: String = me_row.try_get("friend_code").unwrap_or_default();
    let my_fc = ensure_user_friend_code(&state.pool, auth.user_id, &raw_fc).await;

    let item = FriendRequestItem {
        id: Uuid::parse_str(fid.get::<String, _>("id").as_str()).unwrap_or_else(|_| Uuid::new_v4()),
        from_user_id: auth.user_id,
        from_username: me_row.get("username"),
        from_display_name: me_row.get("display_name"),
        from_friend_code: my_fc,
        to_user_id: target_id,
        to_username: target_row.get("username"),
        to_display_name: target_row.get("display_name"),
        created_at: parse_dt(fid.get::<String, _>("created_at").as_str()),
    };

    let _ = state.hub.global_channel.send(ServerEvent::FriendRequestReceived {
        to_user_id: target_id,
        request: item.clone(),
    });

    Ok(Json(item))
}

pub async fn respond_friend_request(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(request_id): Path<Uuid>,
    Json(req): Json<RespondFriendRequestReq>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let row = sqlx::query("SELECT user_a, user_b, requester_id, status FROM friendships WHERE id = ?")
        .bind(request_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Friend request not found"))?;

    let ua: String = row.get("user_a");
    let ub: String = row.get("user_b");
    let requester: String = row.get("requester_id");
    let uid = auth.user_id.to_string();
    if ua != uid && ub != uid {
        return Err(err(StatusCode::FORBIDDEN, "Not your friend request"));
    }
    if requester == uid {
        return Err(err(
            StatusCode::BAD_REQUEST,
            "Wait for your friend to accept this request",
        ));
    }

    let next_status = match req.action.as_str() {
        "accept" => FriendRequestStatus::Accepted,
        "decline" => FriendRequestStatus::Declined,
        _ => return Err(err(StatusCode::BAD_REQUEST, "Action must be accept or decline")),
    };

    sqlx::query("UPDATE friendships SET status = ? WHERE id = ?")
        .bind(serde_json::to_string(&next_status).unwrap_or_default())
        .bind(request_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to update friendship"))?;

    Ok(Json(serde_json::json!({ "ok": true, "status": req.action })))
}

pub async fn remove_friend(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(friend_user_id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    let (ua, ub) = canonical_pair(auth.user_id, friend_user_id);
    sqlx::query("DELETE FROM friendships WHERE user_a = ? AND user_b = ?")
        .bind(&ua)
        .bind(&ub)
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to remove friend"))?;

    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn create_friend_challenge(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateFriendChallengeReq>,
) -> Result<Json<FriendChallenge>, (StatusCode, Json<serde_json::Value>)> {
    if req.recipient_id == auth.user_id {
        return Err(err(StatusCode::BAD_REQUEST, "Cannot challenge yourself"));
    }

    // Verify friendship exists and is accepted
    let (ua, ub) = canonical_pair(auth.user_id, req.recipient_id);
    let accepted = serde_json::to_string(&FriendRequestStatus::Accepted).unwrap_or_default();
    let is_friend = sqlx::query(
        "SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ? AND status = ?",
    )
    .bind(&ua)
    .bind(&ub)
    .bind(&accepted)
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
    .is_some();

    if !is_friend {
        return Err(err(StatusCode::FORBIDDEN, "You must be friends first"));
    }

    let sender_row = sqlx::query("SELECT display_name FROM users WHERE id = ?")
        .bind(auth.user_id.to_string())
        .fetch_one(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;
    let sender_name: String = sender_row.get("display_name");

    let recip_row = sqlx::query(
        "SELECT display_name, active_start_hour, active_end_hour, tz_offset_minutes FROM users WHERE id = ?",
    )
    .bind(req.recipient_id.to_string())
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
    .ok_or_else(|| err(StatusCode::NOT_FOUND, "Recipient not found"))?;

    let recip_name: String = recip_row.get("display_name");
    let recip_start = recip_row.try_get::<i64, _>("active_start_hour").unwrap_or(0).clamp(0, 23) as u8;
    let recip_end = recip_row.try_get::<i64, _>("active_end_hour").unwrap_or(24).clamp(1, 24) as u8;
    let recip_tz = recip_row.try_get::<i64, _>("tz_offset_minutes").unwrap_or(0) as i32;

    let now = Utc::now();
    let today_prefix = now.format("%Y-%m-%d").to_string();

    if req.kind == FriendChallengeKind::MandatoryDaily {
        if !req.punishment.is_allowed_for_mandatory_friend() {
            return Err(err(
                StatusCode::BAD_REQUEST,
                "Mandatory daily challenges are capped at 30 min max (lockdown or app block).",
            ));
        }
        if !is_within_active_hours(recip_start, recip_end, recip_tz, now) {
            return Err(err(
                StatusCode::BAD_REQUEST,
                &format!(
                    "Friend is outside Active Hours ({:02}:00-{:02}:00). Send an offer or try later.",
                    recip_start, recip_end
                ),
            ));
        }
        let kind_str = serde_json::to_string(&FriendChallengeKind::MandatoryDaily).unwrap_or_default();
        let count_row = sqlx::query(
            "SELECT COUNT(*) as cnt FROM friend_challenges
             WHERE sender_id = ? AND recipient_id = ? AND kind = ? AND created_at LIKE ?",
        )
        .bind(auth.user_id.to_string())
        .bind(req.recipient_id.to_string())
        .bind(&kind_str)
        .bind(format!("{today_prefix}%"))
        .fetch_one(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;

        if count_row.get::<i64, _>("cnt") >= 1 {
            return Err(err(
                StatusCode::BAD_REQUEST,
                "Daily Mandatory limit reached (1 per friend per day). Send a Custom Offer instead!",
            ));
        }
    } else if matches!(
        req.kind,
        FriendChallengeKind::CustomOffer | FriendChallengeKind::LiveDuel
    ) {
        let offer_str = serde_json::to_string(&FriendChallengeKind::CustomOffer).unwrap_or_default();
        let duel_str = serde_json::to_string(&FriendChallengeKind::LiveDuel).unwrap_or_default();
        let count_row = sqlx::query(
            "SELECT COUNT(*) as cnt FROM friend_challenges
             WHERE sender_id = ? AND recipient_id = ? AND (kind = ? OR kind = ?) AND created_at LIKE ?",
        )
        .bind(auth.user_id.to_string())
        .bind(req.recipient_id.to_string())
        .bind(&offer_str)
        .bind(&duel_str)
        .bind(format!("{today_prefix}%"))
        .fetch_one(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;

        if count_row.get::<i64, _>("cnt") >= 5 {
            return Err(err(
                StatusCode::BAD_REQUEST,
                "Daily offer limit reached (5 per friend per day).",
            ));
        }
    } else if req.kind == FriendChallengeKind::UnoReverse {
        if !req.punishment.is_allowed_for_mandatory_friend() {
            return Err(err(
                StatusCode::BAD_REQUEST,
                "Uno Reverse challenges are capped at 30 min max punishment.",
            ));
        }
        let parent_id = req.parent_challenge_id.ok_or_else(|| {
            err(StatusCode::BAD_REQUEST, "parent_challenge_id required for Uno Reverse")
        })?;
        let parent_row = sqlx::query("SELECT * FROM friend_challenges WHERE id = ?")
            .bind(parent_id.to_string())
            .fetch_optional(&state.pool)
            .await
            .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
            .ok_or_else(|| err(StatusCode::NOT_FOUND, "Parent challenge not found"))?;
        let parent = row_to_challenge(&parent_row)
            .ok_or_else(|| err(StatusCode::INTERNAL_SERVER_ERROR, "Invalid parent challenge"))?;

        if parent.recipient_id != auth.user_id
            || parent.sender_id != req.recipient_id
            || parent.status != FriendChallengeStatus::Completed
            || !parent.reverse_available
            || parent.reverse_used
        {
            return Err(err(
                StatusCode::BAD_REQUEST,
                "Uno Reverse is unavailable or already used for this challenge.",
            ));
        }

        sqlx::query("UPDATE friend_challenges SET reverse_used = 1 WHERE id = ?")
            .bind(parent_id.to_string())
            .execute(&state.pool)
            .await
            .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;
    }

    let deadline_mins = req.deadline_minutes.clamp(5, 360);
    let immediate_active = matches!(
        req.kind,
        FriendChallengeKind::MandatoryDaily | FriendChallengeKind::UnoReverse
    );
    let status = if immediate_active {
        FriendChallengeStatus::Active
    } else {
        FriendChallengeStatus::PendingOffer
    };
    let accepted_at = if immediate_active { Some(now) } else { None };
    let expires_at = if immediate_active {
        Some(now + Duration::minutes(deadline_mins as i64))
    } else {
        None
    };

    let ch = FriendChallenge {
        id: Uuid::new_v4(),
        sender_id: auth.user_id,
        sender_name: sender_name.clone(),
        recipient_id: req.recipient_id,
        recipient_name: recip_name.clone(),
        kind: req.kind,
        status,
        turn_user_id: req.recipient_id,
        mission: req.mission,
        punishment: req.punishment,
        deadline_minutes: deadline_mins,
        created_at: now,
        accepted_at,
        expires_at,
        completed_at: None,
        sender_elapsed_ms: None,
        recipient_elapsed_ms: None,
        sender_failed: false,
        recipient_failed: false,
        winner_id: None,
        reverse_available: false,
        reverse_used: false,
        parent_challenge_id: req.parent_challenge_id,
        note: req.note,
    };

    sqlx::query(
        "INSERT INTO friend_challenges (
            id, sender_id, sender_name, recipient_id, recipient_name, kind, status, turn_user_id,
            mission_json, punishment_json, deadline_minutes, created_at, accepted_at, expires_at,
            completed_at, sender_elapsed_ms, recipient_elapsed_ms, sender_failed, recipient_failed,
            winner_id, reverse_available, reverse_used, parent_challenge_id, note
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0, 0, NULL, 0, 0, ?, ?)",
    )
    .bind(ch.id.to_string())
    .bind(ch.sender_id.to_string())
    .bind(&ch.sender_name)
    .bind(ch.recipient_id.to_string())
    .bind(&ch.recipient_name)
    .bind(serde_json::to_string(&ch.kind).unwrap_or_default())
    .bind(serde_json::to_string(&ch.status).unwrap_or_default())
    .bind(ch.turn_user_id.to_string())
    .bind(serde_json::to_string(&ch.mission).unwrap_or_default())
    .bind(serde_json::to_string(&ch.punishment).unwrap_or_default())
    .bind(ch.deadline_minutes as i64)
    .bind(ch.created_at.to_rfc3339())
    .bind(ch.accepted_at.map(|d| d.to_rfc3339()))
    .bind(ch.expires_at.map(|d| d.to_rfc3339()))
    .bind(ch.parent_challenge_id.map(|p| p.to_string()))
    .bind(&ch.note)
    .execute(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to save challenge"))?;

    let _ = state
        .hub
        .global_channel
        .send(ServerEvent::FriendChallengeUpdated {
            challenge: ch.clone(),
        });

    Ok(Json(ch))
}

pub async fn respond_friend_challenge(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(challenge_id): Path<Uuid>,
    Json(req): Json<RespondFriendChallengeReq>,
) -> Result<Json<FriendChallenge>, (StatusCode, Json<serde_json::Value>)> {
    let row = sqlx::query("SELECT * FROM friend_challenges WHERE id = ?")
        .bind(challenge_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Challenge not found"))?;

    let mut ch =
        row_to_challenge(&row).ok_or_else(|| err(StatusCode::INTERNAL_SERVER_ERROR, "Corrupt record"))?;

    if !matches!(
        ch.status,
        FriendChallengeStatus::PendingOffer | FriendChallengeStatus::CounterOffered
    ) {
        return Err(err(StatusCode::BAD_REQUEST, "Challenge offer is no longer pending"));
    }
    if ch.turn_user_id != auth.user_id {
        return Err(err(
            StatusCode::FORBIDDEN,
            "Waiting for the other friend to respond",
        ));
    }

    let now = Utc::now();
    match req.action.as_str() {
        "accept" => {
            ch.status = FriendChallengeStatus::Active;
            ch.accepted_at = Some(now);
            ch.expires_at = Some(now + Duration::minutes(ch.deadline_minutes as i64));
        }
        "decline" => {
            ch.status = FriendChallengeStatus::Declined;
            ch.completed_at = Some(now);
        }
        "counter" => {
            if let Some(m) = req.mission {
                ch.mission = m;
            }
            if let Some(p) = req.punishment {
                ch.punishment = p;
            }
            if let Some(dl) = req.deadline_minutes {
                ch.deadline_minutes = dl.clamp(5, 360);
            }
            if req.note.is_some() {
                ch.note = req.note;
            }
            ch.status = FriendChallengeStatus::CounterOffered;
            ch.turn_user_id = if auth.user_id == ch.sender_id {
                ch.recipient_id
            } else {
                ch.sender_id
            };
        }
        _ => {
            return Err(err(
                StatusCode::BAD_REQUEST,
                "Action must be accept, decline, or counter",
            ));
        }
    }

    sqlx::query(
        "UPDATE friend_challenges
         SET status = ?, turn_user_id = ?, mission_json = ?, punishment_json = ?,
             deadline_minutes = ?, accepted_at = ?, expires_at = ?, completed_at = ?, note = ?
         WHERE id = ?",
    )
    .bind(serde_json::to_string(&ch.status).unwrap_or_default())
    .bind(ch.turn_user_id.to_string())
    .bind(serde_json::to_string(&ch.mission).unwrap_or_default())
    .bind(serde_json::to_string(&ch.punishment).unwrap_or_default())
    .bind(ch.deadline_minutes as i64)
    .bind(ch.accepted_at.map(|d| d.to_rfc3339()))
    .bind(ch.expires_at.map(|d| d.to_rfc3339()))
    .bind(ch.completed_at.map(|d| d.to_rfc3339()))
    .bind(&ch.note)
    .bind(ch.id.to_string())
    .execute(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to update offer"))?;

    let _ = state
        .hub
        .global_channel
        .send(ServerEvent::FriendChallengeUpdated {
            challenge: ch.clone(),
        });

    Ok(Json(ch))
}

pub async fn complete_friend_challenge(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(challenge_id): Path<Uuid>,
    Json(req): Json<CompleteFriendChallengeReq>,
) -> Result<Json<FriendChallenge>, (StatusCode, Json<serde_json::Value>)> {
    let row = sqlx::query("SELECT * FROM friend_challenges WHERE id = ?")
        .bind(challenge_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Challenge not found"))?;

    let mut ch =
        row_to_challenge(&row).ok_or_else(|| err(StatusCode::INTERNAL_SERVER_ERROR, "Corrupt record"))?;

    if ch.status != FriendChallengeStatus::Active {
        return Err(err(StatusCode::BAD_REQUEST, "Challenge is not active"));
    }

    let now = Utc::now();
    let elapsed = req.elapsed_ms.max(100);

    if ch.kind == FriendChallengeKind::LiveDuel {
        if auth.user_id == ch.sender_id {
            ch.sender_elapsed_ms = Some(elapsed);
        } else if auth.user_id == ch.recipient_id {
            ch.recipient_elapsed_ms = Some(elapsed);
        } else {
            return Err(err(StatusCode::FORBIDDEN, "Not a duel participant"));
        }

        if let (Some(s_ms), Some(r_ms)) = (ch.sender_elapsed_ms, ch.recipient_elapsed_ms) {
            let (winner_id, winner_name, loser_id, loser_name) = if s_ms <= r_ms {
                (
                    ch.sender_id,
                    ch.sender_name.clone(),
                    ch.recipient_id,
                    ch.recipient_name.clone(),
                )
            } else {
                (
                    ch.recipient_id,
                    ch.recipient_name.clone(),
                    ch.sender_id,
                    ch.sender_name.clone(),
                )
            };
            ch.status = FriendChallengeStatus::Completed;
            ch.completed_at = Some(now);
            ch.winner_id = Some(winner_id);

            let _ = sqlx::query(
                "UPDATE users SET wins = wins + 1, elo = elo + 25, completed_challenges = completed_challenges + 1 WHERE id = ?",
            )
            .bind(winner_id.to_string())
            .execute(&state.pool)
            .await;

            issue_friend_punishment(&state, loser_id, &loser_name, ch.id, &ch.punishment).await;
            post_activity(
                &state,
                winner_id,
                &winner_name,
                &winner_name,
                "duel_win",
                format!(
                    "Won 1v1 Duel vs {} ({:.1}s vs {:.1}s)!",
                    loser_name,
                    (s_ms.min(r_ms) as f64) / 1000.0,
                    (s_ms.max(r_ms) as f64) / 1000.0
                ),
                0,
            )
            .await;
        } else if (auth.user_id == ch.sender_id && ch.recipient_failed)
            || (auth.user_id == ch.recipient_id && ch.sender_failed)
        {
            ch.status = FriendChallengeStatus::Completed;
            ch.completed_at = Some(now);
            ch.winner_id = Some(auth.user_id);
        }
    } else {
        if auth.user_id != ch.recipient_id {
            return Err(err(StatusCode::FORBIDDEN, "Only the challenged friend completes this"));
        }
        ch.recipient_elapsed_ms = Some(elapsed);
        ch.status = FriendChallengeStatus::Completed;
        ch.completed_at = Some(now);
        ch.winner_id = Some(auth.user_id);
        if ch.kind == FriendChallengeKind::MandatoryDaily
            && (now - ch.created_at) <= Duration::minutes(15)
        {
            ch.reverse_available = true;
        }

        let _ = sqlx::query(
            "UPDATE users SET elo = elo + 15, completed_challenges = completed_challenges + 1 WHERE id = ?",
        )
        .bind(auth.user_id.to_string())
        .execute(&state.pool)
        .await;

        post_activity(
            &state,
            ch.recipient_id,
            &ch.recipient_name,
            &ch.recipient_name,
            "friend_challenge_win",
            format!(
                "Crushed {}'s dare in {:.1}s!",
                ch.sender_name,
                (elapsed as f64) / 1000.0
            ),
            0,
        )
        .await;
    }

    sqlx::query(
        "UPDATE friend_challenges
         SET status = ?, completed_at = ?, sender_elapsed_ms = ?, recipient_elapsed_ms = ?,
             winner_id = ?, reverse_available = ?
         WHERE id = ?",
    )
    .bind(serde_json::to_string(&ch.status).unwrap_or_default())
    .bind(ch.completed_at.map(|d| d.to_rfc3339()))
    .bind(ch.sender_elapsed_ms)
    .bind(ch.recipient_elapsed_ms)
    .bind(ch.winner_id.map(|w| w.to_string()))
    .bind(if ch.reverse_available { 1 } else { 0 })
    .bind(ch.id.to_string())
    .execute(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to update challenge"))?;

    let _ = state
        .hub
        .global_channel
        .send(ServerEvent::FriendChallengeUpdated {
            challenge: ch.clone(),
        });

    Ok(Json(ch))
}

pub async fn fail_friend_challenge(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(challenge_id): Path<Uuid>,
) -> Result<Json<FriendChallenge>, (StatusCode, Json<serde_json::Value>)> {
    let row = sqlx::query("SELECT * FROM friend_challenges WHERE id = ?")
        .bind(challenge_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Challenge not found"))?;

    let mut ch =
        row_to_challenge(&row).ok_or_else(|| err(StatusCode::INTERNAL_SERVER_ERROR, "Corrupt record"))?;

    if ch.status != FriendChallengeStatus::Active {
        return Err(err(StatusCode::BAD_REQUEST, "Challenge is not active"));
    }

    let now = Utc::now();
    if ch.kind == FriendChallengeKind::LiveDuel {
        if auth.user_id == ch.sender_id {
            ch.sender_failed = true;
            issue_friend_punishment(&state, ch.sender_id, &ch.sender_name, ch.id, &ch.punishment).await;
            if ch.recipient_elapsed_ms.is_some() {
                ch.winner_id = Some(ch.recipient_id);
                ch.status = FriendChallengeStatus::Completed;
                ch.completed_at = Some(now);
            } else if ch.recipient_failed {
                ch.status = FriendChallengeStatus::Failed;
                ch.completed_at = Some(now);
            }
        } else if auth.user_id == ch.recipient_id {
            ch.recipient_failed = true;
            issue_friend_punishment(&state, ch.recipient_id, &ch.recipient_name, ch.id, &ch.punishment).await;
            if ch.sender_elapsed_ms.is_some() {
                ch.winner_id = Some(ch.sender_id);
                ch.status = FriendChallengeStatus::Completed;
                ch.completed_at = Some(now);
            } else if ch.sender_failed {
                ch.status = FriendChallengeStatus::Failed;
                ch.completed_at = Some(now);
            }
        } else {
            return Err(err(StatusCode::FORBIDDEN, "Not a duel participant"));
        }
    } else {
        if auth.user_id != ch.recipient_id {
            return Err(err(StatusCode::FORBIDDEN, "Only the challenged friend can forfeit"));
        }
        ch.status = FriendChallengeStatus::Failed;
        ch.completed_at = Some(now);
        ch.recipient_failed = true;
        issue_friend_punishment(&state, ch.recipient_id, &ch.recipient_name, ch.id, &ch.punishment).await;
        post_activity(
            &state,
            ch.recipient_id,
            &ch.recipient_name,
            &ch.recipient_name,
            "friend_challenge_fail",
            format!("Dodged {}'s dare and got locked!", ch.sender_name),
            0,
        )
        .await;
    }

    sqlx::query(
        "UPDATE friend_challenges
         SET status = ?, completed_at = ?, sender_failed = ?, recipient_failed = ?, winner_id = ?
         WHERE id = ?",
    )
    .bind(serde_json::to_string(&ch.status).unwrap_or_default())
    .bind(ch.completed_at.map(|d| d.to_rfc3339()))
    .bind(if ch.sender_failed { 1 } else { 0 })
    .bind(if ch.recipient_failed { 1 } else { 0 })
    .bind(ch.winner_id.map(|w| w.to_string()))
    .bind(ch.id.to_string())
    .execute(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to update challenge"))?;

    let _ = state
        .hub
        .global_channel
        .send(ServerEvent::FriendChallengeUpdated {
            challenge: ch.clone(),
        });

    Ok(Json(ch))
}

pub async fn react_feed_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(activity_id): Path<Uuid>,
    Json(req): Json<ReactFeedReq>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<serde_json::Value>)> {
    if req.reaction != "hype" && req.reaction != "roast" {
        return Err(err(
            StatusCode::BAD_REQUEST,
            "Reaction must be hype or roast",
        ));
    }

    let existing: Option<String> = sqlx::query(
        "SELECT reaction FROM activity_reactions WHERE activity_id = ? AND user_id = ?",
    )
    .bind(activity_id.to_string())
    .bind(auth.user_id.to_string())
    .fetch_optional(&state.pool)
    .await
    .ok()
    .flatten()
    .map(|r| r.get("reaction"));

    if existing.as_deref() == Some(req.reaction.as_str()) {
        sqlx::query("DELETE FROM activity_reactions WHERE activity_id = ? AND user_id = ?")
            .bind(activity_id.to_string())
            .bind(auth.user_id.to_string())
            .execute(&state.pool)
            .await
            .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;
    } else {
        sqlx::query(
            "INSERT INTO activity_reactions (activity_id, user_id, reaction, created_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(activity_id, user_id) DO UPDATE SET reaction = excluded.reaction, created_at = excluded.created_at",
        )
        .bind(activity_id.to_string())
        .bind(auth.user_id.to_string())
        .bind(&req.reaction)
        .bind(Utc::now().to_rfc3339())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;
    }

    let rows = sqlx::query("SELECT reaction FROM activity_reactions WHERE activity_id = ?")
        .bind(activity_id.to_string())
        .fetch_all(&state.pool)
        .await
        .unwrap_or_default();

    let mut hype = 0u32;
    let mut roast = 0u32;
    for r in rows {
        match r.get::<String, _>("reaction").as_str() {
            "hype" => hype += 1,
            "roast" => roast += 1,
            _ => {}
        }
    }

    Ok(Json(serde_json::json!({
        "hype_count": hype,
        "roast_count": roast,
    })))
}
