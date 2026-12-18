import {
  ActivePunishment,
  AlarmSound,
  FriendChallenge,
  FriendChallengeKind,
  FriendRequestItem,
  FriendsHubResponse,
  LoserRule,
  MissionConfig,
  MissionStep,
  PhotoProofSubmission,
  PunishmentConfig,
  RaceSummary,
  RoomChatMessage,
  RoomDetail,
  RoomSummary,
  SharedAlarm,
  TimezoneMode,
  UserProfile,
} from './types';

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface CreateAlarmPayload {
  title: string;
  hour: number;
  minute: number;
  repeat_days: number[];
  timezone_mode: TimezoneMode;
  sound: AlarmSound;
  fade_in_secs: number;
  lock_window_minutes: number;
  race_timeout_minutes: number;
  wake_up_check_minutes?: number | null;
  missions: MissionStep[];
  loser_rule: LoserRule;
  punishments: PunishmentConfig[];
}

export class ApiClient {
  constructor(
    public baseUrl: string,
    public token: string | null = null
  ) {}

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }
    const cleanBase = this.baseUrl.replace(/\/+$/, '');
    const resp = await fetch(`${cleanBase}${path}`, { ...init, headers });
    const text = await resp.text();
    let data: any = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { error: text };
      }
    }
    if (!resp.ok) {
      throw new Error(data?.error || `HTTP ${resp.status}`);
    }
    return data as T;
  }

  health() {
    return this.req<{ ok: boolean; gemini_enabled: boolean }>('/api/health');
  }

  guestLogin(display_name: string) {
    return this.req<AuthResponse>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ display_name }),
    });
  }

  register(username: string, display_name: string, password: string) {
    return this.req<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, display_name, password }),
    });
  }

  login(username: string, password: string) {
    return this.req<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  }

  me() {
    return this.req<UserProfile>('/api/auth/me');
  }

  listRooms() {
    return this.req<RoomSummary[]>('/api/rooms');
  }

  createRoom(name: string, max_members = 20) {
    return this.req<RoomDetail>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ name, max_members }),
    });
  }

  joinRoom(invite_code: string) {
    return this.req<RoomDetail>('/api/rooms/join', {
      method: 'POST',
      body: JSON.stringify({ invite_code }),
    });
  }

  getRoom(roomId: string) {
    return this.req<RoomDetail>(`/api/rooms/${roomId}`);
  }

  leaveRoom(roomId: string) {
    return this.req<{ left: boolean }>(`/api/rooms/${roomId}/leave`, {
      method: 'POST',
    });
  }

  toggleWeekendVote(roomId: string) {
    return this.req<RoomDetail>(`/api/rooms/${roomId}/weekend-vote`, {
      method: 'POST',
    });
  }

  useJokerPass(roomId: string) {
    return this.req<{ remaining_passes: number }>(`/api/rooms/${roomId}/joker`, {
      method: 'POST',
    });
  }

  createAlarm(roomId: string, payload: CreateAlarmPayload) {
    return this.req<SharedAlarm>(`/api/rooms/${roomId}/alarms`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  toggleAlarm(roomId: string, alarmId: string, enabled: boolean) {
    return this.req<{ enabled: boolean }>(`/api/rooms/${roomId}/alarms/${alarmId}/toggle`, {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    });
  }

  deleteAlarm(roomId: string, alarmId: string) {
    return this.req<{ deleted: boolean }>(`/api/rooms/${roomId}/alarms/${alarmId}`, {
      method: 'DELETE',
    });
  }

  startRace(roomId: string, alarmId: string) {
    return this.req<RaceSummary>(`/api/rooms/${roomId}/alarms/${alarmId}/start-race`, {
      method: 'POST',
    });
  }

  simulateRace(roomId: string, alarm_id: string, bot_count = 5, bot_speed_secs = 16) {
    return this.req<RaceSummary>(`/api/rooms/${roomId}/simulate-race`, {
      method: 'POST',
      body: JSON.stringify({ alarm_id, bot_count, bot_speed_secs }),
    });
  }

  getRace(raceId: string) {
    return this.req<RaceSummary>(`/api/races/${raceId}`);
  }

  dismissAlarm(raceId: string) {
    return this.req<RaceSummary>(`/api/races/${raceId}/dismiss`, { method: 'POST' });
  }

  reportProgress(raceId: string, current_step: number, step_progress_pct: number) {
    return this.req<RaceSummary>(`/api/races/${raceId}/progress`, {
      method: 'POST',
      body: JSON.stringify({ current_step, step_progress_pct }),
    });
  }

  completeRace(raceId: string) {
    return this.req<RaceSummary>(`/api/races/${raceId}/complete`, { method: 'POST' });
  }

  forfeitRace(raceId: string) {
    return this.req<RaceSummary>(`/api/races/${raceId}/forfeit`, { method: 'POST' });
  }

  submitPhotoProof(
    raceId: string,
    step_index: number,
    image_base64: string,
    mime_type = 'image/jpeg',
    clientAi?: { label: string; confidence: number }
  ) {
    return this.req<{ proof: PhotoProofSubmission; auto_resolved: boolean }>(
      `/api/races/${raceId}/photo-proof`,
      {
        method: 'POST',
        body: JSON.stringify({
          step_index,
          image_base64,
          mime_type,
          ...(clientAi
            ? { client_ai_label: clientAi.label, client_ai_confidence: clientAi.confidence }
            : {}),
        }),
      }
    );
  }

  votePhotoProof(raceId: string, proofId: string, approved: boolean) {
    return this.req<PhotoProofSubmission>(`/api/races/${raceId}/photo-proof/${proofId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ approved }),
    });
  }

  listMessages(roomId: string) {
    return this.req<RoomChatMessage[]>(`/api/rooms/${roomId}/messages`);
  }

  postMessage(roomId: string, body: string) {
    return this.req<RoomChatMessage>(`/api/rooms/${roomId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body, kind: 'chat' }),
    });
  }

  getActivePunishments() {
    return this.req<ActivePunishment[]>('/api/punishments/active');
  }

  redeemPunishment(punishmentId: string) {
    return this.req<ActivePunishment>(`/api/punishments/${punishmentId}/redeem`, {
      method: 'POST',
    });
  }

  approveDarePunishment(punishmentId: string) {
    return this.req<ActivePunishment>(`/api/punishments/${punishmentId}/approve-dare`, {
      method: 'POST',
    });
  }

  assignSabotage(punishmentId: string, mission: MissionConfig) {
    return this.req<ActivePunishment>(`/api/punishments/${punishmentId}/sabotage`, {
      method: 'POST',
      body: JSON.stringify({ mission }),
    });
  }

  updateActiveHours(active_start_hour: number, active_end_hour: number, tz_offset_minutes: number) {
    return this.req<{
      active_start_hour: number;
      active_end_hour: number;
      tz_offset_minutes: number;
    }>('/api/profile/active-hours', {
      method: 'PUT',
      body: JSON.stringify({ active_start_hour, active_end_hour, tz_offset_minutes }),
    });
  }

  syncStats(payload: {
    date_key: string;
    today_reps: number;
    total_reps: number;
    weekly_reps: number;
    weekly_points: number;
    alarms_completed: number;
    duels_won: number;
    event_summary?: string;
    event_kind?: string;
    event_reps?: number;
  }) {
    return this.req<{ ok: boolean }>('/api/stats/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getFriendsHub() {
    return this.req<FriendsHubResponse>('/api/friends/hub');
  }

  sendFriendRequest(identifier: string) {
    return this.req<FriendRequestItem>('/api/friends/request', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    });
  }

  respondFriendRequest(requestId: string, action: 'accept' | 'decline') {
    return this.req<{ ok: boolean; status: string }>(`/api/friends/requests/${requestId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  }

  removeFriend(friendUserId: string) {
    return this.req<{ ok: boolean }>(`/api/friends/${friendUserId}`, {
      method: 'DELETE',
    });
  }

  createFriendChallenge(payload: {
    recipient_id: string;
    kind: FriendChallengeKind;
    mission: MissionStep;
    punishment: PunishmentConfig;
    deadline_minutes: number;
    parent_challenge_id?: string | null;
    note?: string | null;
  }) {
    return this.req<FriendChallenge>('/api/friends/challenges', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  respondFriendChallenge(
    challengeId: string,
    action: 'accept' | 'decline' | 'counter',
    counter?: {
      mission?: MissionStep;
      punishment?: PunishmentConfig;
      deadline_minutes?: number;
      note?: string | null;
    }
  ) {
    return this.req<FriendChallenge>(`/api/friends/challenges/${challengeId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action, ...counter }),
    });
  }

  completeFriendChallenge(challengeId: string, elapsed_ms: number) {
    return this.req<FriendChallenge>(`/api/friends/challenges/${challengeId}/complete`, {
      method: 'POST',
      body: JSON.stringify({ elapsed_ms }),
    });
  }

  failFriendChallenge(challengeId: string) {
    return this.req<FriendChallenge>(`/api/friends/challenges/${challengeId}/fail`, {
      method: 'POST',
    });
  }

  reactFeedItem(activityId: string, reaction: 'hype' | 'roast') {
    return this.req<{ hype_count: number; roast_count: number }>(
      `/api/friends/feed/${activityId}/react`,
      {
        method: 'POST',
        body: JSON.stringify({ reaction }),
      }
    );
  }
}
