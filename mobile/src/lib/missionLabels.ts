import { TranslationDict } from '../i18n/en';
import { MissionConfig, PunishmentConfig } from './types';

export type MissionDisplayCategory = 'ai' | 'photo' | 'sensor' | 'brain';

export interface MissionDisplayParts {
  title: string;
  badge: string;
  category: MissionDisplayCategory;
}

function stripParens(raw: string): string {
  return raw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

function stripPrefix(raw: string): string {
  const idx = raw.indexOf(':');
  return idx >= 0 ? raw.slice(idx + 1).trim() : raw.trim();
}

export function splitMissionDisplay(
  m: MissionConfig,
  t: TranslationDict,
  lang: 'en' | 'sr' = 'en'
): MissionDisplayParts {
  const aiTag = lang === 'sr' ? 'AI Kamera' : 'AI Camera';
  const photoTag = lang === 'sr' ? 'Foto Dokaz' : 'Photo Proof';
  const audioTag = lang === 'sr' ? 'Mikrofon' : 'Audio Mic';
  const sensorTag = lang === 'sr' ? 'Senzor' : 'Sensor';
  const brainTag = lang === 'sr' ? 'Mozak' : 'Brain';

  switch (m.type) {
    case 'pose_exercise': {
      const nameMap: Record<typeof m.exercise, string> = {
        pushups: stripParens(t.missions.pose_pushups),
        chair_dips: stripParens(t.missions.pose_chair_dips),
        squats: stripParens(t.missions.pose_squats),
        situps: stripParens(t.missions.pose_situps),
        jumping_jacks: stripParens(t.missions.pose_jumping_jacks),
        plank_seconds: stripParens(t.missions.pose_plank_seconds),
        high_knees: stripParens(t.missions.pose_high_knees),
        lunges: stripParens(t.missions.pose_lunges),
        burpees: stripParens(t.missions.pose_burpees),
        wall_sit_seconds: stripParens(t.missions.pose_wall_sit_seconds),
      };
      const isTimed = m.exercise === 'plank_seconds' || m.exercise === 'wall_sit_seconds';
      return {
        title: `${m.target}${isTimed ? 's' : 'x'} ${nameMap[m.exercise]}`,
        badge: aiTag,
        category: 'ai',
      };
    }
    case 'photo_proof': {
      let base = stripPrefix(t.missions.photo_custom);
      if (m.preset === 'made_bed') base = stripPrefix(t.missions.photo_made_bed);
      else if (m.preset === 'brush_teeth') base = stripPrefix(t.missions.photo_brush_teeth);
      else if (m.preset === 'glass_of_water') base = stripPrefix(t.missions.photo_glass_of_water);
      else if (m.preset === 'bathroom_sink') base = stripPrefix(t.missions.photo_bathroom_sink);
      else if (m.preset === 'outside_sky') base = stripPrefix(t.missions.photo_outside_sky);
      else if (m.custom_prompt) base = m.custom_prompt;
      return { title: base, badge: photoTag, category: 'photo' };
    }
    case 'audio_challenge': {
      if (m.mode === 'hairdryer_noise') {
        return {
          title: `${m.duration_secs}s ${stripPrefix(t.missions.audio_hairdryer_noise)}`,
          badge: audioTag,
          category: 'sensor',
        };
      }
      if (m.mode === 'running_water') {
        return {
          title: `${m.duration_secs}s ${stripPrefix(t.missions.audio_running_water)}`,
          badge: audioTag,
          category: 'sensor',
        };
      }
      if (m.mode === 'scream_peak') {
        return {
          title: stripPrefix(t.missions.audio_scream_peak),
          badge: audioTag,
          category: 'sensor',
        };
      }
      if (m.mode === 'clap_count') {
        return {
          title: `${m.target_count ?? 8}x ${stripPrefix(t.missions.audio_clap_count)}`,
          badge: audioTag,
          category: 'sensor',
        };
      }
      return {
        title: stripPrefix(t.missions.audio_voice_phrase),
        badge: audioTag,
        category: 'sensor',
      };
    }
    case 'light_sensor':
      return {
        title: `${m.duration_secs}s ${stripParens(stripPrefix(t.missions.light_sensor))}`,
        badge: sensorTag,
        category: 'sensor',
      };
    case 'barcode_scan':
      return {
        title: m.label || t.missions.barcode_scan,
        badge: lang === 'sr' ? 'Barkod / QR' : 'Barcode / QR',
        category: 'sensor',
      };
    case 'shake_phone':
      return {
        title: `${m.target_shakes}x ${t.missions.shake_phone}`,
        badge: sensorTag,
        category: 'sensor',
      };
    case 'step_walk':
      return {
        title: `${m.target_steps} ${stripParens(t.missions.step_walk)}`,
        badge: lang === 'sr' ? 'Pedometar' : 'Pedometer',
        category: 'sensor',
      };
    case 'gps_move':
      return {
        title: `${m.min_meters}m ${t.missions.gps_move}`,
        badge: 'GPS',
        category: 'sensor',
      };
    case 'math_sprint':
      return {
        title: `${m.count}x ${t.missions.math_sprint}`,
        badge: `${brainTag} · ${m.difficulty}`,
        category: 'brain',
      };
    case 'memory_grid':
      return {
        title: `${m.rounds}x ${t.missions.memory_grid}`,
        badge: brainTag,
        category: 'brain',
      };
    case 'typing_race':
      return {
        title: t.missions.typing_race,
        badge: brainTag,
        category: 'brain',
      };
    case 'stroop_reflex':
      return {
        title: `${m.target_correct}x ${t.missions.stroop_reflex}`,
        badge: brainTag,
        category: 'brain',
      };
  }
}

export function formatMissionLabel(m: MissionConfig, t: TranslationDict): string {
  const parts = splitMissionDisplay(m, t, t.app.tagline.includes('Probudi') ? 'sr' : 'en');
  return `${parts.title} · ${parts.badge}`;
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
