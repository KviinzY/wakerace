use axum::{
    extract::{FromRequestParts, State},
    http::{request::Parts, StatusCode},
    Json,
};
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use chrono::Utc;
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sqlx::Row;
use uuid::Uuid;
use wakerace_shared::UserProfile;

use crate::state::AppState;

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,
    pub username: String,
    pub exp: usize,
}

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: Uuid,
    pub username: String,
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = (StatusCode, Json<serde_json::Value>);

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth_header = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| unauthorized("Missing Authorization header"))?;

        let token = auth_header
            .strip_prefix("Bearer ")
            .ok_or_else(|| unauthorized("Invalid Bearer token format"))?;

        verify_token(token, &state.jwt_secret).map_err(|_| unauthorized("Invalid or expired token"))
    }
}

pub fn verify_token(token: &str, secret: &str) -> Result<AuthUser, jsonwebtoken::errors::Error> {
    let data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )?;
    let user_id = Uuid::parse_str(&data.claims.sub).unwrap_or_else(|_| Uuid::nil());
    Ok(AuthUser {
        user_id,
        username: data.claims.username,
    })
}

pub fn create_token(user_id: Uuid, username: &str, secret: &str) -> Result<String, StatusCode> {
    let exp = (Utc::now() + chrono::Duration::days(30)).timestamp() as usize;
    let claims = Claims {
        sub: user_id.to_string(),
        username: username.to_string(),
        exp,
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}

fn unauthorized(msg: &str) -> (StatusCode, Json<serde_json::Value>) {
    (
        StatusCode::UNAUTHORIZED,
        Json(serde_json::json!({ "error": msg })),
    )
}

fn bad_request(msg: &str) -> (StatusCode, Json<serde_json::Value>) {
    (
        StatusCode::BAD_REQUEST,
        Json(serde_json::json!({ "error": msg })),
    )
}

#[derive(Debug, Deserialize)]
pub struct RegisterReq {
    pub username: String,
    pub display_name: Option<String>,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct LoginReq {
    pub username: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct GuestReq {
    pub display_name: String,
}

#[derive(Debug, Serialize)]
pub struct AuthResponse {
    pub token: String,
    pub user: UserProfile,
}

pub async fn register(
    State(state): State<AppState>,
    Json(req): Json<RegisterReq>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<serde_json::Value>)> {
    let username = req.username.trim().to_lowercase();
    if username.len() < 2 || req.password.len() < 4 {
        return Err(bad_request("Username (>=2 chars) and password (>=4 chars) required"));
    }

    let salt = SaltString::generate(&mut OsRng);
    let hash = Argon2::default()
        .hash_password(req.password.as_bytes(), &salt)
        .map_err(|_| bad_request("Password hashing failed"))?
        .to_string();

    let id = Uuid::new_v4();
    let display_name = req
        .display_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| req.username.trim().to_string());
    let now = Utc::now().to_rfc3339();

    let res = sqlx::query(
        "INSERT INTO users (id, username, display_name, password_hash, elo, streak, wins, losses, vacation_passes, completed_challenges, is_guest, created_at)
         VALUES (?, ?, ?, ?, 1000, 0, 0, 0, 0, 0, 0, ?)",
    )
    .bind(id.to_string())
    .bind(&username)
    .bind(&display_name)
    .bind(&hash)
    .bind(&now)
    .execute(&state.pool)
    .await;

    if res.is_err() {
        return Err((
            StatusCode::CONFLICT,
            Json(serde_json::json!({ "error": "Username already taken" })),
        ));
    }

    let token = create_token(id, &username, &state.jwt_secret)
        .map_err(|s| (s, Json(serde_json::json!({ "error": "Token generation failed" }))))?;

    Ok(Json(AuthResponse {
        token,
        user: UserProfile {
            id,
            username,
            display_name,
            elo: 1000,
            streak: 0,
            wins: 0,
            losses: 0,
            vacation_passes: 0,
            completed_challenges: 0,
            is_guest: false,
        },
    }))
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginReq>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<serde_json::Value>)> {
    let username = req.username.trim().to_lowercase();
    let row = sqlx::query(
        "SELECT id, username, display_name, password_hash, elo, streak, wins, losses, vacation_passes, completed_challenges, is_guest
         FROM users WHERE username = ?",
    )
    .bind(&username)
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| bad_request("Database error"))?
    .ok_or_else(|| unauthorized("Invalid credentials"))?;

    let hash_str: Option<String> = row.get("password_hash");
    let hash_str = hash_str.ok_or_else(|| unauthorized("Account uses guest login"))?;
    let parsed = PasswordHash::new(&hash_str).map_err(|_| unauthorized("Invalid password record"))?;
    Argon2::default()
        .verify_password(req.password.as_bytes(), &parsed)
        .map_err(|_| unauthorized("Invalid credentials"))?;

    let id = Uuid::parse_str(row.get::<String, _>("id").as_str()).unwrap_or_else(|_| Uuid::nil());
    let token = create_token(id, &username, &state.jwt_secret)
        .map_err(|s| (s, Json(serde_json::json!({ "error": "Token generation failed" }))))?;

    Ok(Json(AuthResponse {
        token,
        user: UserProfile {
            id,
            username: row.get("username"),
            display_name: row.get("display_name"),
            elo: row.get("elo"),
            streak: row.get("streak"),
            wins: row.get("wins"),
            losses: row.get("losses"),
            vacation_passes: row.get("vacation_passes"),
            completed_challenges: row.get("completed_challenges"),
            is_guest: row.get::<i64, _>("is_guest") != 0,
        },
    }))
}

pub async fn guest(
    State(state): State<AppState>,
    Json(req): Json<GuestReq>,
) -> Result<Json<AuthResponse>, (StatusCode, Json<serde_json::Value>)> {
    let clean = req.display_name.trim();
    if clean.len() < 2 {
        return Err(bad_request("Display name must be at least 2 characters"));
    }

    let id = Uuid::new_v4();
    let suffix = &id.to_string()[..4];
    let slug: String = clean
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_lowercase();
    let username = format!("{}_{}", if slug.is_empty() { "racer" } else { &slug }, suffix);
    let now = Utc::now().to_rfc3339();

    sqlx::query(
        "INSERT INTO users (id, username, display_name, password_hash, elo, streak, wins, losses, vacation_passes, completed_challenges, is_guest, created_at)
         VALUES (?, ?, ?, NULL, 1000, 0, 0, 0, 0, 0, 1, ?)",
    )
    .bind(id.to_string())
    .bind(&username)
    .bind(clean)
    .bind(&now)
    .execute(&state.pool)
    .await
    .map_err(|_| bad_request("Failed to create guest user"))?;

    let token = create_token(id, &username, &state.jwt_secret)
        .map_err(|s| (s, Json(serde_json::json!({ "error": "Token generation failed" }))))?;

    Ok(Json(AuthResponse {
        token,
        user: UserProfile {
            id,
            username,
            display_name: clean.to_string(),
            elo: 1000,
            streak: 0,
            wins: 0,
            losses: 0,
            vacation_passes: 0,
            completed_challenges: 0,
            is_guest: true,
        },
    }))
}

pub async fn me(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<UserProfile>, (StatusCode, Json<serde_json::Value>)> {
    let row = sqlx::query(
        "SELECT id, username, display_name, elo, streak, wins, losses, vacation_passes, completed_challenges, is_guest
         FROM users WHERE id = ?",
    )
    .bind(auth.user_id.to_string())
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| bad_request("Database error"))?
    .ok_or_else(|| unauthorized("User not found"))?;

    Ok(Json(UserProfile {
        id: auth.user_id,
        username: row.get("username"),
        display_name: row.get("display_name"),
        elo: row.get("elo"),
        streak: row.get("streak"),
        wins: row.get("wins"),
        losses: row.get("losses"),
        vacation_passes: row.get("vacation_passes"),
        completed_challenges: row.get("completed_challenges"),
        is_guest: row.get::<i64, _>("is_guest") != 0,
    }))
}
