use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::missions::MissionStep;
use crate::punishments::PunishmentConfig;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FriendRequestStatus {
    Pending,
    Accepted,
    Declined,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FriendChallengeKind {
    MandatoryDaily,
    CustomOffer,
    LiveDuel,
    UnoReverse,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FriendChallengeStatus {
    PendingOffer,
    CounterOffered,
    Active,
    Completed,
    Failed,
    Declined,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FriendChallenge {
    pub id: Uuid,
    pub sender_id: Uuid,
    pub sender_name: String,
    pub recipient_id: Uuid,
    pub recipient_name: String,
    pub kind: FriendChallengeKind,
    pub status: FriendChallengeStatus,
    pub turn_user_id: Uuid,
    pub mission: MissionStep,
    pub punishment: PunishmentConfig,
    pub deadline_minutes: u32,
    pub created_at: DateTime<Utc>,
    pub accepted_at: Option<DateTime<Utc>>,
    pub expires_at: Option<DateTime<Utc>>,
    pub completed_at: Option<DateTime<Utc>>,
    pub sender_elapsed_ms: Option<i64>,
    pub recipient_elapsed_ms: Option<i64>,
    pub sender_failed: bool,
    pub recipient_failed: bool,
    pub winner_id: Option<Uuid>,
    pub reverse_available: bool,
    pub reverse_used: bool,
    pub parent_challenge_id: Option<Uuid>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct FriendH2HStats {
    pub sent_completed: u32,
    pub sent_failed: u32,
    pub received_completed: u32,
    pub received_failed: u32,
    pub duels_won: u32,
    pub duels_lost: u32,
    pub friend_dodged: u32,
    pub you_dodged: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FriendInfo {
    pub user_id: Uuid,
    pub username: String,
    pub display_name: String,
    pub friend_code: String,
    pub elo: i32,
    pub streak: u32,
    pub mutual_streak: u32,
    pub active_start_hour: u8,
    pub active_end_hour: u8,
    pub today_reps: u32,
    pub total_reps: u32,
    pub weekly_points: u32,
    pub h2h: FriendH2HStats,
    pub mandatory_sent_today: bool,
    pub offers_sent_today: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FriendRequestItem {
    pub id: Uuid,
    pub from_user_id: Uuid,
    pub from_username: String,
    pub from_display_name: String,
    pub from_friend_code: String,
    pub to_user_id: Uuid,
    pub to_username: String,
    pub to_display_name: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivityFeedItem {
    pub id: Uuid,
    pub user_id: Uuid,
    pub username: String,
    pub display_name: String,
    pub kind: String,
    pub summary: String,
    pub reps_count: u32,
    pub hype_count: u32,
    pub roast_count: u32,
    pub my_reaction: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WeeklyLeaderboardEntry {
    pub user_id: Uuid,
    pub username: String,
    pub display_name: String,
    pub is_me: bool,
    pub weekly_points: u32,
    pub weekly_reps: u32,
    pub streak: u32,
    pub duels_won: u32,
    pub rank: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FriendsHubResponse {
    pub my_friend_code: String,
    pub active_start_hour: u8,
    pub active_end_hour: u8,
    pub tz_offset_minutes: i32,
    pub friends: Vec<FriendInfo>,
    pub incoming_requests: Vec<FriendRequestItem>,
    pub outgoing_requests: Vec<FriendRequestItem>,
    pub challenges: Vec<FriendChallenge>,
    pub feed: Vec<ActivityFeedItem>,
    pub weekly_leaderboard: Vec<WeeklyLeaderboardEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateActiveHoursReq {
    pub active_start_hour: u8,
    pub active_end_hour: u8,
    pub tz_offset_minutes: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncStatsReq {
    pub date_key: String,
    pub today_reps: u32,
    pub total_reps: u32,
    pub weekly_reps: u32,
    pub weekly_points: u32,
    pub alarms_completed: u32,
    pub duels_won: u32,
    pub event_summary: Option<String>,
    pub event_kind: Option<String>,
    pub event_reps: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SendFriendRequestReq {
    pub identifier: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RespondFriendRequestReq {
    pub action: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateFriendChallengeReq {
    pub recipient_id: Uuid,
    pub kind: FriendChallengeKind,
    pub mission: MissionStep,
    pub punishment: PunishmentConfig,
    pub deadline_minutes: u32,
    pub parent_challenge_id: Option<Uuid>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RespondFriendChallengeReq {
    pub action: String,
    pub mission: Option<MissionStep>,
    pub punishment: Option<PunishmentConfig>,
    pub deadline_minutes: Option<u32>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompleteFriendChallengeReq {
    pub elapsed_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReactFeedReq {
    pub reaction: String,
}
