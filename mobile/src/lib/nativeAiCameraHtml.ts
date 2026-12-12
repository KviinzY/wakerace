import { PhotoPreset, PoseExerciseKind } from './types';

export function buildPoseCameraHtml(exercise: PoseExerciseKind): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; background: #05070D; overflow: hidden; font-family: -apple-system, sans-serif; }
  .wrap { position: relative; width: 100%; height: 100%; }
  video, canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); }
  canvas { pointer-events: none; }
</style>
</head>
<body>
<div class="wrap">
  <video id="v" playsinline muted></video>
  <canvas id="c"></canvas>
</div>
<script type="module">
const EXERCISE = ${JSON.stringify(exercise)};
const post = (obj) => {
  try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(obj)); } catch {}
};

let cameraMovingUntil = 0;
window.__setCameraMoving = (moving) => {
  if (moving) cameraMovingUntil = Date.now() + 1000;
};

const BONES = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleDeg = (a, b, c) => {
  const rad = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let deg = Math.abs(rad * 180 / Math.PI);
  if (deg > 180) deg = 360 - deg;
  return deg;
};
const vis = (pt, minV = 0.65) => pt && (pt.visibility ?? 0) >= minV && pt.x >= 0.01 && pt.x <= 0.99 && pt.y >= 0.01 && pt.y <= 0.99;

function pickBestSide(lm, minV = 0.65) {
  const lIdx = [11,13,15,23,25,27], rIdx = [12,14,16,24,26,28];
  const lOk = lIdx.every(i => vis(lm[i], minV));
  const rOk = rIdx.every(i => vis(lm[i], minV));
  if (!lOk && !rOk) return null;
  const ml = lOk ? Math.min(...lIdx.map(i => lm[i].visibility ?? 0)) : -1;
  const mr = rOk ? Math.min(...rIdx.map(i => lm[i].visibility ?? 0)) : -1;
  const idx = mr >= ml ? rIdx : lIdx;
  return { shoulder: lm[idx[0]], elbow: lm[idx[1]], wrist: lm[idx[2]], hip: lm[idx[3]], knee: lm[idx[4]], ankle: lm[idx[5]] };
}

let st = {
  phase: 'disarmed', viewMode: 'none', reps: 0, holdMs: 0, armingMs: 0, phaseFrames: 0,
  lastTs: null, repStartMs: null, downEnteredMs: null, lastRepAtMs: null,
  baseShoulderY: null, baseNoseY: null, baseArmH: null, baseHipY: null,
  baseWrist: null, baseLWrist: null, baseRWrist: null, baseAnkle: null,
  feedbackCode: 'body_not_visible', smooth: null
};

function disarm(code, resetSmooth = false) {
  st.phase = 'disarmed'; st.viewMode = 'none'; st.armingMs = 0; st.phaseFrames = 0;
  st.repStartMs = null; st.downEnteredMs = null;
  st.baseShoulderY = null; st.baseNoseY = null; st.baseArmH = null; st.baseHipY = null;
  st.baseWrist = null; st.baseLWrist = null; st.baseRWrist = null; st.baseAnkle = null;
  st.feedbackCode = code;
  if (resetSmooth) st.smooth = null;
}

function stepPose(raw, ts, moving) {
  const dt = st.lastTs !== null ? Math.max(0, ts - st.lastTs) : 0;
  st.lastTs = ts;
  if (moving) return disarm('camera_moving', true);
  if (!raw || raw.length < 29) return disarm('body_not_visible');

  if (!st.smooth || st.smooth.length !== raw.length) {
    st.smooth = raw.map(p => ({ x: p.x, y: p.y, visibility: p.visibility }));
  } else {
    st.smooth = raw.map((p, i) => ({
      x: st.smooth[i].x * 0.45 + p.x * 0.55,
      y: st.smooth[i].y * 0.45 + p.y * 0.55,
      visibility: p.visibility
    }));
  }
  const lm = st.smooth;

  if (EXERCISE === 'pushups' || EXERCISE === 'plank_seconds') {
    const nose = lm[0], noseOk = vis(nose, 0.6);
    const side = pickBestSide(lm, 0.65);
    if (noseOk && side) {
      const { shoulder, elbow, wrist, hip, ankle } = side;
      const dxF = Math.abs(shoulder.x - ankle.x), dyF = Math.abs(shoulder.y - ankle.y);
      const dxT = Math.abs(shoulder.x - hip.x), dyT = Math.abs(shoulder.y - hip.y);
      if (dxF > dyF * 1.12 && dxT > dyT * 1.02 && wrist.y > shoulder.y + 0.04) {
        if (angleDeg(shoulder, hip, ankle) < 142) return disarm('straighten_body');
        if (st.viewMode === 'front') disarm('hold_to_arm', false);
        if ((st.phase === 'up' || st.phase === 'down') && st.baseWrist && st.baseAnkle) {
          if (dist(wrist, st.baseWrist) > 0.11 || dist(ankle, st.baseAnkle) > 0.11) return disarm('camera_moving', true);
        }
        st.viewMode = 'side';
        if (EXERCISE === 'plank_seconds') {
          if (st.phase === 'disarmed' || st.phase === 'arming') {
            st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
            if (st.armingMs >= 550) { st.phase = 'up'; st.baseWrist = {...wrist}; st.baseAnkle = {...ankle}; st.feedbackCode = 'ready_go_down'; }
          } else { st.holdMs += dt; st.reps = Math.floor(st.holdMs / 1000); st.feedbackCode = 'ready_go_down'; }
          return;
        }
        const eAng = angleDeg(shoulder, elbow, wrist);
        const minDrop = Math.max(0.05, Math.max(0.12, dist(shoulder, hip)) * 0.18);
        if (st.phase === 'disarmed' || st.phase === 'arming') {
          if (eAng >= 148) {
            st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
            if (st.armingMs >= 550) {
              st.phase = 'up'; st.phaseFrames = 0; st.baseShoulderY = shoulder.y;
              st.baseWrist = {...wrist}; st.baseAnkle = {...ankle}; st.feedbackCode = 'ready_go_down';
            }
          } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'straighten_body'; }
          return;
        }
        const dropY = shoulder.y - st.baseShoulderY;
        if (st.phase === 'up') {
          if (eAng <= 95 && dropY >= minDrop) {
            st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
            if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
            else st.feedbackCode = 'go_lower';
          } else {
            st.phaseFrames = 0; st.repStartMs = eAng < 142 ? (st.repStartMs ?? ts) : null;
            st.feedbackCode = eAng < 142 ? 'go_lower' : 'ready_go_down';
          }
          return;
        }
        if (eAng >= 148 && shoulder.y <= st.baseShoulderY + minDrop * 0.48) {
          st.phaseFrames += 1;
          const repEl = ts - (st.repStartMs ?? ts), downEl = ts - (st.downEnteredMs ?? ts);
          const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : Infinity;
          if (st.phaseFrames >= 2 && repEl >= 600 && downEl >= 120 && sinceLast >= 380) {
            st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null;
            st.lastRepAtMs = ts; st.baseShoulderY = st.baseShoulderY * 0.6 + shoulder.y * 0.4; st.feedbackCode = 'rep_counted';
          } else st.feedbackCode = 'push_up';
        } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
        return;
      }
    }

    // Front-facing bilateral mode
    const ls = lm[11], rs = lm[12], le = lm[13], re = lm[14], lw = lm[15], rw = lm[16];
    if (!(noseOk && vis(ls, 0.58) && vis(rs, 0.58) && vis(le, 0.58) && vis(re, 0.58) && vis(lw, 0.58) && vis(rw, 0.58))) {
      return disarm('body_not_visible');
    }
    const avgSY = (ls.y + rs.y) / 2, avgEY = (le.y + re.y) / 2, avgWY = (lw.y + rw.y) / 2;
    const sw = Math.abs(ls.x - rs.x), ws = Math.abs(lw.x - rw.x), armH = avgWY - avgSY;
    const levelS = sw >= 0.1 && Math.abs(ls.y - rs.y) <= Math.max(0.12, sw * 0.48);
    const levelW = ws >= sw * 0.65 && Math.abs(lw.y - rw.y) <= 0.13 && avgWY > avgSY + 0.06 && lw.y > ls.y + 0.03 && rw.y > rs.y + 0.03;
    let vertical = false;
    if (vis(lm[23], 0.55) && vis(lm[24], 0.55)) {
      if ((lm[23].y + lm[24].y) / 2 - avgSY > Math.max(0.22, sw * 0.95)) vertical = true;
    }
    if (vis(lm[27], 0.55) && vis(lm[28], 0.55)) {
      if ((lm[27].y + lm[28].y) / 2 > avgWY + 0.15) vertical = true;
    }
    if (!levelS || !levelW || vertical) return disarm('get_horizontal');
    if (st.viewMode === 'side') disarm('hold_to_arm', false);
    if ((st.phase === 'up' || st.phase === 'down') && st.baseLWrist && st.baseRWrist) {
      if (dist(lw, st.baseLWrist) > 0.11 || dist(rw, st.baseRWrist) > 0.11) return disarm('camera_moving', true);
    }
    st.viewMode = 'front';
    if (EXERCISE === 'plank_seconds') {
      if (st.phase === 'disarmed' || st.phase === 'arming') {
        st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 500) { st.phase = 'up'; st.baseLWrist = {...lw}; st.baseRWrist = {...rw}; st.feedbackCode = 'ready_go_down'; }
      } else { st.holdMs += dt; st.reps = Math.floor(st.holdMs / 1000); st.feedbackCode = 'ready_go_down'; }
      return;
    }
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      if (armH >= 0.12) {
        st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 500) {
          st.phase = 'up'; st.phaseFrames = 0; st.baseShoulderY = avgSY; st.baseNoseY = nose.y;
          st.baseArmH = armH; st.baseLWrist = {...lw}; st.baseRWrist = {...rw}; st.feedbackCode = 'ready_go_down';
        }
      } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'straighten_body'; }
      return;
    }
    const baseArm = Math.max(0.12, st.baseArmH ?? armH);
    const sDrop = avgSY - st.baseShoulderY, nDrop = nose.y - st.baseNoseY;
    const minDrop = Math.max(0.05, baseArm * 0.32), minNDrop = Math.max(0.04, baseArm * 0.25);
    const bent = Math.min(angleDeg(ls, le, lw), angleDeg(rs, re, rw)) <= 135 || avgSY >= avgEY - 0.05;
    if (st.phase === 'up') {
      if (sDrop >= minDrop && nDrop >= minNDrop && bent) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
        else st.feedbackCode = 'go_lower';
      } else {
        st.phaseFrames = 0; const low = sDrop >= minDrop * 0.35;
        st.repStartMs = low ? (st.repStartMs ?? ts) : null;
        st.feedbackCode = low ? 'go_lower' : 'ready_go_down';
      }
      return;
    }
    if (avgSY <= st.baseShoulderY + minDrop * 0.48 && nose.y <= st.baseNoseY + minNDrop * 0.55) {
      st.phaseFrames += 1;
      const repEl = ts - (st.repStartMs ?? ts), downEl = ts - (st.downEnteredMs ?? ts);
      const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : Infinity;
      if (st.phaseFrames >= 2 && repEl >= 550 && downEl >= 120 && sinceLast >= 380) {
        st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null;
        st.lastRepAtMs = ts;
        st.baseShoulderY = st.baseShoulderY * 0.65 + avgSY * 0.35;
        st.baseNoseY = st.baseNoseY * 0.65 + nose.y * 0.35;
        st.feedbackCode = 'rep_counted';
      } else st.feedbackCode = 'push_up';
    } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    return;
  }

  if (EXERCISE === 'chair_dips') {
    const nose = lm[0];
    const side = pickBestSide(lm, 0.62);
    if (side) {
      const { shoulder, elbow, wrist, hip, knee } = side;
      if (wrist.y > shoulder.y + 0.06 && hip.y > shoulder.y + 0.08 && vis(knee, 0.55)) {
        if (st.viewMode === 'front') disarm('hold_to_arm', false);
        if ((st.phase === 'up' || st.phase === 'down') && st.baseWrist && dist(wrist, st.baseWrist) > 0.11) {
          return disarm('camera_moving', true);
        }
        st.viewMode = 'side';
        const eAng = angleDeg(shoulder, elbow, wrist);
        const minDrop = Math.max(0.045, Math.max(0.14, dist(shoulder, hip)) * 0.22);
        if (st.phase === 'disarmed' || st.phase === 'arming') {
          if (eAng >= 145) {
            st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
            if (st.armingMs >= 500) {
              st.phase = 'up'; st.phaseFrames = 0; st.baseShoulderY = shoulder.y; st.baseHipY = hip.y;
              st.baseWrist = {...wrist}; st.feedbackCode = 'ready_go_down';
            }
          } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'straighten_body'; }
          return;
        }
        const sDrop = shoulder.y - st.baseShoulderY, hDrop = hip.y - st.baseHipY;
        if (st.phase === 'up') {
          if (eAng <= 108 && sDrop >= minDrop && hDrop >= minDrop * 0.8) {
            st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
            if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
            else st.feedbackCode = 'go_lower';
          } else {
            st.phaseFrames = 0; st.repStartMs = eAng < 138 ? (st.repStartMs ?? ts) : null;
            st.feedbackCode = eAng < 138 ? 'go_lower' : 'ready_go_down';
          }
          return;
        }
        if (eAng >= 145 && shoulder.y <= st.baseShoulderY + minDrop * 0.45 && hip.y <= st.baseHipY + minDrop * 0.5) {
          st.phaseFrames += 1;
          const repEl = ts - (st.repStartMs ?? ts), downEl = ts - (st.downEnteredMs ?? ts);
          const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : Infinity;
          if (st.phaseFrames >= 2 && repEl >= 550 && downEl >= 120 && sinceLast >= 380) {
            st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null;
            st.lastRepAtMs = ts; st.baseShoulderY = st.baseShoulderY * 0.65 + shoulder.y * 0.35;
            st.baseHipY = st.baseHipY * 0.65 + hip.y * 0.35; st.feedbackCode = 'rep_counted';
          } else st.feedbackCode = 'push_up';
        } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
        return;
      }
    }

    const ls = lm[11], rs = lm[12], le = lm[13], re = lm[14], lw = lm[15], rw = lm[16], lh = lm[23], rh = lm[24];
    if (!(vis(nose, 0.58) && vis(ls, 0.58) && vis(rs, 0.58) && vis(le, 0.58) && vis(re, 0.58) && vis(lw, 0.58) && vis(rw, 0.58) && vis(lh, 0.58) && vis(rh, 0.58))) {
      return disarm('body_not_visible');
    }
    const avgSY = (ls.y + rs.y) / 2, avgEY = (le.y + re.y) / 2, avgWY = (lw.y + rw.y) / 2, avgHY = (lh.y + rh.y) / 2;
    const sw = Math.abs(ls.x - rs.x), armH = avgWY - avgSY;
    if (!(sw >= 0.08 && Math.abs(ls.y - rs.y) <= Math.max(0.12, sw * 0.48) && avgWY > avgSY + 0.08 && avgHY > avgSY + 0.08)) {
      return disarm('stand_upright');
    }
    if (st.viewMode === 'side') disarm('hold_to_arm', false);
    if ((st.phase === 'up' || st.phase === 'down') && st.baseLWrist && st.baseRWrist) {
      if (dist(lw, st.baseLWrist) > 0.11 || dist(rw, st.baseRWrist) > 0.11) return disarm('camera_moving', true);
    }
    st.viewMode = 'front';
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      if (armH >= 0.11) {
        st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 500) {
          st.phase = 'up'; st.phaseFrames = 0; st.baseShoulderY = avgSY; st.baseHipY = avgHY; st.baseArmH = armH;
          st.baseLWrist = {...lw}; st.baseRWrist = {...rw}; st.feedbackCode = 'ready_go_down';
        }
      } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'straighten_body'; }
      return;
    }
    const baseAH = Math.max(0.11, st.baseArmH), minDrop = Math.max(0.045, baseAH * 0.28), minHDrop = Math.max(0.04, baseAH * 0.24);
    const sDrop = avgSY - st.baseShoulderY, hDrop = avgHY - st.baseHipY;
    const eBent = Math.min(angleDeg(ls, le, lw), angleDeg(rs, re, rw)) <= 135 || avgSY >= avgEY - 0.05;
    if (st.phase === 'up') {
      if (sDrop >= minDrop && hDrop >= minHDrop && eBent) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
        else st.feedbackCode = 'go_lower';
      } else {
        st.phaseFrames = 0; st.repStartMs = sDrop >= minDrop * 0.35 ? (st.repStartMs ?? ts) : null;
        st.feedbackCode = sDrop >= minDrop * 0.35 ? 'go_lower' : 'ready_go_down';
      }
      return;
    }
    if (avgSY <= st.baseShoulderY + minDrop * 0.48 && avgHY <= st.baseHipY + minHDrop * 0.55) {
      st.phaseFrames += 1;
      const repEl = ts - (st.repStartMs ?? ts), downEl = ts - (st.downEnteredMs ?? ts);
      const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : Infinity;
      if (st.phaseFrames >= 2 && repEl >= 550 && downEl >= 120 && sinceLast >= 380) {
        st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null;
        st.lastRepAtMs = ts; st.baseShoulderY = st.baseShoulderY * 0.65 + avgSY * 0.35;
        st.baseHipY = st.baseHipY * 0.65 + avgHY * 0.35; st.feedbackCode = 'rep_counted';
      } else st.feedbackCode = 'push_up';
    } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    return;
  }

  if (EXERCISE === 'squats') {
    const side = pickBestSide(lm, 0.68);
    if (!side) return disarm('body_not_visible');
    const { shoulder, hip, knee, ankle } = side;
    if (!(hip.y > shoulder.y + 0.1 && ankle.y > knee.y + 0.06)) return disarm('stand_upright');
    if ((st.phase === 'up' || st.phase === 'down') && st.baseAnkle && dist(ankle, st.baseAnkle) > 0.11) return disarm('camera_moving', true);
    const kAng = angleDeg(hip, knee, ankle);
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      if (kAng >= 155) {
        st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 550) { st.phase = 'up'; st.phaseFrames = 0; st.baseHipY = hip.y; st.baseAnkle = {...ankle}; st.feedbackCode = 'ready_go_down'; }
      } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'stand_upright'; }
      return;
    }
    if (st.phase === 'up') {
      if (kAng <= 100 && hip.y - st.baseHipY >= 0.05) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
        else st.feedbackCode = 'go_lower';
      } else { st.phaseFrames = 0; st.feedbackCode = kAng < 145 ? 'go_lower' : 'ready_go_down'; }
      return;
    }
    if (kAng >= 155 && hip.y <= st.baseHipY + 0.04) {
      st.phaseFrames += 1;
      if (st.phaseFrames >= 2 && ts - (st.repStartMs ?? ts) >= 650) {
        st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.feedbackCode = 'rep_counted';
      }
    } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    return;
  }

  if (EXERCISE === 'situps') {
    const side = pickBestSide(lm, 0.68);
    if (!side) return disarm('body_not_visible');
    const hAng = angleDeg(side.shoulder, side.hip, side.knee);
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      if (hAng >= 122) {
        st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 550) { st.phase = 'down'; st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
      } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'lie_flat'; }
      return;
    }
    if (st.phase === 'down') {
      if (hAng <= 75) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2) { st.phase = 'up'; st.phaseFrames = 0; st.feedbackCode = 'lie_flat'; }
      } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
      return;
    }
    if (hAng >= 122) {
      st.phaseFrames += 1;
      if (st.phaseFrames >= 2 && ts - (st.repStartMs ?? ts) >= 650) {
        st.phase = 'down'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.feedbackCode = 'rep_counted';
      }
    } else { st.phaseFrames = 0; st.feedbackCode = 'lie_flat'; }
    return;
  }

  // jumping_jacks
  const req = [11,12,15,16,23,24,27,28];
  if (!req.every(i => vis(lm[i], 0.65))) return disarm('body_not_visible');
  if (!(lm[23].y > lm[11].y + 0.1 && lm[27].y > lm[23].y + 0.1)) return disarm('stand_upright');
  const wUp = lm[15].y < lm[11].y && lm[16].y < lm[12].y;
  const wDn = lm[15].y > lm[11].y + 0.04 && lm[16].y > lm[12].y + 0.04;
  const aSp = Math.abs(lm[27].x - lm[28].x), hSp = Math.max(0.04, Math.abs(lm[23].x - lm[24].x));
  if (st.phase === 'disarmed' || st.phase === 'arming') {
    if (wDn && aSp < hSp * 1.35) {
      st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
      if (st.armingMs >= 450) { st.phase = 'up'; st.phaseFrames = 0; st.feedbackCode = 'ready_go_down'; }
    } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'stand_upright'; }
    return;
  }
  if (st.phase === 'up') {
    if (wUp && aSp > hSp * 1.5) {
      st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
      if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    } else st.phaseFrames = 0;
    return;
  }
  if (wDn && aSp < hSp * 1.25) {
    st.phaseFrames += 1;
    if (st.phaseFrames >= 2 && ts - (st.repStartMs ?? ts) >= 400) {
      st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.feedbackCode = 'rep_counted';
    }
  } else st.phaseFrames = 0;
}

(async () => {
  try {
    const v = document.getElementById('v');
    const c = document.getElementById('c');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
    v.srcObject = stream;
    await v.play();
    post({ type: 'ready' });

    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/+esm');
    const fileset = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm');
    const model = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
    let landmarker;
    try {
      landmarker = await vision.PoseLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: model, delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.55, minPosePresenceConfidence: 0.55, minTrackingConfidence: 0.55 });
    } catch {
      landmarker = await vision.PoseLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: model, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.55, minPosePresenceConfidence: 0.55, minTrackingConfidence: 0.55 });
    }
    post({ type: 'model_ready' });

    let lastTime = -1;
    const loop = () => {
      if (v.readyState >= 2 && v.currentTime !== lastTime) {
        lastTime = v.currentTime;
        const now = performance.now();
        const res = landmarker.detectForVideo(v, now);
        const pts = (res.landmarks && res.landmarks[0]) || [];
        stepPose(pts, now, Date.now() < cameraMovingUntil);
        post({
          type: 'pose',
          reps: st.reps,
          phase: st.phase,
          viewMode: st.viewMode,
          feedbackCode: st.feedbackCode,
          armPct: st.phase === 'arming' ? Math.min(100, Math.round((st.armingMs / 550) * 100)) : (st.phase === 'up' || st.phase === 'down') ? 100 : 0
        });

        c.width = v.videoWidth || 640;
        c.height = v.videoHeight || 480;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, c.width, c.height);
        if (pts.length > 0) {
          const col = (st.phase === 'up' || st.phase === 'down') ? '#2EE5B5' : st.phase === 'arming' ? '#FFB547' : '#FF3B6B';
          ctx.strokeStyle = col; ctx.lineWidth = 3;
          for (const [ai, bi] of BONES) {
            const a = pts[ai], b = pts[bi];
            if (a && b && (a.visibility ?? 0) >= 0.45 && (b.visibility ?? 0) >= 0.45) {
              ctx.beginPath(); ctx.moveTo(a.x * c.width, a.y * c.height); ctx.lineTo(b.x * c.width, b.y * c.height); ctx.stroke();
            }
          }
          ctx.fillStyle = col;
          for (const pt of pts) {
            if ((pt.visibility ?? 0) >= 0.45) {
              ctx.beginPath(); ctx.arc(pt.x * c.width, pt.y * c.height, 4.5, 0, Math.PI * 2); ctx.fill();
            }
          }
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } catch (e) {
    post({ type: 'error', message: String((e && e.message) || e) });
  }
})();
</script>
</body>
</html>`;
}

export function buildPhotoCameraHtml(preset: PhotoPreset): string {
  const targets =
    preset === 'made_bed'
      ? ['bed']
      : preset === 'glass_of_water'
        ? ['cup', 'bottle', 'wine glass']
        : preset === 'brush_teeth'
          ? ['toothbrush']
          : preset === 'bathroom_sink'
            ? ['sink']
            : [];
  const minAreaFrac = preset === 'made_bed' ? 0.08 : 0.005;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; background: #05070D; overflow: hidden; font-family: -apple-system, sans-serif; }
  .wrap { position: relative; width: 100%; height: 100%; }
  video, canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  canvas { pointer-events: none; }
</style>
</head>
<body>
<div class="wrap">
  <video id="v" playsinline muted></video>
  <canvas id="c"></canvas>
</div>
<script type="module">
const TARGETS = ${JSON.stringify(targets)};
const MIN_AREA = ${minAreaFrac};
const post = (obj) => {
  try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(obj)); } catch {}
};

let recentMatch = null;
let autoTriggered = false;
const videoEl = () => document.getElementById('v');

function snapBase64() {
  const v = videoEl();
  const cap = document.createElement('canvas');
  cap.width = 480; cap.height = 360;
  const ctx = cap.getContext('2d');
  if (v && v.videoWidth > 0) ctx.drawImage(v, 0, 0, 480, 360);
  return cap.toDataURL('image/jpeg', 0.7).split('base64,')[1] || '';
}

window.__captureNow = () => {
  const fresh = recentMatch && (Date.now() - recentMatch.seenAt <= 2000) ? recentMatch : null;
  post({
    type: 'captured',
    base64: snapBase64(),
    label: fresh ? fresh.label : null,
    confidence: fresh ? fresh.score : null
  });
};

(async () => {
  try {
    const v = videoEl();
    const c = document.getElementById('c');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } } });
    v.srcObject = stream;
    await v.play();
    post({ type: 'ready' });
    if (TARGETS.length === 0) {
      post({ type: 'scan', status: 'unavailable', steadyPct: 0 });
      return;
    }

    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/+esm');
    const fileset = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm');
    const model = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';
    let detector;
    try {
      detector = await vision.ObjectDetector.createFromOptions(fileset, { baseOptions: { modelAssetPath: model, delegate: 'GPU' }, runningMode: 'VIDEO', scoreThreshold: 0.25, maxResults: 5 });
    } catch {
      detector = await vision.ObjectDetector.createFromOptions(fileset, { baseOptions: { modelAssetPath: model, delegate: 'CPU' }, runningMode: 'VIDEO', scoreThreshold: 0.25, maxResults: 5 });
    }

    let steadyMs = 0, lastScan = 0, lastFrame = 0;
    const loop = () => {
      const now = performance.now();
      if (v.readyState >= 2 && v.videoWidth > 0 && now - lastScan >= 140) {
        const dt = lastFrame > 0 ? Math.min(350, now - lastFrame) : 140;
        lastFrame = now; lastScan = now;
        const res = detector.detectForVideo(v, now);
        const dets = (res && res.detections) || [];
        const area = Math.max(1, v.videoWidth * v.videoHeight);

        let matched = null, topOther = null;
        for (const d of dets) {
          const cat = d.categories && d.categories[0];
          if (!cat) continue;
          const lbl = String(cat.categoryName || '').trim().toLowerCase();
          const sc = cat.score || 0;
          const b = d.boundingBox || { originX: 0, originY: 0, width: 0, height: 0 };
          const frac = (Math.max(0, b.width) * Math.max(0, b.height)) / area;
          if (TARGETS.includes(lbl)) {
            if (sc >= 0.28 && frac >= MIN_AREA && (!matched || sc > matched.score)) {
              matched = { label: lbl, score: sc, bbox: b };
            }
          } else if (sc >= 0.35 && (!topOther || sc > topOther.score)) {
            topOther = { label: lbl, score: sc };
          }
        }

        if (matched) {
          steadyMs = Math.min(1200, steadyMs + dt);
          recentMatch = { label: matched.label, score: matched.score, seenAt: Date.now() };
          post({ type: 'scan', status: 'locked', label: matched.label, score: matched.score, steadyPct: Math.min(100, Math.round((steadyMs / 1200) * 100)) });
        } else {
          steadyMs = Math.max(0, steadyMs - dt * 0.6);
          post({ type: 'scan', status: 'scanning', otherLabel: topOther ? topOther.label : null, steadyPct: Math.min(100, Math.round((steadyMs / 1200) * 100)) });
        }

        c.width = v.videoWidth; c.height = v.videoHeight;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, c.width, c.height);
        for (const d of dets) {
          const cat = d.categories && d.categories[0];
          if (!cat) continue;
          const lbl = String(cat.categoryName || '').trim().toLowerCase();
          const sc = cat.score || 0;
          const b = d.boundingBox || { originX: 0, originY: 0, width: 0, height: 0 };
          const isMatch = matched && lbl === matched.label && Math.abs(sc - matched.score) < 0.001;
          if (!isMatch && sc < 0.35) continue;
          ctx.strokeStyle = isMatch ? '#2EE5B5' : 'rgba(255,255,255,0.28)';
          ctx.lineWidth = isMatch ? 3 : 1.5;
          ctx.strokeRect(b.originX, b.originY, b.width, b.height);
          const tag = lbl.toUpperCase() + ' ' + Math.round(sc * 100) + '%' + (isMatch ? ' ✓' : '');
          ctx.font = 'bold 12px sans-serif';
          const tw = ctx.measureText(tag).width + 14;
          const py = Math.max(4, b.originY - 24);
          ctx.fillStyle = isMatch ? '#2EE5B5' : 'rgba(13,18,30,0.78)';
          ctx.fillRect(b.originX, py, tw, 22);
          ctx.fillStyle = isMatch ? '#04120B' : '#CBD5E1';
          ctx.fillText(tag, b.originX + 7, py + 15);
        }

        if (steadyMs >= 1200 && matched && !autoTriggered) {
          autoTriggered = true;
          post({ type: 'captured', base64: snapBase64(), label: matched.label, confidence: matched.score });
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } catch (e) {
    post({ type: 'error', message: String((e && e.message) || e) });
  }
})();
</script>
</body>
</html>`;
}
