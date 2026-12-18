export type PoseExerciseKind =
  | 'pushups'
  | 'chair_dips'
  | 'squats'
  | 'situps'
  | 'jumping_jacks'
  | 'plank_seconds'
  | 'high_knees'
  | 'lunges'
  | 'burpees'
  | 'wall_sit_seconds';

export type PhotoPreset =
  | 'made_bed'
  | 'bathroom_sink'
  | 'glass_of_water'
  | 'brush_teeth'
  | 'outside_sky'
  | 'custom';

export type VerificationMode = 'ai_only' | 'peer_only' | 'ai_with_peer_fallback';

export type AudioChallengeMode =
  | 'hairdryer_noise'
  | 'running_water'
  | 'scream_peak'
  | 'clap_count'
  | 'voice_phrase';

export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'brutal';
export type TypingPhrasePack = 'motivational' | 'savage_roast' | 'custom';

export type MissionConfig =
  | { type: 'pose_exercise'; exercise: PoseExerciseKind; target: number }
  | {
      type: 'photo_proof';
      preset: PhotoPreset;
      custom_prompt?: string | null;
      verification: VerificationMode;
    }
  | {
      type: 'audio_challenge';
      mode: AudioChallengeMode;
      duration_secs: number;
      target_count?: number | null;
      phrase?: string | null;
    }
  | { type: 'barcode_scan'; expected_code?: string | null; label: string }
  | { type: 'shake_phone'; target_shakes: number; intensity: DifficultyLevel }
  | { type: 'step_walk'; target_steps: number }
  | { type: 'gps_move'; min_meters: number }
  | { type: 'light_sensor'; min_lux: number; duration_secs: number }
  | { type: 'math_sprint'; count: number; difficulty: DifficultyLevel }
  | { type: 'memory_grid'; rounds: number; grid_size: number }
  | { type: 'typing_race'; phrase_pack: TypingPhrasePack; custom_text?: string | null }
  | { type: 'stroop_reflex'; target_correct: number };

export interface MissionStep {
  id: string;
  config: MissionConfig;
}

export function newUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export type LoserRule =
  | { type: 'smart_group_size' }
  | { type: 'fixed_bottom_n'; count: number }
  | { type: 'dnf_only' }
  | { type: 'trailing_winner'; grace_seconds: number };

export interface BlockedAppSpec {
  display_name: string;
  android_package: string;
  ios_bundle_id: string;
  category: string;
}

export type BlockDurationMode =
  | { mode: 'minutes'; minutes: number }
  | { mode: 'hours'; hours: number }
  | { mode: 'until_end_of_day' }
  | { mode: 'until_redemption' };

export type PunishmentConfig =
  | {
      type: 'phone_lockdown';
      duration_minutes: number;
      allow_emergency_calls: boolean;
      redemption?: MissionConfig | null;
    }
  | {
      type: 'app_block';
      apps: BlockedAppSpec[];
      duration_mode: BlockDurationMode;
      redemption?: MissionConfig | null;
    }
  | { type: 'wake_up_tax'; amount_label: string }
  | { type: 'cold_shower_proof' }
  | { type: 'extra_alarm_penalty'; minutes_earlier: number }
  | { type: 'public_roast_message'; message: string }
  | { type: 'shame_badge'; title: string; duration_hours: number }
  | { type: 'mandatory_selfie' }
  | { type: 'room_dare_debt'; description: string }
  | {
      type: 'tomorrow_sabotage';
      assigned_by?: string | null;
      mission?: MissionConfig | null;
    }
  | { type: 'points_penalty'; elo_loss: number; break_streak: boolean };

export type PunishmentStatus = 'active' | 'redeemed' | 'expired' | 'peer_approved';

export interface ActivePunishment {
  id: string;
  room_id: string;
  race_id: string;
  user_id: string;
  username: string;
  config: PunishmentConfig;
  status: PunishmentStatus;
  created_at: string;
  expires_at?: string | null;
  resolved_at?: string | null;
}

export type TimezoneMode = 'synced_utc' | 'local_time';
export type AlarmSound =
  | 'apple_radar'
  | 'apple_radial'
  | 'apple_reflection'
  | 'samsung_homecoming'
  | 'samsung_bixby'
  | 'samsung_morning_flower'
  | 'classic_bell'
  | 'air_horn'
  | 'hairdryer_roar';

export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  elo: number;
  streak: number;
  wins: number;
  losses: number;
  vacation_passes: number;
  completed_challenges: number;
  is_guest: boolean;
  friend_code?: string;
  active_start_hour?: number;
  active_end_hour?: number;
  tz_offset_minutes?: number;
}

export interface RoomSummary {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
  max_members: number;
  member_count: number;
  alarm_count: number;
  created_at: string;
}

export interface RoomMember {
  user_id: string;
  username: string;
  display_name: string;
  role: string;
  elo: number;
  streak: number;
  wins: number;
  losses: number;
  shame_badge?: string | null;
}

export interface SharedAlarm {
  id: string;
  room_id: string;
  title: string;
  hour: number;
  minute: number;
  repeat_days: number[];
  timezone_mode: TimezoneMode;
  enabled: boolean;
  sound: AlarmSound;
  system_ringtone_uri?: string | null;
  system_ringtone_title?: string | null;
  is_local_solo?: boolean;
  fade_in_secs: number;
  lock_window_minutes: number;
  race_timeout_minutes: number;
  wake_up_check_minutes?: number | null;
  missions: MissionStep[];
  loser_rule: LoserRule;
  punishments: PunishmentConfig[];
  created_at: string;
}

export type DailyDropMode = 'random_one' | 'all_missions';

export interface DailyDropsConfig {
  enabled: boolean;
  drops_per_day: number;
  window_start_hour: number;
  window_end_hour: number;
  active_days: number[];
  mode: DailyDropMode;
  deadline_minutes: number;
  missions: MissionStep[];
  punishments: PunishmentConfig[];
  sound: AlarmSound;
  system_ringtone_uri?: string | null;
  system_ringtone_title?: string | null;
}

export interface ScheduledDailyDrop {
  id: string;
  date_key: string;
  trigger_at_ms: number;
  hour: number;
  minute: number;
  missions: MissionStep[];
  triggered: boolean;
}

export interface RoomDetail {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
  max_members: number;
  created_at: string;
  weekly_pot_points: number;
  weekend_free_votes: string[];
  members: RoomMember[];
  alarms: SharedAlarm[];
  active_punishments: ActivePunishment[];
}

export type ParticipantStatus = 'ringing' | 'racing' | 'finished' | 'dnf';

export interface RaceParticipantState {
  user_id: string;
  username: string;
  is_bot: boolean;
  status: ParticipantStatus;
  current_step: number;
  total_steps: number;
  step_progress_pct: number;
  dismissed_at?: string | null;
  finished_at?: string | null;
  finish_elapsed_ms?: number | null;
  rank?: number | null;
  is_loser: boolean;
}

export interface RaceSummary {
  id: string;
  room_id: string;
  alarm_id: string;
  started_at: string;
  deadline_at: string;
  finished_at?: string | null;
  loser_rule: LoserRule;
  is_simulation: boolean;
  participants: RaceParticipantState[];
}

export interface PhotoProofSubmission {
  id: string;
  race_id: string;
  room_id: string;
  user_id: string;
  username: string;
  step_index: number;
  prompt: string;
  image_base64: string;
  status: 'pending_peer' | 'approved' | 'rejected';
  ai_reason?: string | null;
  approvals: number;
  rejections: number;
  created_at: string;
}

export interface RoomChatMessage {
  id: string;
  room_id: string;
  user_id?: string | null;
  username: string;
  kind: string;
  body: string;
  created_at: string;
}

export type FriendChallengeKind = 'mandatory_daily' | 'custom_offer' | 'live_duel' | 'uno_reverse';
export type FriendChallengeStatus =
  | 'pending_offer'
  | 'counter_offered'
  | 'active'
  | 'completed'
  | 'failed'
  | 'declined';

export interface FriendChallenge {
  id: string;
  sender_id: string;
  sender_name: string;
  recipient_id: string;
  recipient_name: string;
  kind: FriendChallengeKind;
  status: FriendChallengeStatus;
  turn_user_id: string;
  mission: MissionStep;
  punishment: PunishmentConfig;
  deadline_minutes: number;
  created_at: string;
  accepted_at?: string | null;
  expires_at?: string | null;
  completed_at?: string | null;
  sender_elapsed_ms?: number | null;
  recipient_elapsed_ms?: number | null;
  sender_failed: boolean;
  recipient_failed: boolean;
  winner_id?: string | null;
  reverse_available: boolean;
  reverse_used: boolean;
  parent_challenge_id?: string | null;
  note?: string | null;
}

export interface FriendH2HStats {
  sent_completed: number;
  sent_failed: number;
  received_completed: number;
  received_failed: number;
  duels_won: number;
  duels_lost: number;
  friend_dodged: number;
  you_dodged: number;
}

export interface FriendInfo {
  user_id: string;
  username: string;
  display_name: string;
  friend_code: string;
  elo: number;
  streak: number;
  mutual_streak: number;
  active_start_hour: number;
  active_end_hour: number;
  today_reps: number;
  total_reps: number;
  weekly_points: number;
  h2h: FriendH2HStats;
  mandatory_sent_today: boolean;
  offers_sent_today: number;
}

export interface FriendRequestItem {
  id: string;
  from_user_id: string;
  from_username: string;
  from_display_name: string;
  from_friend_code: string;
  to_user_id: string;
  to_username: string;
  to_display_name: string;
  created_at: string;
}

export interface ActivityFeedItem {
  id: string;
  user_id: string;
  username: string;
  display_name: string;
  kind: string;
  summary: string;
  reps_count: number;
  hype_count: number;
  roast_count: number;
  my_reaction?: 'hype' | 'roast' | string | null;
  created_at: string;
}

export interface WeeklyLeaderboardEntry {
  user_id: string;
  username: string;
  display_name: string;
  is_me: boolean;
  weekly_points: number;
  weekly_reps: number;
  streak: number;
  duels_won: number;
  rank: number;
}

export interface FriendsHubResponse {
  my_friend_code: string;
  active_start_hour: number;
  active_end_hour: number;
  tz_offset_minutes: number;
  friends: FriendInfo[];
  incoming_requests: FriendRequestItem[];
  outgoing_requests: FriendRequestItem[];
  challenges: FriendChallenge[];
  feed: ActivityFeedItem[];
  weekly_leaderboard: WeeklyLeaderboardEntry[];
}

export type ServerEvent =
  | { type: 'connected'; user_id: string }
  | { type: 'pong' }
  | { type: 'race_started'; race: RaceSummary }
  | { type: 'race_updated'; race: RaceSummary }
  | { type: 'photo_proof_submitted'; proof: PhotoProofSubmission }
  | {
      type: 'photo_proof_resolved';
      proof_id: string;
      race_id: string;
      user_id: string;
      step_index: number;
      approved: boolean;
      reason?: string | null;
    }
  | { type: 'race_finished'; race: RaceSummary; loser_ids: string[] }
  | { type: 'punishment_issued'; punishment: ActivePunishment }
  | { type: 'punishment_lifted'; punishment_id: string; user_id: string; room_id: string }
  | { type: 'room_chat_message'; message: RoomChatMessage }
  | { type: 'room_updated'; room_id: string }
  | { type: 'friend_request_received'; to_user_id: string; request: FriendRequestItem }
  | { type: 'friend_challenge_updated'; challenge: FriendChallenge }
  | { type: 'activity_feed_updated'; item: ActivityFeedItem };
