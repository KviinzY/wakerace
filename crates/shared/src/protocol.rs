use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::friends::{ActivityFeedItem, FriendChallenge, FriendRequestItem};
use crate::models::{PhotoProofSubmission, RoomChatMessage};
use crate::punishments::ActivePunishment;
use crate::race::RaceSummary;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientEvent {
    SubscribeRoom { room_id: Uuid },
    UnsubscribeRoom { room_id: Uuid },
    Ping,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerEvent {
    Connected {
        user_id: Uuid,
    },
    Pong,
    RaceStarted {
        race: RaceSummary,
    },
    RaceUpdated {
        race: RaceSummary,
    },
    PhotoProofSubmitted {
        proof: PhotoProofSubmission,
    },
    PhotoProofResolved {
        proof_id: Uuid,
        race_id: Uuid,
        user_id: Uuid,
        step_index: usize,
        approved: bool,
        reason: Option<String>,
    },
    RaceFinished {
        race: RaceSummary,
        loser_ids: Vec<Uuid>,
    },
    PunishmentIssued {
        punishment: ActivePunishment,
    },
    PunishmentLifted {
        punishment_id: Uuid,
        user_id: Uuid,
        room_id: Uuid,
    },
    RoomChatMessage {
        message: RoomChatMessage,
    },
    RoomUpdated {
        room_id: Uuid,
    },
    FriendRequestReceived {
        to_user_id: Uuid,
        request: FriendRequestItem,
    },
    FriendChallengeUpdated {
        challenge: FriendChallenge,
    },
    ActivityFeedUpdated {
        item: ActivityFeedItem,
    },
}
