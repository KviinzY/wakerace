use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Duration, Utc};
use rand::Rng;
use serde::{Deserialize, Serialize};
use sqlx::Row;
use uuid::Uuid;
use wakerace_shared::{
    evaluate_race_losers, ActivePunishment, BlockDurationMode, MissionConfig, ParticipantStatus,
    PhotoPreset, PhotoProofStatus, PhotoProofSubmission, PunishmentConfig, PunishmentStatus,
    RaceParticipantState, RaceSummary, RoomChatMessage, ServerEvent, SharedAlarm, VerificationMode,
};

use crate::{
    auth::AuthUser,
    rooms::{ensure_member, fetch_room_alarms, row_to_punishment},
    state::{AppState, LiveRaceRecord},
    vision::verify_photo_with_gemini,
};

fn err(status: StatusCode, msg: &str) -> (StatusCode, Json<serde_json::Value>) {
    (status, Json(serde_json::json!({ "error": msg })))
}

#[derive(Debug, Deserialize)]
pub struct SimulateRaceReq {
    pub alarm_id: Uuid,
    pub bot_count: Option<usize>,
    pub bot_speed_secs: Option<u64>,
}

#[derive(Debug, Deserialize)]
pub struct ProgressReq {
    pub current_step: usize,
    pub step_progress_pct: u8,
}

#[derive(Debug, Deserialize)]
pub struct SubmitPhotoReq {
    pub step_index: usize,
    pub image_base64: String,
    pub mime_type: Option<String>,
    #[serde(default)]
    pub client_ai_label: Option<String>,
    #[serde(default)]
    pub client_ai_confidence: Option<f32>,
}

fn client_ai_matches_preset(preset: Option<PhotoPreset>, label: &str, confidence: f32) -> bool {
    if confidence < 0.28 {
        return false;
    }
    let norm = label.trim().to_ascii_lowercase();
    match preset {
        Some(PhotoPreset::MadeBed) => norm == "bed",
        Some(PhotoPreset::GlassOfWater) => matches!(norm.as_str(), "cup" | "bottle" | "wine glass"),
        Some(PhotoPreset::BrushTeeth) => norm == "toothbrush",
        Some(PhotoPreset::BathroomSink) => norm == "sink",
        _ => false,
    }
}

#[derive(Debug, Deserialize)]
pub struct VotePhotoReq {
    pub approved: bool,
}

#[derive(Debug, Serialize)]
pub struct PhotoSubmitResp {
    pub proof: PhotoProofSubmission,
    pub auto_resolved: bool,
}

pub async fn start_race(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((room_id, alarm_id)): Path<(Uuid, Uuid)>,
) -> Result<Json<RaceSummary>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    let alarm = find_alarm(&state, room_id, alarm_id).await?;

    let member_rows = sqlx::query(
        "SELECT u.id, u.display_name FROM room_members rm
         INNER JOIN users u ON u.id = rm.user_id
         WHERE rm.room_id = ?",
    )
    .bind(room_id.to_string())
    .fetch_all(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to load room members"))?;

    let total_steps = alarm.missions.len().max(1);
    let participants: Vec<RaceParticipantState> = member_rows
        .into_iter()
        .map(|r| RaceParticipantState {
            user_id: Uuid::parse_str(r.get::<String, _>("id").as_str()).unwrap_or_default(),
            username: r.get("display_name"),
            is_bot: false,
            status: ParticipantStatus::Ringing,
            current_step: 0,
            total_steps,
            step_progress_pct: 0,
            dismissed_at: None,
            finished_at: None,
            finish_elapsed_ms: None,
            rank: None,
            is_loser: false,
        })
        .collect();

    create_and_launch_race(&state, alarm, participants, false).await.map(Json)
}

pub async fn simulate_race(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<Uuid>,
    Json(req): Json<SimulateRaceReq>,
) -> Result<Json<RaceSummary>, (StatusCode, Json<serde_json::Value>)> {
    ensure_member(&state, room_id, auth.user_id).await?;
    let alarm = find_alarm(&state, room_id, req.alarm_id).await?;

    let user_row = sqlx::query("SELECT display_name FROM users WHERE id = ?")
        .bind(auth.user_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?;
    let user_name = user_row
        .map(|r| r.get::<String, _>("display_name"))
        .unwrap_or(auth.username.clone());

    let total_steps = alarm.missions.len().max(1);
    let bot_count = req.bot_count.unwrap_or(5).clamp(1, 19);
    let bot_names = [
        "Luka ⚡",
        "Mina 🔥",
        "Stefan 🧊",
        "Elena 🚀",
        "Vuk 🐺",
        "Tara 🦊",
        "Marko 🎯",
        "Jovana ✨",
        "Nikola 🏎️",
        "Sara 💎",
        "Filip ⚔️",
        "Teodora 🌪️",
        "Petar 🛡️",
        "Anja 🌟",
        "Ognjen 🔋",
        "Milica ⚙️",
        "Lazar 🏁",
        "Katarina 🦅",
        "Uroš 🕶️",
    ];

    let mut participants = vec![RaceParticipantState {
        user_id: auth.user_id,
        username: user_name,
        is_bot: false,
        status: ParticipantStatus::Ringing,
        current_step: 0,
        total_steps,
        step_progress_pct: 0,
        dismissed_at: None,
        finished_at: None,
        finish_elapsed_ms: None,
        rank: None,
        is_loser: false,
    }];

    for i in 0..bot_count {
        participants.push(RaceParticipantState {
            user_id: Uuid::new_v4(),
            username: bot_names[i % bot_names.len()].to_string(),
            is_bot: true,
            status: ParticipantStatus::Ringing,
            current_step: 0,
            total_steps,
            step_progress_pct: 0,
            dismissed_at: None,
            finished_at: None,
            finish_elapsed_ms: None,
            rank: None,
            is_loser: false,
        });
    }

    let bot_ids: Vec<Uuid> = participants
        .iter()
        .filter(|p| p.is_bot)
        .map(|p| p.user_id)
        .collect();

    let summary = create_and_launch_race(&state, alarm, participants, true).await?;
    let race_id = summary.id;
    let base_speed = req.bot_speed_secs.unwrap_or(14).clamp(3, 120);

    // Spawn realistic AI bot racers
    let state_clone = state.clone();
    tokio::spawn(async move {
        for (idx, bot_id) in bot_ids.into_iter().enumerate() {
            let st = state_clone.clone();
            let jitter_ms = rand::thread_rng().gen_range(0..2200);
            let total_bot_ms = (base_speed * 1000) + (idx as u64 * 2500) + jitter_ms;
            tokio::spawn(async move {
                // Bot dismisses alarm quickly
                tokio::time::sleep(std::time::Duration::from_millis(800 + (idx as u64 * 350))).await;
                let _ = update_participant_dismiss(&st, race_id, bot_id).await;

                let step_ticks = 4u64;
                for tick in 1..=step_ticks {
                    tokio::time::sleep(std::time::Duration::from_millis(total_bot_ms / step_ticks)).await;
                    let should_finish = tick == step_ticks;
                    if should_finish {
                        let _ = finish_participant_internal(&st, race_id, bot_id).await;
                    } else {
                        let pct = ((tick * 100) / step_ticks) as u8;
                        let step_idx = ((tick as usize) * total_steps / (step_ticks as usize)).min(total_steps - 1);
                        let _ = update_participant_progress_internal(&st, race_id, bot_id, step_idx, pct).await;
                    }
                }
            });
        }
    });

    Ok(Json(summary))
}

async fn find_alarm(
    state: &AppState,
    room_id: Uuid,
    alarm_id: Uuid,
) -> Result<SharedAlarm, (StatusCode, Json<serde_json::Value>)> {
    let alarms = fetch_room_alarms(state, room_id).await?;
    alarms
        .into_iter()
        .find(|a| a.id == alarm_id)
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Alarm not found"))
}

async fn create_and_launch_race(
    state: &AppState,
    alarm: SharedAlarm,
    participants: Vec<RaceParticipantState>,
    is_simulation: bool,
) -> Result<RaceSummary, (StatusCode, Json<serde_json::Value>)> {
    let now = Utc::now();
    let deadline = now + Duration::minutes(alarm.race_timeout_minutes.max(1) as i64);
    let race_id = Uuid::new_v4();

    let summary = RaceSummary {
        id: race_id,
        room_id: alarm.room_id,
        alarm_id: alarm.id,
        started_at: now,
        deadline_at: deadline,
        finished_at: None,
        loser_rule: alarm.loser_rule,
        is_simulation,
        participants,
    };

    sqlx::query(
        "INSERT INTO races (id, room_id, alarm_id, started_at, deadline_at, finished_at, loser_rule_json, is_simulation, participants_json)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)",
    )
    .bind(race_id.to_string())
    .bind(alarm.room_id.to_string())
    .bind(alarm.id.to_string())
    .bind(now.to_rfc3339())
    .bind(deadline.to_rfc3339())
    .bind(serde_json::to_string(&alarm.loser_rule).unwrap_or_default())
    .bind(if is_simulation { 1 } else { 0 })
    .bind(serde_json::to_string(&summary.participants).unwrap_or_default())
    .execute(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to save race"))?;

    {
        let mut races = state.active_races.write().await;
        races.insert(
            race_id,
            LiveRaceRecord {
                summary: summary.clone(),
                alarm_title: alarm.title.clone(),
                punishments: alarm.punishments.clone(),
            },
        );
    }

    state
        .hub
        .broadcast_room(
            alarm.room_id,
            ServerEvent::RaceStarted {
                race: summary.clone(),
            },
        )
        .await;

    // Deadline watcher: marks anyone who didn't finish (including offline / powered-off phones) as DNF
    let st_deadline = state.clone();
    let timeout_secs = (alarm.race_timeout_minutes.max(1) as u64) * 60;
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(timeout_secs)).await;
        let _ = finalize_race_if_open(&st_deadline, race_id, true).await;
    });

    Ok(summary)
}

pub async fn get_race(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(race_id): Path<Uuid>,
) -> Result<Json<RaceSummary>, (StatusCode, Json<serde_json::Value>)> {
    if let Some(rec) = state.active_races.read().await.get(&race_id) {
        ensure_member(&state, rec.summary.room_id, auth.user_id).await?;
        return Ok(Json(rec.summary.clone()));
    }

    let row = sqlx::query("SELECT * FROM races WHERE id = ?")
        .bind(race_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Race not found"))?;

    let room_id = Uuid::parse_str(row.get::<String, _>("room_id").as_str()).unwrap_or_default();
    ensure_member(&state, room_id, auth.user_id).await?;

    Ok(Json(RaceSummary {
        id: race_id,
        room_id,
        alarm_id: Uuid::parse_str(row.get::<String, _>("alarm_id").as_str()).unwrap_or_default(),
        started_at: DateTime::parse_from_rfc3339(row.get::<String, _>("started_at").as_str())
            .map(|d| d.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
        deadline_at: DateTime::parse_from_rfc3339(row.get::<String, _>("deadline_at").as_str())
            .map(|d| d.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
        finished_at: row
            .get::<Option<String>, _>("finished_at")
            .and_then(|s| DateTime::parse_from_rfc3339(&s).ok())
            .map(|d| d.with_timezone(&Utc)),
        loser_rule: serde_json::from_str(row.get::<String, _>("loser_rule_json").as_str())
            .unwrap_or_default(),
        is_simulation: row.get::<i64, _>("is_simulation") != 0,
        participants: serde_json::from_str(row.get::<String, _>("participants_json").as_str())
            .unwrap_or_default(),
    }))
}

pub async fn dismiss_alarm(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(race_id): Path<Uuid>,
) -> Result<Json<RaceSummary>, (StatusCode, Json<serde_json::Value>)> {
    update_participant_dismiss(&state, race_id, auth.user_id)
        .await
        .map(Json)
}

async fn update_participant_dismiss(
    state: &AppState,
    race_id: Uuid,
    user_id: Uuid,
) -> Result<RaceSummary, (StatusCode, Json<serde_json::Value>)> {
    let mut races = state.active_races.write().await;
    let rec = races
        .get_mut(&race_id)
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Active race not found"))?;

    if let Some(p) = rec.summary.participants.iter_mut().find(|p| p.user_id == user_id) {
        if p.status == ParticipantStatus::Ringing {
            p.status = ParticipantStatus::Racing;
            p.dismissed_at = Some(Utc::now());
        }
    }
    let summary = rec.summary.clone();
    drop(races);

    state
        .hub
        .broadcast_room(
            summary.room_id,
            ServerEvent::RaceUpdated {
                race: summary.clone(),
            },
        )
        .await;
    Ok(summary)
}

pub async fn report_progress(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(race_id): Path<Uuid>,
    Json(req): Json<ProgressReq>,
) -> Result<Json<RaceSummary>, (StatusCode, Json<serde_json::Value>)> {
    update_participant_progress_internal(
        &state,
        race_id,
        auth.user_id,
        req.current_step,
        req.step_progress_pct,
    )
    .await
    .map(Json)
}

async fn update_participant_progress_internal(
    state: &AppState,
    race_id: Uuid,
    user_id: Uuid,
    current_step: usize,
    step_progress_pct: u8,
) -> Result<RaceSummary, (StatusCode, Json<serde_json::Value>)> {
    let mut races = state.active_races.write().await;
    let rec = races
        .get_mut(&race_id)
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Active race not found"))?;

    if let Some(p) = rec.summary.participants.iter_mut().find(|p| p.user_id == user_id) {
        if p.status != ParticipantStatus::Finished && p.status != ParticipantStatus::Dnf {
            p.status = ParticipantStatus::Racing;
            if p.dismissed_at.is_none() {
                p.dismissed_at = Some(Utc::now());
            }
            p.current_step = current_step.min(p.total_steps);
            p.step_progress_pct = step_progress_pct.min(100);
        }
    }
    let summary = rec.summary.clone();
    drop(races);

    state
        .hub
        .broadcast_room(
            summary.room_id,
            ServerEvent::RaceUpdated {
                race: summary.clone(),
            },
        )
        .await;
    Ok(summary)
}

pub async fn complete_race(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(race_id): Path<Uuid>,
) -> Result<Json<RaceSummary>, (StatusCode, Json<serde_json::Value>)> {
    finish_participant_internal(&state, race_id, auth.user_id)
        .await
        .map(Json)
}

pub async fn forfeit_race(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(race_id): Path<Uuid>,
) -> Result<Json<RaceSummary>, (StatusCode, Json<serde_json::Value>)> {
    let (all_done, summary_snapshot) = {
        let mut races = state.active_races.write().await;
        let rec = races
            .get_mut(&race_id)
            .ok_or_else(|| err(StatusCode::NOT_FOUND, "Active race not found"))?;
        if let Some(p) = rec
            .summary
            .participants
            .iter_mut()
            .find(|p| p.user_id == auth.user_id)
        {
            p.status = ParticipantStatus::Dnf;
        }
        let done = rec
            .summary
            .participants
            .iter()
            .all(|p| p.status == ParticipantStatus::Finished || p.status == ParticipantStatus::Dnf);
        (done, rec.summary.clone())
    };

    if all_done {
        return finalize_race_if_open(&state, race_id, false)
            .await?
            .ok_or_else(|| err(StatusCode::NOT_FOUND, "Race not found"))
            .map(Json);
    }

    state
        .hub
        .broadcast_room(
            summary_snapshot.room_id,
            ServerEvent::RaceUpdated {
                race: summary_snapshot.clone(),
            },
        )
        .await;

    Ok(Json(summary_snapshot))
}

async fn finish_participant_internal(
    state: &AppState,
    race_id: Uuid,
    user_id: Uuid,
) -> Result<RaceSummary, (StatusCode, Json<serde_json::Value>)> {
    let all_done = {
        let mut races = state.active_races.write().await;
        let rec = races
            .get_mut(&race_id)
            .ok_or_else(|| err(StatusCode::NOT_FOUND, "Active race not found"))?;
        let now = Utc::now();
        let started_at = rec.summary.started_at;
        let finished_count = rec
            .summary
            .participants
            .iter()
            .filter(|p| p.status == ParticipantStatus::Finished)
            .count() as u32;

        if let Some(p) = rec.summary.participants.iter_mut().find(|p| p.user_id == user_id) {
            if p.status != ParticipantStatus::Finished && p.status != ParticipantStatus::Dnf {
                p.status = ParticipantStatus::Finished;
                p.current_step = p.total_steps;
                p.step_progress_pct = 100;
                p.finished_at = Some(now);
                p.finish_elapsed_ms = Some((now - started_at).num_milliseconds().max(1));
                p.rank = Some(finished_count + 1);
            }
        }

        rec.summary
            .participants
            .iter()
            .all(|p| p.status == ParticipantStatus::Finished || p.status == ParticipantStatus::Dnf)
    };

    if all_done {
        if let Some(final_summary) = finalize_race_if_open(state, race_id, false).await? {
            return Ok(final_summary);
        }
    }

    let summary = state
        .active_races
        .read()
        .await
        .get(&race_id)
        .map(|r| r.summary.clone())
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Race not found"))?;

    state
        .hub
        .broadcast_room(
            summary.room_id,
            ServerEvent::RaceUpdated {
                race: summary.clone(),
            },
        )
        .await;

    Ok(summary)
}

pub async fn finalize_race_if_open(
    state: &AppState,
    race_id: Uuid,
    mark_unfinished_dnf: bool,
) -> Result<Option<RaceSummary>, (StatusCode, Json<serde_json::Value>)> {
    let (mut summary, punishments_cfg, alarm_title) = {
        let mut races = state.active_races.write().await;
        let Some(rec) = races.get_mut(&race_id) else {
            return Ok(None);
        };
        if rec.summary.finished_at.is_some() {
            return Ok(Some(rec.summary.clone()));
        }
        if mark_unfinished_dnf {
            for p in &mut rec.summary.participants {
                if p.status != ParticipantStatus::Finished {
                    p.status = ParticipantStatus::Dnf;
                }
            }
        }
        let loser_ids = evaluate_race_losers(&rec.summary.participants, rec.summary.loser_rule);
        for p in &mut rec.summary.participants {
            p.is_loser = loser_ids.contains(&p.user_id);
        }
        rec.summary.finished_at = Some(Utc::now());
        (
            rec.summary.clone(),
            rec.punishments.clone(),
            rec.alarm_title.clone(),
        )
    };

    let loser_ids: Vec<Uuid> = summary
        .participants
        .iter()
        .filter(|p| p.is_loser)
        .map(|p| p.user_id)
        .collect();

    // Persist finalized race
    sqlx::query("UPDATE races SET finished_at = ?, participants_json = ? WHERE id = ?")
        .bind(
            summary
                .finished_at
                .unwrap_or_else(Utc::now)
                .to_rfc3339(),
        )
        .bind(serde_json::to_string(&summary.participants).unwrap_or_default())
        .bind(race_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to persist race"))?;

    // Update stats & issue punishments for real users (skip DB user updates for ephemeral bot UUIDs)
    for p in &summary.participants {
        if p.is_bot {
            continue;
        }
        if p.status == ParticipantStatus::Finished {
            // Award +1 completed alarm challenge; grant +1 Joker every 10 completed challenges
            if let Ok(Some(row)) = sqlx::query("SELECT completed_challenges FROM users WHERE id = ?")
                .bind(p.user_id.to_string())
                .fetch_optional(&state.pool)
                .await
            {
                let next_completed: i64 = row.get::<i64, _>("completed_challenges") + 1;
                let bonus_joker = if next_completed % 10 == 0 { 1 } else { 0 };
                sqlx::query(
                    "UPDATE users SET completed_challenges = ?, vacation_passes = vacation_passes + ? WHERE id = ?",
                )
                .bind(next_completed)
                .bind(bonus_joker)
                .bind(p.user_id.to_string())
                .execute(&state.pool)
                .await
                .ok();
            }
        }
        if p.is_loser {
            // Apply PointsPenalty if configured, or default -15 ELO
            let (elo_loss, break_streak) = punishments_cfg
                .iter()
                .find_map(|cfg| match cfg {
                    PunishmentConfig::PointsPenalty {
                        elo_loss,
                        break_streak,
                    } => Some((*elo_loss, *break_streak)),
                    _ => None,
                })
                .unwrap_or((15, true));

            if break_streak {
                sqlx::query("UPDATE users SET losses = losses + 1, streak = 0, elo = MAX(100, elo - ?) WHERE id = ?")
                    .bind(elo_loss)
                    .bind(p.user_id.to_string())
                    .execute(&state.pool)
                    .await
                    .ok();
            } else {
                sqlx::query("UPDATE users SET losses = losses + 1, elo = MAX(100, elo - ?) WHERE id = ?")
                    .bind(elo_loss)
                    .bind(p.user_id.to_string())
                    .execute(&state.pool)
                    .await
                    .ok();
            }

            sqlx::query("UPDATE rooms SET weekly_pot_points = weekly_pot_points + 10 WHERE id = ?")
                .bind(summary.room_id.to_string())
                .execute(&state.pool)
                .await
                .ok();

            // Issue every punishment except PointsPenalty (already applied)
            for cfg in &punishments_cfg {
                if matches!(cfg, PunishmentConfig::PointsPenalty { .. }) {
                    continue;
                }
                let now = Utc::now();
                let expires_at = match cfg {
                    PunishmentConfig::PhoneLockdown {
                        duration_minutes, ..
                    } => Some(now + Duration::minutes((*duration_minutes).max(5) as i64)),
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
                };

                let punishment = ActivePunishment {
                    id: Uuid::new_v4(),
                    room_id: summary.room_id,
                    race_id,
                    user_id: p.user_id,
                    username: p.username.clone(),
                    config: cfg.clone(),
                    status: PunishmentStatus::Active,
                    created_at: now,
                    expires_at,
                    resolved_at: None,
                };

                sqlx::query(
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
                .await
                .ok();

                state.emit_punishment(punishment).await;

                if let PunishmentConfig::PublicRoastMessage { message } = cfg {
                    let roast_msg = RoomChatMessage {
                        id: Uuid::new_v4(),
                        room_id: summary.room_id,
                        user_id: None,
                        username: "WakeRace Referee".to_string(),
                        kind: "system".to_string(),
                        body: format!("📢 {} lost the race: \"{}\"", p.username, message),
                        created_at: Utc::now(),
                    };
                    sqlx::query(
                        "INSERT INTO room_messages (id, room_id, user_id, username, kind, body, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)",
                    )
                    .bind(roast_msg.id.to_string())
                    .bind(roast_msg.room_id.to_string())
                    .bind(&roast_msg.username)
                    .bind(&roast_msg.kind)
                    .bind(&roast_msg.body)
                    .bind(roast_msg.created_at.to_rfc3339())
                    .execute(&state.pool)
                    .await
                    .ok();

                    state
                        .hub
                        .broadcast_room(
                            summary.room_id,
                            ServerEvent::RoomChatMessage { message: roast_msg },
                        )
                        .await;
                }
            }
        } else {
            sqlx::query("UPDATE users SET wins = wins + 1, streak = streak + 1, elo = elo + 25 WHERE id = ?")
                .bind(p.user_id.to_string())
                .execute(&state.pool)
                .await
                .ok();
        }
    }

    // Post system summary in room feed
    let loser_names: Vec<String> = summary
        .participants
        .iter()
        .filter(|p| p.is_loser)
        .map(|p| p.username.clone())
        .collect();
    let msg_body = if loser_names.is_empty() {
        format!("Race '{alarm_title}' finished — everyone woke up in time!")
    } else {
        format!(
            "Race '{alarm_title}' finished! Loser(s): {}",
            loser_names.join(", ")
        )
    };
    let sys_msg = RoomChatMessage {
        id: Uuid::new_v4(),
        room_id: summary.room_id,
        user_id: None,
        username: "WakeRace Referee".to_string(),
        kind: "system".to_string(),
        body: msg_body,
        created_at: Utc::now(),
    };
    sqlx::query(
        "INSERT INTO room_messages (id, room_id, user_id, username, kind, body, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)",
    )
    .bind(sys_msg.id.to_string())
    .bind(sys_msg.room_id.to_string())
    .bind(&sys_msg.username)
    .bind(&sys_msg.kind)
    .bind(&sys_msg.body)
    .bind(sys_msg.created_at.to_rfc3339())
    .execute(&state.pool)
    .await
    .ok();

    state
        .hub
        .broadcast_room(
            summary.room_id,
            ServerEvent::RoomChatMessage { message: sys_msg },
        )
        .await;

    // Sort participants by rank / status before broadcasting
    summary.participants.sort_by_key(|p| {
        (
            if p.status == ParticipantStatus::Finished { 0 } else { 1 },
            p.finish_elapsed_ms.unwrap_or(i64::MAX),
        )
    });

    state
        .hub
        .broadcast_room(
            summary.room_id,
            ServerEvent::RaceFinished {
                race: summary.clone(),
                loser_ids,
            },
        )
        .await;

    Ok(Some(summary))
}

pub async fn submit_photo_proof(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(race_id): Path<Uuid>,
    Json(req): Json<SubmitPhotoReq>,
) -> Result<Json<PhotoSubmitResp>, (StatusCode, Json<serde_json::Value>)> {
    let rec = state
        .active_races
        .read()
        .await
        .get(&race_id)
        .cloned()
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Active race not found"))?;

    let alarms = fetch_room_alarms(&state, rec.summary.room_id).await?;
    let alarm = alarms
        .into_iter()
        .find(|a| a.id == rec.summary.alarm_id)
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Alarm not found"))?;

    let step = alarm
        .missions
        .get(req.step_index)
        .ok_or_else(|| err(StatusCode::BAD_REQUEST, "Invalid mission step index"))?;

    let (preset_opt, prompt, verification_mode) = match &step.config {
        MissionConfig::PhotoProof {
            preset,
            custom_prompt,
            verification,
        } => {
            let desc = match preset {
                PhotoPreset::MadeBed => "A neatly made bed".to_string(),
                PhotoPreset::BathroomSink => "A bathroom sink or faucet".to_string(),
                PhotoPreset::GlassOfWater => "A full glass of water".to_string(),
                PhotoPreset::BrushTeeth => "A toothbrush / brushing teeth in the bathroom".to_string(),
                PhotoPreset::OutsideSky => "Outdoor sky / street proving the user stepped outside".to_string(),
                PhotoPreset::Custom => custom_prompt
                    .clone()
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "Morning wake-up proof photo".to_string()),
            };
            (Some(*preset), desc, *verification)
        }
        _ => (None, "Wake-up photo proof".to_string(), VerificationMode::PeerOnly),
    };

    let participant_name = rec
        .summary
        .participants
        .iter()
        .find(|p| p.user_id == auth.user_id)
        .map(|p| p.username.clone())
        .unwrap_or(auth.username.clone());

    let proof_id = Uuid::new_v4();
    let mime = req.mime_type.unwrap_or_else(|| "image/jpeg".to_string());

    // Try Gemini Vision when configured and requested
    let mut status = PhotoProofStatus::PendingPeer;
    let mut ai_reason = None;
    let mut auto_resolved = false;

    if verification_mode != VerificationMode::PeerOnly {
        if let Ok(Some(verdict)) = verify_photo_with_gemini(
            &state.http,
            state.gemini_api_key.as_deref(),
            &state.gemini_model,
            &req.image_base64,
            &mime,
            &prompt,
        )
        .await
        {
            ai_reason = Some(verdict.reason.clone());
            if verdict.approved && verdict.confidence >= 0.55 {
                status = PhotoProofStatus::Approved;
                auto_resolved = true;
            } else if verification_mode == VerificationMode::AiOnly {
                status = PhotoProofStatus::Rejected;
                auto_resolved = true;
            }
        } else if status == PhotoProofStatus::PendingPeer {
            if let (Some(label), Some(conf)) =
                (req.client_ai_label.as_deref(), req.client_ai_confidence)
            {
                if client_ai_matches_preset(preset_opt, label, conf) {
                    status = PhotoProofStatus::Approved;
                    auto_resolved = true;
                    ai_reason = Some(format!(
                        "On-device AI verified {} ({:.0}%)",
                        label.trim(),
                        conf * 100.0
                    ));
                }
            }
        }
    }

    let proof = PhotoProofSubmission {
        id: proof_id,
        race_id,
        room_id: rec.summary.room_id,
        user_id: auth.user_id,
        username: participant_name,
        step_index: req.step_index,
        prompt,
        image_base64: req.image_base64,
        status,
        ai_reason: ai_reason.clone(),
        approvals: if status == PhotoProofStatus::Approved { 1 } else { 0 },
        rejections: if status == PhotoProofStatus::Rejected { 1 } else { 0 },
        created_at: Utc::now(),
    };

    if auto_resolved {
        state
            .hub
            .broadcast_room(
                rec.summary.room_id,
                ServerEvent::PhotoProofResolved {
                    proof_id,
                    race_id,
                    user_id: auth.user_id,
                    step_index: req.step_index,
                    approved: status == PhotoProofStatus::Approved,
                    reason: ai_reason,
                },
            )
            .await;
    } else {
        state
            .pending_proofs
            .write()
            .await
            .insert(proof_id, proof.clone());
        state
            .proof_votes
            .write()
            .await
            .insert(proof_id, std::collections::HashMap::new());
        state
            .hub
            .broadcast_room(
                rec.summary.room_id,
                ServerEvent::PhotoProofSubmitted {
                    proof: proof.clone(),
                },
            )
            .await;
    }

    Ok(Json(PhotoSubmitResp {
        proof,
        auto_resolved,
    }))
}

pub async fn vote_photo_proof(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((race_id, proof_id)): Path<(Uuid, Uuid)>,
    Json(req): Json<VotePhotoReq>,
) -> Result<Json<PhotoProofSubmission>, (StatusCode, Json<serde_json::Value>)> {
    let mut proofs = state.pending_proofs.write().await;
    let proof = proofs
        .get_mut(&proof_id)
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Photo proof not found or already resolved"))?;

    if proof.race_id != race_id {
        return Err(err(StatusCode::BAD_REQUEST, "Proof does not belong to this race"));
    }

    let is_sim = state
        .active_races
        .read()
        .await
        .get(&race_id)
        .map(|r| r.summary.is_simulation)
        .unwrap_or(false);

    if proof.user_id == auth.user_id && !is_sim {
        return Err(err(StatusCode::FORBIDDEN, "You cannot vote on your own photo"));
    }

    let mut votes_map = state.proof_votes.write().await;
    let entry = votes_map.entry(proof_id).or_default();
    entry.insert(auth.user_id, req.approved);

    let approvals = entry.values().filter(|&&v| v).count() as u32;
    let rejections = entry.values().filter(|&&v| !v).count() as u32;
    proof.approvals = approvals;
    proof.rejections = rejections;

    // Resolve as soon as 1 peer approves/rejects (fast morning race UX)
    let resolved_approved = if approvals >= 1 {
        Some(true)
    } else if rejections >= 1 {
        Some(false)
    } else {
        None
    };

    if let Some(approved) = resolved_approved {
        proof.status = if approved {
            PhotoProofStatus::Approved
        } else {
            PhotoProofStatus::Rejected
        };
        let cloned = proof.clone();
        drop(votes_map);
        drop(proofs);

        state
            .hub
            .broadcast_room(
                cloned.room_id,
                ServerEvent::PhotoProofResolved {
                    proof_id: cloned.id,
                    race_id: cloned.race_id,
                    user_id: cloned.user_id,
                    step_index: cloned.step_index,
                    approved,
                    reason: Some(if approved {
                        "Verified by room peer".to_string()
                    } else {
                        "Rejected by room peer".to_string()
                    }),
                },
            )
            .await;

        return Ok(Json(cloned));
    }

    Ok(Json(proof.clone()))
}

pub async fn get_my_active_punishments(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<Vec<ActivePunishment>>, (StatusCode, Json<serde_json::Value>)> {
    crate::friends::sweep_expired_challenges(&state).await;

    let rows = sqlx::query(
        "SELECT * FROM punishments WHERE user_id = ? AND status = ? ORDER BY created_at DESC",
    )
    .bind(auth.user_id.to_string())
    .bind(serde_json::to_string(&PunishmentStatus::Active).unwrap_or_default())
    .fetch_all(&state.pool)
    .await
    .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to query punishments"))?;

    let now = Utc::now();
    let mut active = Vec::new();
    for r in rows {
        let mut p = row_to_punishment(r);
        if let Some(exp) = p.expires_at {
            if exp <= now {
                sqlx::query("UPDATE punishments SET status = ?, resolved_at = ? WHERE id = ?")
                    .bind(serde_json::to_string(&PunishmentStatus::Expired).unwrap_or_default())
                    .bind(now.to_rfc3339())
                    .bind(p.id.to_string())
                    .execute(&state.pool)
                    .await
                    .ok();
                continue;
            }
        }
        p.status = PunishmentStatus::Active;
        active.push(p);
    }

    Ok(Json(active))
}

pub async fn redeem_punishment(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(punishment_id): Path<Uuid>,
) -> Result<Json<ActivePunishment>, (StatusCode, Json<serde_json::Value>)> {
    let row = sqlx::query("SELECT * FROM punishments WHERE id = ? AND user_id = ?")
        .bind(punishment_id.to_string())
        .bind(auth.user_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Punishment not found"))?;

    let mut p = row_to_punishment(row);
    let now = Utc::now();
    p.status = PunishmentStatus::Redeemed;
    p.resolved_at = Some(now);

    sqlx::query("UPDATE punishments SET status = ?, resolved_at = ? WHERE id = ?")
        .bind(serde_json::to_string(&PunishmentStatus::Redeemed).unwrap_or_default())
        .bind(now.to_rfc3339())
        .bind(punishment_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to redeem punishment"))?;

    state
        .hub
        .broadcast_room(
            p.room_id,
            ServerEvent::PunishmentLifted {
                punishment_id: p.id,
                user_id: p.user_id,
                room_id: p.room_id,
            },
        )
        .await;

    Ok(Json(p))
}

pub async fn approve_dare_punishment(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(punishment_id): Path<Uuid>,
) -> Result<Json<ActivePunishment>, (StatusCode, Json<serde_json::Value>)> {
    let row = sqlx::query("SELECT * FROM punishments WHERE id = ?")
        .bind(punishment_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Punishment not found"))?;

    let mut p = row_to_punishment(row);
    ensure_member(&state, p.room_id, auth.user_id).await?;
    let now = Utc::now();
    p.status = PunishmentStatus::PeerApproved;
    p.resolved_at = Some(now);

    sqlx::query("UPDATE punishments SET status = ?, resolved_at = ? WHERE id = ?")
        .bind(serde_json::to_string(&PunishmentStatus::PeerApproved).unwrap_or_default())
        .bind(now.to_rfc3339())
        .bind(punishment_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to approve dare"))?;

    state
        .hub
        .broadcast_room(
            p.room_id,
            ServerEvent::PunishmentLifted {
                punishment_id: p.id,
                user_id: p.user_id,
                room_id: p.room_id,
            },
        )
        .await;

    Ok(Json(p))
}

#[derive(Debug, Deserialize)]
pub struct AssignSabotageReq {
    pub mission: MissionConfig,
}

pub async fn assign_sabotage(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(punishment_id): Path<Uuid>,
    Json(req): Json<AssignSabotageReq>,
) -> Result<Json<ActivePunishment>, (StatusCode, Json<serde_json::Value>)> {
    let row = sqlx::query("SELECT * FROM punishments WHERE id = ?")
        .bind(punishment_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "DB error"))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "Punishment not found"))?;

    let mut p = row_to_punishment(row);
    ensure_member(&state, p.room_id, auth.user_id).await?;

    let assigner = sqlx::query("SELECT display_name FROM users WHERE id = ?")
        .bind(auth.user_id.to_string())
        .fetch_optional(&state.pool)
        .await
        .ok()
        .flatten()
        .map(|r| r.get::<String, _>("display_name"))
        .unwrap_or(auth.username.clone());

    p.config = PunishmentConfig::TomorrowSabotage {
        assigned_by: Some(assigner),
        mission: Some(req.mission),
    };

    sqlx::query("UPDATE punishments SET config_json = ? WHERE id = ?")
        .bind(serde_json::to_string(&p.config).unwrap_or_default())
        .bind(punishment_id.to_string())
        .execute(&state.pool)
        .await
        .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to assign sabotage"))?;

    state
        .hub
        .broadcast_room(
            p.room_id,
            ServerEvent::RoomUpdated { room_id: p.room_id },
        )
        .await;

    Ok(Json(p))
}

#[derive(Debug, Deserialize)]
pub struct ShortcutStatusQuery {
    pub format: Option<String>,
}

/// Public lightweight endpoint used by iPhone Apple Shortcuts ("Get Contents of URL")
/// to enforce free app blocking & alarm triggers without paid Apple Developer signing.
pub async fn ios_shortcut_status(
    State(state): State<AppState>,
    Path(username): Path<String>,
    axum::extract::Query(q): axum::extract::Query<ShortcutStatusQuery>,
) -> axum::response::Response {
    use axum::response::IntoResponse;

    crate::friends::sweep_expired_challenges(&state).await;

    let clean_name = username.trim();
    let user_row = sqlx::query(
        "SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(display_name) = LOWER(?) LIMIT 1",
    )
    .bind(clean_name)
    .bind(clean_name)
    .fetch_optional(&state.pool)
    .await
    .ok()
    .flatten();

    let mut active_count: usize = 0;
    let mut blocked_apps: Vec<String> = Vec::new();

    if let Some(u) = user_row {
        let user_id: String = u.get("id");
        let rows = sqlx::query(
            "SELECT * FROM punishments WHERE user_id = ? AND status = ? ORDER BY created_at DESC",
        )
        .bind(&user_id)
        .bind(serde_json::to_string(&PunishmentStatus::Active).unwrap_or_default())
        .fetch_all(&state.pool)
        .await
        .unwrap_or_default();

        let now = Utc::now();
        for r in rows {
            let p = row_to_punishment(r);
            if let Some(exp) = p.expires_at {
                if exp <= now {
                    sqlx::query("UPDATE punishments SET status = ?, resolved_at = ? WHERE id = ?")
                        .bind(serde_json::to_string(&PunishmentStatus::Expired).unwrap_or_default())
                        .bind(now.to_rfc3339())
                        .bind(p.id.to_string())
                        .execute(&state.pool)
                        .await
                        .ok();
                    continue;
                }
            }
            active_count += 1;
            match p.config {
                PunishmentConfig::PhoneLockdown { .. } => {
                    if !blocked_apps.iter().any(|x| x == "FULL PHONE LOCKDOWN") {
                        blocked_apps.push("FULL PHONE LOCKDOWN".to_string());
                    }
                }
                PunishmentConfig::AppBlock { apps, .. } => {
                    for app in apps {
                        if !blocked_apps.contains(&app.display_name) {
                            blocked_apps.push(app.display_name);
                        }
                    }
                }
                _ => {}
            }
        }
    }

    let locked = active_count > 0;
    if q.format.as_deref() == Some("json") {
        return Json(serde_json::json!({
            "locked": locked,
            "active_count": active_count,
            "blocked_apps": blocked_apps,
        }))
        .into_response();
    }

    (if locked { "LOCKED" } else { "OK" }).into_response()
}
