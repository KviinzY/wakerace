use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use serde_json::json;
use tower::ServiceExt;
use wakerace_server::{build_router, db, state::AppState};
use wakerace_shared::{
    AlarmSound, BlockDurationMode, BlockedAppSpec, LoserRule, MissionConfig, MissionStep,
    PhotoPreset, PoseExerciseKind, PunishmentConfig, RaceSummary, RoomDetail, SharedAlarm,
    TimezoneMode, VerificationMode,
};

async fn setup_app() -> axum::Router {
    let pool = db::init_pool("sqlite::memory:").await.unwrap();
    let state = AppState::new(
        pool,
        "test-secret".to_string(),
        None,
        "gemini-3.5-flash-lite".to_string(),
    );
    build_router(state)
}

async fn req_json(
    app: &axum::Router,
    method: &str,
    uri: &str,
    token: Option<&str>,
    body: Option<serde_json::Value>,
) -> (StatusCode, serde_json::Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(t) = token {
        builder = builder.header("Authorization", format!("Bearer {t}"));
    }
    let request = if let Some(b) = body {
        builder
            .header("Content-Type", "application/json")
            .body(Body::from(b.to_string()))
            .unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };

    let resp = app.clone().oneshot(request).await.unwrap();
    let status = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let parsed = serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({}));
    (status, parsed)
}

#[tokio::test]
async fn six_player_race_assigns_two_losers_and_redemption_lifts_block() {
    let app = setup_app().await;

    // 1. Create 6 players via guest auth
    let mut tokens = Vec::new();
    let mut user_ids = Vec::new();
    for i in 1..=6 {
        let (st, res) = req_json(
            &app,
            "POST",
            "/api/auth/guest",
            None,
            Some(json!({ "display_name": format!("Racer{i}") })),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        assert_eq!(res["user"]["vacation_passes"], 0);
        assert_eq!(res["user"]["completed_challenges"], 0);
        tokens.push(res["token"].as_str().unwrap().to_string());
        user_ids.push(res["user"]["id"].as_str().unwrap().to_string());
    }

    // 2. Player 1 creates a room, Players 2..=6 join by invite code
    let (st, room_json) = req_json(
        &app,
        "POST",
        "/api/rooms",
        Some(&tokens[0]),
        Some(json!({ "name": "7AM Squad" })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let room: RoomDetail = serde_json::from_value(room_json).unwrap();
    assert_eq!(room.invite_code.len(), 6);

    for token in tokens.iter().skip(1) {
        let (st, _) = req_json(
            &app,
            "POST",
            "/api/rooms/join",
            Some(token),
            Some(json!({ "invite_code": room.invite_code })),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
    }

    // 3. Create customized shared alarm with Push-ups + Photo Proof + AppBlock w/ 50-Pushup Redemption
    let missions = vec![
        MissionStep::new(MissionConfig::PoseExercise {
            exercise: PoseExerciseKind::Pushups,
            target: 10,
        }),
        MissionStep::new(MissionConfig::PhotoProof {
            preset: PhotoPreset::MadeBed,
            custom_prompt: None,
            verification: VerificationMode::PeerOnly,
        }),
    ];
    let punishments = vec![PunishmentConfig::AppBlock {
        apps: vec![BlockedAppSpec {
            display_name: "Instagram".into(),
            android_package: "com.instagram.android".into(),
            ios_bundle_id: "com.burbn.instagram".into(),
            category: "Social".into(),
        }],
        duration_mode: BlockDurationMode::UntilRedemption,
        redemption: Some(MissionConfig::PoseExercise {
            exercise: PoseExerciseKind::Pushups,
            target: 50,
        }),
    }];

    let (st, alarm_json) = req_json(
        &app,
        "POST",
        &format!("/api/rooms/{}/alarms", room.id),
        Some(&tokens[0]),
        Some(json!({
            "title": "07:00 Morning Hustle",
            "hour": 7,
            "minute": 0,
            "repeat_days": [1,2,3,4,5],
            "timezone_mode": TimezoneMode::LocalTime,
            "sound": AlarmSound::AppleRadar,
            "fade_in_secs": 15,
            "lock_window_minutes": 0,
            "race_timeout_minutes": 15,
            "wake_up_check_minutes": 5,
            "missions": missions,
            "loser_rule": LoserRule::SmartGroupSize,
            "punishments": punishments
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let alarm: SharedAlarm = serde_json::from_value(alarm_json).unwrap();

    // 4. Start 6-player race
    let (st, race_json) = req_json(
        &app,
        "POST",
        &format!("/api/rooms/{}/alarms/{}/start-race", room.id, alarm.id),
        Some(&tokens[0]),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let race: RaceSummary = serde_json::from_value(race_json).unwrap();
    assert_eq!(race.participants.len(), 6);

    // Player 6 submits a photo proof and Player 1 approves it
    let (st, proof_resp) = req_json(
        &app,
        "POST",
        &format!("/api/races/{}/photo-proof", race.id),
        Some(&tokens[5]),
        Some(json!({
            "step_index": 1,
            "image_base64": "ZmFrZV9pbWFnZQ==",
            "mime_type": "image/jpeg"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let proof_id = proof_resp["proof"]["id"].as_str().unwrap();

    let (st, vote_resp) = req_json(
        &app,
        "POST",
        &format!("/api/races/{}/photo-proof/{proof_id}/vote", race.id),
        Some(&tokens[0]),
        Some(json!({ "approved": true })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(vote_resp["status"], "approved");

    // Finish players 1..=6 in order (with tiny spacing so player 5 and 6 are slowest)
    let mut final_race_json = serde_json::Value::Null;
    for t in &tokens {
        tokio::time::sleep(std::time::Duration::from_millis(12)).await;
        let (st, rj) = req_json(
            &app,
            "POST",
            &format!("/api/races/{}/complete", race.id),
            Some(t),
            None,
        )
        .await;
        assert_eq!(st, StatusCode::OK);
        final_race_json = rj;
    }

    let final_race: RaceSummary = serde_json::from_value(final_race_json).unwrap();
    assert!(final_race.finished_at.is_some());
    let loser_count = final_race.participants.iter().filter(|p| p.is_loser).count();
    assert_eq!(loser_count, 2, "6 players (>5) must produce 2 losers!");

    // Confirm Player 6 has an active punishment and can redeem it
    let loser_token = final_race
        .participants
        .iter()
        .find(|p| p.is_loser)
        .and_then(|p| {
            user_ids
                .iter()
                .position(|uid| uid == &p.user_id.to_string())
                .map(|idx| &tokens[idx])
        })
        .unwrap();

    let (st, active_p) = req_json(
        &app,
        "GET",
        "/api/punishments/active",
        Some(loser_token),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let arr = active_p.as_array().unwrap();
    assert_eq!(arr.len(), 1);
    let punishment_id = arr[0]["id"].as_str().unwrap();

    let (st, redeemed) = req_json(
        &app,
        "POST",
        &format!("/api/punishments/{punishment_id}/redeem"),
        Some(loser_token),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(redeemed["status"], "redeemed");

    let (st, after_redeem) = req_json(
        &app,
        "GET",
        "/api/punishments/active",
        Some(loser_token),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(after_redeem.as_array().unwrap().len(), 0);

    // 5. Verify Weekend Free Day Vote and Joker Pass
    let (st, voted_room) = req_json(
        &app,
        "POST",
        &format!("/api/rooms/{}/weekend-vote", room.id),
        Some(&tokens[0]),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(voted_room["weekend_free_votes"].as_array().unwrap().len(), 1);
    assert_eq!(voted_room["weekly_pot_points"], 20); // 2 losers * 10 points

    // Player 1 starts with 0 Jokers; using a Joker must fail until 10 challenges are completed
    let (st, joker_res) = req_json(
        &app,
        "POST",
        &format!("/api/rooms/{}/joker", room.id),
        Some(&tokens[0]),
        None,
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    assert!(joker_res["error"].as_str().unwrap().contains("No Joker"));

    let (st, me_after) = req_json(&app, "GET", "/api/auth/me", Some(&tokens[0]), None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(me_after["completed_challenges"], 1);
    assert_eq!(me_after["vacation_passes"], 0);
}
