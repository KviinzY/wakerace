import { TranslationDict } from '../i18n/en';
import { MissionConfig, PunishmentConfig } from './types';

export function formatMissionLabel(m: MissionConfig, t: TranslationDict): string {
  switch (m.type) {
    case 'pose_exercise': {
      const nameMap: Record<typeof m.exercise, string> = {
        pushups: t.missions.pose_pushups,
        chair_dips: t.missions.pose_chair_dips,
        squats: t.missions.pose_squats,
        situps: t.missions.pose_situps,
        jumping_jacks: t.missions.pose_jumping_jacks,
        plank_seconds: t.missions.pose_plank_seconds,
        high_knees: t.missions.pose_high_knees,
        lunges: t.missions.pose_lunges,
        burpees: t.missions.pose_burpees,
        wall_sit_seconds: t.missions.pose_wall_sit_seconds,
      };
      const isTimed = m.exercise === 'plank_seconds' || m.exercise === 'wall_sit_seconds';
      return `${nameMap[m.exercise]} (${m.target}${isTimed ? 's' : 'x'})`;
    }
    case 'photo_proof':
      if (m.preset === 'made_bed') return t.missions.photo_made_bed;
      if (m.preset === 'brush_teeth') return t.missions.photo_brush_teeth;
      if (m.preset === 'glass_of_water') return t.missions.photo_glass_of_water;
      if (m.preset === 'bathroom_sink') return t.missions.photo_bathroom_sink;
      if (m.preset === 'outside_sky') return t.missions.photo_outside_sky;
      return `${t.missions.photo_custom}${m.custom_prompt ? `: ${m.custom_prompt}` : ''}`;
    case 'audio_challenge':
      if (m.mode === 'hairdryer_noise') return `${t.missions.audio_hairdryer_noise} (${m.duration_secs}s)`;
      if (m.mode === 'running_water') return `${t.missions.audio_running_water} (${m.duration_secs}s)`;
      if (m.mode === 'scream_peak') return t.missions.audio_scream_peak;
      if (m.mode === 'clap_count') return `${t.missions.audio_clap_count} (${m.target_count ?? 8}x)`;
      return t.missions.audio_voice_phrase;
    case 'light_sensor':
      return `${t.missions.light_sensor} (${m.duration_secs}s)`;
    case 'barcode_scan':
      return `${t.missions.barcode_scan}: ${m.label}`;
    case 'shake_phone':
      return `${t.missions.shake_phone} (${m.target_shakes}x)`;
    case 'step_walk':
      return `${t.missions.step_walk} (${m.target_steps})`;
    case 'gps_move':
      return `${t.missions.gps_move} (${m.min_meters}m)`;
    case 'math_sprint':
      return `${t.missions.math_sprint} (${m.count}x · ${m.difficulty})`;
    case 'memory_grid':
      return `${t.missions.memory_grid} (${m.rounds}x)`;
    case 'typing_race':
      return t.missions.typing_race;
    case 'stroop_reflex':
      return `${t.missions.stroop_reflex} (${m.target_correct}x)`;
  }
}

export function formatPunishmentSummary(p: PunishmentConfig, t: TranslationDict): string {
  switch (p.type) {
    case 'phone_lockdown':
      return `📵 ${t.builder.phoneLockdownToggle} (${p.duration_minutes}m)`;
    case 'app_block': {
      const names = p.apps.map((a) => a.display_name).join(', ') || 'Apps';
      const dur =
        p.duration_mode.mode === 'minutes'
          ? `${p.duration_mode.minutes}m`
          : p.duration_mode.mode === 'hours'
            ? `${p.duration_mode.hours}h`
            : p.duration_mode.mode === 'until_end_of_day'
              ? t.builder.durMidnight
              : t.builder.durRedemption;
      return `🔒 ${names} (${dur})`;
    }
    case 'wake_up_tax':
      return `💰 ${p.amount_label}`;
    case 'cold_shower_proof':
      return `🥶 ${t.builder.coldShowerToggle}`;
    case 'extra_alarm_penalty':
      return `⏰ ${t.builder.earlyAlarmToggle} (-${p.minutes_earlier}m)`;
    case 'public_roast_message':
      return `📢 ${p.message}`;
    case 'shame_badge':
      return `🤡 ${p.title} (${p.duration_hours}h)`;
    case 'mandatory_selfie':
      return `🤳 ${t.builder.selfieToggle}`;
    case 'room_dare_debt':
      return `🔥 ${p.description}`;
    case 'tomorrow_sabotage':
      return p.mission
        ? `⚡ ${t.penalties.sabotagePending} ${formatMissionLabel(p.mission, t)}`
        : `⚡ ${t.builder.sabotageToggle}`;
    case 'points_penalty':
      return `📉 -${p.elo_loss} ELO`;
  }
}
