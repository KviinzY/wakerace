use axum::{
    body::Body,
    http::{Method, Request, StatusCode},
};
use chrono::{Timelike, Utc};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;
use wakerace_server::{build_router, db::init_pool, state::AppState};

async fn send_json(
    app: &axum::Router,
    method: Method,
    uri: &str,
    token: Option<&str>,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(tok) = token {
        builder = builder.header("Authorization", format!("Bearer {tok}"));
    }
    let req = if let Some(b) = body {
        builder
            .header("Content-Type", "application/json")
            .body(Body::from(b.to_string()))
            .unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };

    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let parsed: Value = serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({}));
    (status, parsed)
}

#[tokio::test]
async fn full_friends_challenges_duel_and_feed_flow() {
    let pool = init_pool("sqlite::memory:").await.unwrap();
    let state = AppState::new(
        pool,
        "test-secret-friends".to_string(),
        None,
        "gemini-2.5-flash".to_string(),
    );
    let app = build_router(state);

    // 1. Register two users and check 6-char friend codes
    let (st_a, reg_a) = send_json(
        &app,
        Method::POST,
        "/api/auth/register",
        None,
        Some(json!({ "username": "alice_w", "display_name": "Alice", "password": "secret" })),
    )
    .await;
    assert_eq!(st_a, StatusCode::OK);
    let tok_a = reg_a["token"].as_str().unwrap().to_string();
    let id_a = reg_a["user"]["id"].as_str().unwrap().to_string();
    let code_a = reg_a["user"]["friend_code"].as_str().unwrap().to_string();
    assert_eq!(code_a.len(), 6);

    let (st_b, reg_b) = send_json(
        &app,
        Method::POST,
        "/api/auth/register",
        None,
        Some(json!({ "username": "bob_w", "display_name": "Bob", "password": "secret" })),
    )
    .await;
    assert_eq!(st_b, StatusCode::OK);
    let tok_b = reg_b["token"].as_str().unwrap().to_string();
    let id_b = reg_b["user"]["id"].as_str().unwrap().to_string();
    let code_b = reg_b["user"]["friend_code"].as_str().unwrap().to_string();
    assert_eq!(code_b.len(), 6);

    // 2. Alice adds Bob using friend_code, Bob accepts
    let (st_req, req_resp) = send_json(
        &app,
        Method::POST,
        "/api/friends/request",
        Some(&tok_a),
        Some(json!({ "identifier": code_b })),
    )
    .await;
    assert_eq!(st_req, StatusCode::OK);
    let req_id = req_resp["id"].as_str().unwrap().to_string();

    let (st_acc, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/friends/requests/{req_id}/respond"),
        Some(&tok_b),
        Some(json!({ "action": "accept" })),
    )
    .await;
    assert_eq!(st_acc, StatusCode::OK);

    let (st_hub, hub_a) = send_json(&app, Method::GET, "/api/friends/hub", Some(&tok_a), None).await;
    assert_eq!(st_hub, StatusCode::OK);
    assert_eq!(hub_a["friends"].as_array().unwrap().len(), 1);

    // 3. Active Hours check: reject <4h windows (0h and 3h), allow 4h window excluding Utc::now().hour()
    let (st_ah_zero, _) = send_json(
        &app,
        Method::PUT,
        "/api/profile/active-hours",
        Some(&tok_b),
        Some(json!({
            "active_start_hour": 12,
            "active_end_hour": 12,
            "tz_offset_minutes": 0
        })),
    )
    .await;
    assert_eq!(st_ah_zero, StatusCode::BAD_REQUEST);

    let (st_ah_short, _) = send_json(
        &app,
        Method::PUT,
        "/api/profile/active-hours",
        Some(&tok_b),
        Some(json!({
            "active_start_hour": 12,
            "active_end_hour": 15,
            "tz_offset_minutes": 0
        })),
    )
    .await;
    assert_eq!(st_ah_short, StatusCode::BAD_REQUEST);

    let now_hour = Utc::now().hour() as u8;
    let blocked_start = (now_hour + 2) % 24;
    let raw_end = (blocked_start + 4) % 24;
    let blocked_end = if raw_end == 0 { 24 } else { raw_end };
    let (st_ah, _) = send_json(
        &app,
        Method::PUT,
        "/api/profile/active-hours",
        Some(&tok_b),
        Some(json!({
            "active_start_hour": blocked_start,
            "active_end_hour": blocked_end,
            "tz_offset_minutes": 0
        })),
    )
    .await;
    assert_eq!(st_ah, StatusCode::OK);

    let sample_mission = json!({
        "id": uuid::Uuid::new_v4(),
        "config": { "type": "pose_exercise", "exercise": "pushups", "target": 10 }
    });
    let cap_ok_punishment = json!({
        "type": "phone_lockdown",
        "duration_minutes": 25,
        "allow_emergency_calls": true,
        "redemption": null
    });

    // Mandatory outside active hours fails cleanly
    let (st_outside, _) = send_json(
        &app,
        Method::POST,
        "/api/friends/challenges",
        Some(&tok_a),
        Some(json!({
            "recipient_id": id_b,
            "kind": "mandatory_daily",
            "mission": sample_mission,
            "punishment": cap_ok_punishment,
            "deadline_minutes": 60
        })),
    )
    .await;
    assert_eq!(st_outside, StatusCode::BAD_REQUEST);

    // Open Bob's active hours (0..24)
    let (st_ah2, _) = send_json(
        &app,
        Method::PUT,
        "/api/profile/active-hours",
        Some(&tok_b),
        Some(json!({ "active_start_hour": 0, "active_end_hour": 24, "tz_offset_minutes": 0 })),
    )
    .await;
    assert_eq!(st_ah2, StatusCode::OK);

    // 4. Punishment > 30 min rejected for mandatory_daily
    let (st_overcap, _) = send_json(
        &app,
        Method::POST,
        "/api/friends/challenges",
        Some(&tok_a),
        Some(json!({
            "recipient_id": id_b,
            "kind": "mandatory_daily",
            "mission": sample_mission,
            "punishment": {
                "type": "phone_lockdown",
                "duration_minutes": 60,
                "allow_emergency_calls": true,
                "redemption": null
            },
            "deadline_minutes": 60
        })),
    )
    .await;
    assert_eq!(st_overcap, StatusCode::BAD_REQUEST);

    // Valid mandatory_daily succeeds
    let (st_m1, m1) = send_json(
        &app,
        Method::POST,
        "/api/friends/challenges",
        Some(&tok_a),
        Some(json!({
            "recipient_id": id_b,
            "kind": "mandatory_daily",
            "mission": sample_mission,
            "punishment": cap_ok_punishment,
            "deadline_minutes": 60
        })),
    )
    .await;
    assert_eq!(st_m1, StatusCode::OK);
    let m1_id = m1["id"].as_str().unwrap().to_string();

    // 5. Second mandatory_daily on same day rejected (1/day limit)
    let (st_m2, _) = send_json(
        &app,
        Method::POST,
        "/api/friends/challenges",
        Some(&tok_a),
        Some(json!({
            "recipient_id": id_b,
            "kind": "mandatory_daily",
            "mission": sample_mission,
            "punishment": cap_ok_punishment,
            "deadline_minutes": 60
        })),
    )
    .await;
    assert_eq!(st_m2, StatusCode::BAD_REQUEST);

    // 6. Bob completes mandatory_daily quickly -> reverse_available == true -> Uno Reverse back to Alice
    let (st_comp, comp_resp) = send_json(
        &app,
        Method::POST,
        &format!("/api/friends/challenges/{m1_id}/complete"),
        Some(&tok_b),
        Some(json!({ "elapsed_ms": 14000 })),
    )
    .await;
    assert_eq!(st_comp, StatusCode::OK);
    assert_eq!(comp_resp["reverse_available"], true);

    let (st_rev, rev_resp) = send_json(
        &app,
        Method::POST,
        "/api/friends/challenges",
        Some(&tok_b),
        Some(json!({
            "recipient_id": id_a,
            "kind": "uno_reverse",
            "mission": sample_mission,
            "punishment": cap_ok_punishment,
            "deadline_minutes": 45,
            "parent_challenge_id": m1_id
        })),
    )
    .await;
    assert_eq!(st_rev, StatusCode::OK);
    assert_eq!(rev_resp["kind"], "uno_reverse");

    // Second Uno Reverse on same parent fails
    let (st_rev2, _) = send_json(
        &app,
        Method::POST,
        "/api/friends/challenges",
        Some(&tok_b),
        Some(json!({
            "recipient_id": id_a,
            "kind": "uno_reverse",
            "mission": sample_mission,
            "punishment": cap_ok_punishment,
            "deadline_minutes": 45,
            "parent_challenge_id": m1_id
        })),
    )
    .await;
    assert_eq!(st_rev2, StatusCode::BAD_REQUEST);

    // 7. Custom Offer -> Counter-Offer -> Accept -> Forfeit -> Punishments active
    let (st_off, off) = send_json(
        &app,
        Method::POST,
        "/api/friends/challenges",
        Some(&tok_a),
        Some(json!({
            "recipient_id": id_b,
            "kind": "custom_offer",
            "mission": sample_mission,
            "punishment": cap_ok_punishment,
            "deadline_minutes": 30
        })),
    )
    .await;
    assert_eq!(st_off, StatusCode::OK);
    let off_id = off["id"].as_str().unwrap().to_string();

    let (st_cnt, cnt) = send_json(
        &app,
        Method::POST,
        &format!("/api/friends/challenges/{off_id}/respond"),
        Some(&tok_b),
        Some(json!({
            "action": "counter",
            "deadline_minutes": 45
        })),
    )
    .await;
    assert_eq!(st_cnt, StatusCode::OK);
    assert_eq!(cnt["status"], "counter_offered");

    let (st_acc_off, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/friends/challenges/{off_id}/respond"),
        Some(&tok_a),
        Some(json!({ "action": "accept" })),
    )
    .await;
    assert_eq!(st_acc_off, StatusCode::OK);

    let (st_fail, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/friends/challenges/{off_id}/fail"),
        Some(&tok_b),
        None,
    )
    .await;
    assert_eq!(st_fail, StatusCode::OK);

    let (st_puns, puns_b) =
        send_json(&app, Method::GET, "/api/punishments/active", Some(&tok_b), None).await;
    assert_eq!(st_puns, StatusCode::OK);
    assert!(!puns_b.as_array().unwrap().is_empty());

    // 8. 1v1 Live Duel: Alice faster than Bob -> Alice wins, Bob gets extra punishment
    let (st_duel, duel) = send_json(
        &app,
        Method::POST,
        "/api/friends/challenges",
        Some(&tok_a),
        Some(json!({
            "recipient_id": id_b,
            "kind": "live_duel",
            "mission": sample_mission,
            "punishment": cap_ok_punishment,
            "deadline_minutes": 30
        })),
    )
    .await;
    assert_eq!(st_duel, StatusCode::OK);
    let duel_id = duel["id"].as_str().unwrap().to_string();

    let (st_duel_acc, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/friends/challenges/{duel_id}/respond"),
        Some(&tok_b),
        Some(json!({ "action": "accept" })),
    )
    .await;
    assert_eq!(st_duel_acc, StatusCode::OK);

    let (st_da, _) = send_json(
        &app,
        Method::POST,
        &format!("/api/friends/challenges/{duel_id}/complete"),
        Some(&tok_a),
        Some(json!({ "elapsed_ms": 11000 })),
    )
    .await;
    assert_eq!(st_da, StatusCode::OK);

    let (st_db, duel_done) = send_json(
        &app,
        Method::POST,
        &format!("/api/friends/challenges/{duel_id}/complete"),
        Some(&tok_b),
        Some(json!({ "elapsed_ms": 19000 })),
    )
    .await;
    assert_eq!(st_db, StatusCode::OK);
    assert_eq!(duel_done["winner_id"], id_a);

    // 9. Feed Hype / Roast reactions + Stats sync
    let (st_sync, _) = send_json(
        &app,
        Method::POST,
        "/api/stats/sync",
        Some(&tok_a),
        Some(json!({
            "date_key": Utc::now().format("%Y-%m-%d").to_string(),
            "today_reps": 35,
            "total_reps": 140,
            "weekly_reps": 80,
            "weekly_points": 220,
            "alarms_completed": 3,
            "duels_won": 1,
            "event_summary": "Smoked 35 morning pushups",
            "event_kind": "workout",
            "event_reps": 35
        })),
    )
    .await;
    assert_eq!(st_sync, StatusCode::OK);

    let (_, hub_b) = send_json(&app, Method::GET, "/api/friends/hub", Some(&tok_b), None).await;
    let feed = hub_b["feed"].as_array().unwrap();
    assert!(!feed.is_empty());
    let feed_id = feed[0]["id"].as_str().unwrap();

    let (st_react, react_resp) = send_json(
        &app,
        Method::POST,
        &format!("/api/friends/feed/{feed_id}/react"),
        Some(&tok_b),
        Some(json!({ "reaction": "hype" })),
    )
    .await;
    assert_eq!(st_react, StatusCode::OK);
    assert_eq!(react_resp["hype_count"], 1);
}
