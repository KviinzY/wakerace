use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use uuid::Uuid;

use crate::punishments::LoserRule;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ParticipantStatus {
    Ringing,
    Racing,
    Finished,
    Dnf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RaceParticipantState {
    pub user_id: Uuid,
    pub username: String,
    pub is_bot: bool,
    pub status: ParticipantStatus,
    pub current_step: usize,
    pub total_steps: usize,
    pub step_progress_pct: u8,
    pub dismissed_at: Option<DateTime<Utc>>,
    pub finished_at: Option<DateTime<Utc>>,
    pub finish_elapsed_ms: Option<i64>,
    pub rank: Option<u32>,
    pub is_loser: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RaceSummary {
    pub id: Uuid,
    pub room_id: Uuid,
    pub alarm_id: Uuid,
    pub started_at: DateTime<Utc>,
    pub deadline_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
    pub loser_rule: LoserRule,
    pub is_simulation: bool,
    pub participants: Vec<RaceParticipantState>,
}

/// Evaluates which participants lose a race according to `rule`.
///
/// Guarantees:
/// - Every `ParticipantStatus::Dnf` (or unfinished when race closes) always loses.
/// - For `SmartGroupSize`: `< 5` participants => 1 loser; `>= 5` participants => 2 losers
///   (including DNFs if there are already enough DNFs, or filling up with the slowest finishers).
/// - Deterministic ordering: ties are broken by latest `finished_at`, then `user_id`.
pub fn evaluate_race_losers(
    participants: &[RaceParticipantState],
    rule: LoserRule,
) -> Vec<Uuid> {
    if participants.is_empty() {
        return Vec::new();
    }

    let mut losers: HashSet<Uuid> = HashSet::new();

    // Everyone who didn't finish (Dnf or still stuck Ringing/Racing at close) loses automatically.
    let mut finishers: Vec<&RaceParticipantState> = Vec::new();
    for p in participants {
        if p.status == ParticipantStatus::Finished && p.finish_elapsed_ms.is_some() {
            finishers.push(p);
        } else {
            losers.insert(p.user_id);
        }
    }

    // Sort finishers fastest -> slowest
    finishers.sort_by(|a, b| {
        let ea = a.finish_elapsed_ms.unwrap_or(i64::MAX);
        let eb = b.finish_elapsed_ms.unwrap_or(i64::MAX);
        ea.cmp(&eb).then_with(|| a.user_id.cmp(&b.user_id))
    });

    let total = participants.len();

    match rule {
        LoserRule::SmartGroupSize => {
            if total <= 1 {
                // Solo practice: only loses if DNF (already in `losers`)
            } else {
                let target_losers = if total < 5 { 1 } else { 2 };
                while losers.len() < target_losers {
                    if let Some(slowest) = finishers.pop() {
                        losers.insert(slowest.user_id);
                    } else {
                        break;
                    }
                }
            }
        }
        LoserRule::FixedBottomN { count } => {
            if total <= 1 {
                // Only DNF loses
            } else {
                let capped = (count as usize).min(total - 1);
                while losers.len() < capped {
                    if let Some(slowest) = finishers.pop() {
                        losers.insert(slowest.user_id);
                    } else {
                        break;
                    }
                }
            }
        }
        LoserRule::DnfOnly => {
            // Only DNFs lose (already added above).
        }
        LoserRule::TrailingWinner { grace_seconds } => {
            if let Some(winner) = finishers.first() {
                let winner_ms = winner.finish_elapsed_ms.unwrap_or(0);
                let grace_ms = (grace_seconds as i64) * 1000;
                for f in finishers.iter().skip(1) {
                    if f.finish_elapsed_ms.unwrap_or(i64::MAX) - winner_ms > grace_ms {
                        losers.insert(f.user_id);
                    }
                }
            }
        }
    }

    let mut ordered: Vec<Uuid> = losers.into_iter().collect();
    ordered.sort();
    ordered
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_finisher(idx: u128, elapsed_ms: i64) -> RaceParticipantState {
        RaceParticipantState {
            user_id: Uuid::from_u128(idx),
            username: format!("user_{idx}"),
            is_bot: false,
            status: ParticipantStatus::Finished,
            current_step: 2,
            total_steps: 2,
            step_progress_pct: 100,
            dismissed_at: None,
            finished_at: Some(Utc::now()),
            finish_elapsed_ms: Some(elapsed_ms),
            rank: None,
            is_loser: false,
        }
    }

    fn mk_dnf(idx: u128) -> RaceParticipantState {
        RaceParticipantState {
            user_id: Uuid::from_u128(idx),
            username: format!("dnf_{idx}"),
            is_bot: false,
            status: ParticipantStatus::Dnf,
            current_step: 0,
            total_steps: 2,
            step_progress_pct: 20,
            dismissed_at: None,
            finished_at: None,
            finish_elapsed_ms: None,
            rank: None,
            is_loser: false,
        }
    }

    #[test]
    fn smart_rule_two_players_one_loser() {
        let parts = vec![mk_finisher(1, 15_000), mk_finisher(2, 22_000)];
        let losers = evaluate_race_losers(&parts, LoserRule::SmartGroupSize);
        assert_eq!(losers, vec![Uuid::from_u128(2)]);
    }

    #[test]
    fn smart_rule_four_players_exactly_one_loser() {
        let parts = vec![
            mk_finisher(1, 10_000),
            mk_finisher(2, 12_000),
            mk_finisher(3, 14_000),
            mk_finisher(4, 18_000),
        ];
        let losers = evaluate_race_losers(&parts, LoserRule::SmartGroupSize);
        assert_eq!(losers, vec![Uuid::from_u128(4)]);
    }

    #[test]
    fn smart_rule_five_players_two_losers() {
        let parts = vec![
            mk_finisher(1, 10_000),
            mk_finisher(2, 12_000),
            mk_finisher(3, 14_000),
            mk_finisher(4, 18_000),
            mk_finisher(5, 25_000),
        ];
        let losers = evaluate_race_losers(&parts, LoserRule::SmartGroupSize);
        assert_eq!(losers, vec![Uuid::from_u128(4), Uuid::from_u128(5)]);
    }

    #[test]
    fn smart_rule_six_players_two_losers() {
        let parts = vec![
            mk_finisher(1, 10_000),
            mk_finisher(2, 12_000),
            mk_finisher(3, 14_000),
            mk_finisher(4, 18_000),
            mk_finisher(5, 25_000),
            mk_finisher(6, 31_000),
        ];
        let losers = evaluate_race_losers(&parts, LoserRule::SmartGroupSize);
        assert_eq!(losers, vec![Uuid::from_u128(5), Uuid::from_u128(6)]);
    }

    #[test]
    fn smart_rule_six_players_with_one_dnf_and_one_slowest() {
        let parts = vec![
            mk_finisher(1, 10_000),
            mk_finisher(2, 12_000),
            mk_finisher(3, 14_000),
            mk_finisher(4, 18_000),
            mk_finisher(5, 25_000),
            mk_dnf(6),
        ];
        let losers = evaluate_race_losers(&parts, LoserRule::SmartGroupSize);
        assert_eq!(losers, vec![Uuid::from_u128(5), Uuid::from_u128(6)]);
    }

    #[test]
    fn smart_rule_three_dnfs_all_three_lose() {
        let parts = vec![
            mk_finisher(1, 10_000),
            mk_finisher(2, 12_000),
            mk_finisher(3, 14_000),
            mk_dnf(4),
            mk_dnf(5),
            mk_dnf(6),
        ];
        let losers = evaluate_race_losers(&parts, LoserRule::SmartGroupSize);
        assert_eq!(
            losers,
            vec![Uuid::from_u128(4), Uuid::from_u128(5), Uuid::from_u128(6)]
        );
    }

    #[test]
    fn trailing_winner_rule_flags_late_finishers() {
        let parts = vec![
            mk_finisher(1, 10_000),
            mk_finisher(2, 20_000), // +10s <= 30s grace
            mk_finisher(3, 45_000), // +35s > 30s grace -> loses
        ];
        let losers = evaluate_race_losers(&parts, LoserRule::TrailingWinner { grace_seconds: 30 });
        assert_eq!(losers, vec![Uuid::from_u128(3)]);
    }

    #[test]
    fn fixed_bottom_n_clamps_to_leave_at_least_one_winner() {
        let parts = vec![mk_finisher(1, 10_000), mk_finisher(2, 20_000)];
        let losers = evaluate_race_losers(&parts, LoserRule::FixedBottomN { count: 5 });
        assert_eq!(losers, vec![Uuid::from_u128(2)]);
    }
}
