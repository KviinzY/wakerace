use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::missions::MissionStep;
use crate::punishments::{ActivePunishment, LoserRule, PunishmentConfig};

fn default_active_start_hour() -> u8 {
    8
}

fn default_active_end_hour() -> u8 {
    22
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserProfile {
    pub id: Uuid,
    pub username: String,
    pub display_name: String,
    pub elo: i32,
    pub streak: i32,
    pub wins: i32,
    pub losses: i32,
    pub vacation_passes: i32,
    pub completed_challenges: i32,
    pub is_guest: bool,
    #[serde(default)]
    pub friend_code: String,
    #[serde(default = "default_active_start_hour")]
    pub active_start_hour: u8,
    #[serde(default = "default_active_end_hour")]
    pub active_end_hour: u8,
    #[serde(default)]
    pub tz_offset_minutes: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TimezoneMode {
    #[default]
    SyncedUtc,
    LocalTime,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AlarmSound {
    #[default]
    AppleRadar,
    AppleRadial,
    AppleReflection,
    SamsungHomecoming,
    SamsungBixby,
    SamsungMorningFlower,
    ClassicBell,
    AirHorn,
    HairdryerRoar,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedAlarm {
    pub id: Uuid,
    pub room_id: Uuid,
    pub title: String,
    pub hour: u8,
    pub minute: u8,
    pub repeat_days: Vec<u8>,
    pub timezone_mode: TimezoneMode,
    pub enabled: bool,
    pub sound: AlarmSound,
    pub fade_in_secs: u16,
    pub lock_window_minutes: u16,
    pub race_timeout_minutes: u16,
    pub wake_up_check_minutes: Option<u16>,
    pub missions: Vec<MissionStep>,
    pub loser_rule: LoserRule,
    pub punishments: Vec<PunishmentConfig>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomMember {
    pub user_id: Uuid,
    pub username: String,
    pub display_name: String,
    pub role: String,
    pub elo: i32,
    pub streak: i32,
    pub wins: i32,
    pub losses: i32,
    pub shame_badge: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomSummary {
    pub id: Uuid,
    pub name: String,
    pub invite_code: String,
    pub owner_id: Uuid,
    pub max_members: u32,
    pub member_count: usize,
    pub alarm_count: usize,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomDetail {
    pub id: Uuid,
    pub name: String,
    pub invite_code: String,
    pub owner_id: Uuid,
    pub max_members: u32,
    pub created_at: DateTime<Utc>,
    pub weekly_pot_points: i32,
    pub weekend_free_votes: Vec<Uuid>,
    pub members: Vec<RoomMember>,
    pub alarms: Vec<SharedAlarm>,
    pub active_punishments: Vec<ActivePunishment>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PhotoProofStatus {
    PendingPeer,
    Approved,
    Rejected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PhotoProofSubmission {
    pub id: Uuid,
    pub race_id: Uuid,
    pub room_id: Uuid,
    pub user_id: Uuid,
    pub username: String,
    pub step_index: usize,
    pub prompt: String,
    pub image_base64: String,
    pub status: PhotoProofStatus,
    pub ai_reason: Option<String>,
    pub approvals: u32,
    pub rejections: u32,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomChatMessage {
    pub id: Uuid,
    pub room_id: Uuid,
    pub user_id: Option<Uuid>,
    pub username: String,
    pub kind: String,
    pub body: String,
    pub created_at: DateTime<Utc>,
}
