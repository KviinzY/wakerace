use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::missions::MissionConfig;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum LoserRule {
    /// < 5 participants => last 1 person loses; >= 5 participants => last 2 people lose (plus all DNFs).
    #[default]
    SmartGroupSize,
    /// Bottom N finishers lose (plus all DNFs).
    FixedBottomN { count: u32 },
    /// Only players who fail to finish before the race deadline lose.
    DnfOnly,
    /// Anyone finishing more than `grace_seconds` after 1st place (or DNF) loses.
    TrailingWinner { grace_seconds: u32 },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BlockedAppSpec {
    pub display_name: String,
    pub android_package: String,
    pub ios_bundle_id: String,
    pub category: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum BlockDurationMode {
    Minutes { minutes: u32 },
    Hours { hours: u32 },
    UntilEndOfDay,
    UntilRedemption,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum PunishmentConfig {
    PhoneLockdown {
        duration_minutes: u32,
        allow_emergency_calls: bool,
        redemption: Option<MissionConfig>,
    },
    AppBlock {
        apps: Vec<BlockedAppSpec>,
        duration_mode: BlockDurationMode,
        redemption: Option<MissionConfig>,
    },
    WakeUpTax {
        amount_label: String,
    },
    ColdShowerProof,
    ExtraAlarmPenalty {
        minutes_earlier: u32,
    },
    PublicRoastMessage {
        message: String,
    },
    ShameBadge {
        title: String,
        duration_hours: u32,
    },
    MandatorySelfie,
    RoomDareDebt {
        description: String,
    },
    TomorrowSabotage {
        assigned_by: Option<String>,
        mission: Option<MissionConfig>,
    },
    PointsPenalty {
        elo_loss: i32,
        break_streak: bool,
    },
}

impl PunishmentConfig {
    pub fn duration_minutes_bound(&self) -> Option<u32> {
        match self {
            PunishmentConfig::PhoneLockdown {
                duration_minutes, ..
            } => Some(*duration_minutes),
            PunishmentConfig::AppBlock { duration_mode, .. } => match duration_mode {
                BlockDurationMode::Minutes { minutes } => Some(*minutes),
                BlockDurationMode::Hours { hours } => Some(hours.saturating_mul(60)),
                BlockDurationMode::UntilEndOfDay | BlockDurationMode::UntilRedemption => None,
            },
            _ => None,
        }
    }

    pub fn is_allowed_for_mandatory_friend(&self) -> bool {
        match self {
            PunishmentConfig::PhoneLockdown {
                duration_minutes, ..
            } => (1..=30).contains(duration_minutes),
            PunishmentConfig::AppBlock {
                apps,
                duration_mode: BlockDurationMode::Minutes { minutes },
                ..
            } => !apps.is_empty() && (1..=30).contains(minutes),
            _ => false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PunishmentStatus {
    Active,
    Redeemed,
    Expired,
    PeerApproved,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivePunishment {
    pub id: Uuid,
    pub room_id: Uuid,
    pub race_id: Uuid,
    pub user_id: Uuid,
    pub username: String,
    pub config: PunishmentConfig,
    pub status: PunishmentStatus,
    pub created_at: DateTime<Utc>,
    pub expires_at: Option<DateTime<Utc>>,
    pub resolved_at: Option<DateTime<Utc>>,
}
