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
const vis = (pt, minV = 0.42) => pt && (pt.visibility ?? 0) >= minV && pt.x >= -0.18 && pt.x <= 1.18 && pt.y >= -0.28 && pt.y <= 1.28;
function getHeadTopY(lm) {
  let sum = 0, cnt = 0;
  for (let i = 0; i <= 8; i++) {
    const pt = lm[i];
    if (pt && (pt.visibility ?? 0) >= 0.20 && pt.y >= -0.25 && pt.y <= 1.25 && pt.x >= -0.18 && pt.x <= 1.18) { sum += pt.y; cnt += 1; }
  }
  return cnt > 0 ? sum / cnt : null;
}

function pickBestUpperSide(lm, minV = 0.35) {
  const lReq = [11, 13, 23], rReq = [12, 14, 24];
  const lOk = lReq.every(i => vis(lm[i], minV));
  const rOk = rReq.every(i => vis(lm[i], minV));
  if (!lOk && !rOk) return null;
  const ml = lOk ? Math.min(...lReq.map(i => lm[i].visibility ?? 0)) : -1;
  const mr = rOk ? Math.min(...rReq.map(i => lm[i].visibility ?? 0)) : -1;
  const r = mr >= ml;
  const w = lm[r ? 16 : 15], k = lm[r ? 26 : 25], a = lm[r ? 28 : 27];
  return {
    shoulder: lm[r ? 12 : 11],
    elbow: lm[r ? 14 : 13],
    hip: lm[r ? 24 : 23],
    wrist: vis(w, minV) ? w : null,
    knee: vis(k, minV) ? k : null,
    ankle: vis(a, minV) ? a : null,
  };
}

let st = {
  phase: 'disarmed', viewMode: 'none', reps: 0, holdMs: 0, armingMs: 0, missingMs: 0, phaseFrames: 0,
  lastTs: null, repStartMs: null, downEnteredMs: null, lastRepAtMs: null,
  baseShoulderY: null, baseShoulderX: null, baseNoseY: null, baseArmH: null, baseTorsoH: null, baseHipY: null,
  baseWrist: null, baseLWrist: null, baseRWrist: null, baseAnkle: null, baseHeadY: null, plankAnchorY: null,
  lastTrackY: null, lastTrackDy: 0, edgeLatchedDown: false, feedbackCode: 'body_not_visible', smooth: null
};

function clearBase() {
  st.phase = 'disarmed'; st.armingMs = 0; st.phaseFrames = 0;
  st.repStartMs = null; st.downEnteredMs = null;
  st.baseShoulderY = null; st.baseShoulderX = null; st.baseNoseY = null;
  st.baseArmH = null; st.baseTorsoH = null; st.baseHipY = null;
  st.baseWrist = null; st.baseLWrist = null; st.baseRWrist = null; st.baseAnkle = null;
  st.baseHeadY = null; st.plankAnchorY = null; st.lastTrackY = null; st.lastTrackDy = 0; st.edgeLatchedDown = false;
}

function disarm(code, resetSmooth = false) {
  clearBase();
  st.viewMode = 'none'; st.missingMs = 0; st.feedbackCode = code;
  if (resetSmooth) st.smooth = null;
}

function holdOrDisarm(dt, code, graceMs = 2200) {
  if ((st.phase === 'up' || st.phase === 'down') && st.missingMs + dt < graceMs) {
    st.missingMs += dt;
    if (st.phase === 'down') st.feedbackCode = 'push_up';
    return;
  }
  disarm(code);
}

function handlePushupEdgeLoss(dt, ts, lm) {
  if ((st.phase !== 'up' && st.phase !== 'down') || st.missingMs + dt >= 3400) {
    return holdOrDisarm(dt, 'body_not_visible', 3400);
  }
  const baseY = st.baseShoulderY, lastY = st.lastTrackY;
  const headTopY = lm ? getHeadTopY(lm) : null;
  const midPts = lm ? [lm[13], lm[14], lm[23], lm[24]].filter(p => vis(p, 0.25)) : [];
  const topMidHigh = midPts.length > 0 && midPts.reduce((a, p) => a + p.y, 0) / midPts.length <= 0.45;
  const rapidDown = st.lastTrackDy >= 0.012;
  const dippedHead = headTopY !== null && (headTopY >= 0.62 || (st.baseHeadY !== null && headTopY - st.baseHeadY >= 0.045));
  const droppedLow = baseY !== null && lastY !== null && (lastY - baseY >= 0.020 || lastY >= 0.60);
  if (st.phase === 'up' && (droppedLow || rapidDown || dippedHead)) {
    st.phase = 'down'; st.phaseFrames = 0; st.edgeLatchedDown = true;
    st.downEnteredMs = st.downEnteredMs ?? ts; st.repStartMs = st.repStartMs ?? ts;
    st.missingMs += dt; st.feedbackCode = 'push_up';
    return;
  }
  if (st.phase === 'down' && baseY !== null && lastY !== null && (lastY <= baseY + 0.045 || lastY <= 0.30 || topMidHigh)) {
    const repEl = ts - (st.repStartMs ?? ts), downEl = ts - (st.downEnteredMs ?? ts);
    const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : Infinity;
    if (repEl >= 300 && downEl >= 50 && sinceLast >= 250) {
      st.phase = 'up'; st.phaseFrames = 0; st.edgeLatchedDown = false; st.reps += 1;
      st.repStartMs = null; st.downEnteredMs = null;
      st.lastRepAtMs = ts; st.missingMs += dt; st.feedbackCode = 'rep_counted';
      return;
    }
    st.missingMs += dt; st.feedbackCode = 'push_up';
    return;
  }
  return holdOrDisarm(dt, 'body_not_visible', 3400);
}

function stepPose(raw, ts, moving) {
  const dt = st.lastTs !== null ? Math.max(0, ts - st.lastTs) : 0;
  st.lastTs = ts;
  if (moving) return disarm('camera_moving', true);
  if (!raw || raw.length < 25) {
    if (EXERCISE === 'pushups' && (st.phase === 'up' || st.phase === 'down')) return handlePushupEdgeLoss(dt, ts, null);
    return holdOrDisarm(dt, 'body_not_visible');
  }

  if (!st.smooth || st.smooth.length !== raw.length) {
    st.smooth = raw.map(p => ({ x: p.x, y: p.y, visibility: p.visibility }));
  } else {
    st.smooth = raw.map((p, i) => {
      const rv = p.visibility ?? 0, pv = st.smooth[i].visibility ?? 0;
      if (rv < 0.25) return { x: st.smooth[i].x, y: st.smooth[i].y, visibility: p.visibility };
      if (pv < 0.25) return { x: p.x, y: p.y, visibility: p.visibility };
      return { x: st.smooth[i].x * 0.38 + p.x * 0.62, y: st.smooth[i].y * 0.38 + p.y * 0.62, visibility: p.visibility };
    });
  }
  const lm = st.smooth;
  const isArmed = st.phase === 'up' || st.phase === 'down';

  if (EXERCISE === 'plank_seconds') {
    const nose = lm[0], noseOk = vis(nose, 0.32);
    const lS0 = lm[11], rS0 = lm[12];
    const wideFront = vis(lS0, 0.34) && vis(rS0, 0.34) && Math.abs(lS0.x - rS0.x) >= 0.12 && Math.abs(lS0.y - rS0.y) <= Math.max(0.16, Math.abs(lS0.x - rS0.x) * 0.55);
    const frontSW = wideFront ? Math.abs(lS0.x - rS0.x) : 0;
    const side = pickBestUpperSide(lm, 0.35);
    const hasHorizAnkle = !!(side && side.ankle && Math.abs(side.shoulder.x - side.ankle.x) > Math.max(0.24, frontSW * 1.12));

    if (noseOk && side && (!wideFront || hasHorizAnkle)) {
      const { shoulder, elbow, wrist, hip, knee, ankle } = side;
      let sideOk = Math.abs(shoulder.x - hip.x) > Math.abs(shoulder.y - hip.y) * 1.15;
      if (knee) sideOk = sideOk && angleDeg(shoulder, hip, knee) >= 135;
      if (ankle) sideOk = sideOk && Math.abs(shoulder.x - ankle.x) > Math.abs(shoulder.y - ankle.y) * 1.25 && angleDeg(shoulder, hip, ankle) >= 142;
      const armOk = elbow.y > shoulder.y + 0.03 || (wrist !== null && wrist.y > shoulder.y + 0.04);
      if (!sideOk || !armOk) return disarm('get_horizontal');
      if (st.viewMode === 'front') clearBase();
      if (isArmed && wrist && st.baseWrist && dist(wrist, st.baseWrist) > 0.12) return disarm('camera_moving', true);
      if (isArmed && ankle && st.baseAnkle && dist(ankle, st.baseAnkle) > 0.12) return disarm('camera_moving', true);
      st.viewMode = 'side'; st.missingMs = 0;
      const curY = shoulder.y;
      const dy = st.lastTrackY !== null ? Math.abs(curY - st.lastTrackY) : 0;
      st.lastTrackY = curY;
      if (st.phase === 'disarmed' || st.phase === 'arming') {
        const anchorY = st.plankAnchorY ?? curY;
        if (dy > 0.020 || Math.abs(curY - anchorY) > 0.042) {
          st.phase = 'arming'; st.armingMs = 0; st.plankAnchorY = curY; st.feedbackCode = 'hold_to_arm';
        } else {
          st.phase = 'arming'; st.armingMs += dt; st.plankAnchorY = anchorY * 0.7 + curY * 0.3; st.feedbackCode = 'hold_to_arm';
          if (st.armingMs >= 700) {
            st.phase = 'up'; st.baseShoulderY = curY; st.baseWrist = wrist ? {...wrist} : null; st.baseAnkle = ankle ? {...ankle} : null; st.feedbackCode = 'ready_go_down';
          }
        }
      } else {
        if (dy > 0.024 || Math.abs(curY - st.baseShoulderY) > 0.085) return disarm('straighten_body');
        st.holdMs += dt; st.reps = Math.floor(st.holdMs / 1000); st.feedbackCode = 'ready_go_down';
      }
      return;
    }

    const le = lm[13], re = lm[14], lw = lm[15], rw = lm[16], lh = lm[23], rh = lm[24], lk = lm[25], rk = lm[26];
    const shOk = vis(lS0, 0.34) && vis(rS0, 0.34);
    const elOk = vis(le, 0.34) && vis(re, 0.34);
    const wrOk = vis(lw, 0.34) && vis(rw, 0.34);
    const hipOk = vis(lh, 0.45) && vis(rh, 0.45);
    const kneeOk = vis(lk, 0.45) && vis(rk, 0.45);
    if (!shOk || !elOk || (!wrOk && !hipOk)) return holdOrDisarm(dt, 'body_not_visible', 1400);

    const avgSY = (lS0.y + rS0.y) / 2, avgSX = (lS0.x + rS0.x) / 2, avgEY = (le.y + re.y) / 2;
    const sw = Math.abs(lS0.x - rS0.x);
    if (sw < 0.11 || Math.abs(lS0.y - rS0.y) > Math.max(0.16, sw * 0.55) || avgEY < avgSY + 0.015) return disarm('get_horizontal');
    if (hipOk) {
      const avgHY = (lh.y + rh.y) / 2;
      if (avgHY - avgSY > Math.max(0.16, sw * 0.68)) return disarm('get_horizontal');
      if (kneeOk && Math.abs((lk.y + rk.y) / 2 - avgHY) <= 0.12 && avgHY > avgSY + 0.09) return disarm('get_horizontal');
    }
    if (st.viewMode === 'side') clearBase();
    if (isArmed && wrOk && st.baseLWrist && st.baseRWrist && (dist(lw, st.baseLWrist) > 0.12 || dist(rw, st.baseRWrist) > 0.12)) return disarm('camera_moving', true);
    if (isArmed && st.baseShoulderX !== null && Math.abs(avgSX - st.baseShoulderX) > 0.20) return disarm('camera_moving', true);
    st.viewMode = 'front'; st.missingMs = 0;
    const curY = avgSY, dy = st.lastTrackY !== null ? Math.abs(curY - st.lastTrackY) : 0;
    st.lastTrackY = curY;
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      const anchorY = st.plankAnchorY ?? curY;
      if (dy > 0.020 || Math.abs(curY - anchorY) > 0.042) {
        st.phase = 'arming'; st.armingMs = 0; st.plankAnchorY = curY; st.feedbackCode = 'hold_to_arm';
      } else {
        st.phase = 'arming'; st.armingMs += dt; st.plankAnchorY = anchorY * 0.7 + curY * 0.3; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 700) {
          st.phase = 'up'; st.baseShoulderY = curY; st.baseShoulderX = avgSX; st.baseLWrist = wrOk ? {...lw} : null; st.baseRWrist = wrOk ? {...rw} : null; st.feedbackCode = 'ready_go_down';
        }
      }
    } else {
      if (dy > 0.024 || Math.abs(curY - st.baseShoulderY) > 0.085) return disarm('straighten_body');
      st.holdMs += dt; st.reps = Math.floor(st.holdMs / 1000); st.feedbackCode = 'ready_go_down';
    }
    return;
  }

  if (EXERCISE === 'pushups') {
    const nose = lm[0], noseOk = vis(nose, 0.32), headTopY = getHeadTopY(lm);
    const lS0 = lm[11], rS0 = lm[12];
    const wideFront = vis(lS0, 0.34) && vis(rS0, 0.34) && Math.abs(lS0.x - rS0.x) >= 0.12 && Math.abs(lS0.y - rS0.y) <= Math.max(0.16, Math.abs(lS0.x - rS0.x) * 0.55);
    const frontSW = wideFront ? Math.abs(lS0.x - rS0.x) : 0;
    const side = pickBestUpperSide(lm, 0.35);
    const hasHorizAnkle = !!(side && side.ankle && Math.abs(side.shoulder.x - side.ankle.x) > Math.max(0.24, frontSW * 1.12));
    if (noseOk && side && (!wideFront || hasHorizAnkle)) {
      const { shoulder, elbow, wrist, hip, ankle } = side;
      const dxT = Math.abs(shoulder.x - hip.x), dyT = Math.abs(shoulder.y - hip.y);
      let horizOk = dxT > dyT * 0.80;
      if (ankle) {
        horizOk = horizOk && Math.abs(shoulder.x - ankle.x) > Math.abs(shoulder.y - ankle.y) * 0.90 && angleDeg(shoulder, hip, ankle) >= 128;
      }
      const wristArmOk = !wrist || isArmed || wrist.y > shoulder.y + 0.025;
      if (horizOk && wristArmOk && (wrist !== null || isArmed)) {
        if (st.viewMode === 'front') clearBase();
        if (isArmed && wrist && st.baseWrist && dist(wrist, st.baseWrist) > 0.125) return disarm('camera_moving', true);
        if (isArmed && ankle && st.baseAnkle && dist(ankle, st.baseAnkle) > 0.12) return disarm('camera_moving', true);
        st.viewMode = 'side'; st.missingMs = 0;
        const aw = wrist || st.baseWrist;
        if (aw) {
          const eAng = angleDeg(shoulder, elbow, aw);
          const minDrop = Math.max(0.038, Math.max(0.12, dist(shoulder, hip)) * 0.15);
          if (st.phase === 'disarmed' || st.phase === 'arming') {
            if (eAng >= 134) {
              st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
              if (st.armingMs >= 300) {
                st.phase = 'up'; st.phaseFrames = 0; st.edgeLatchedDown = false; st.baseShoulderY = shoulder.y; st.baseHeadY = headTopY; st.lastTrackY = shoulder.y; st.lastTrackDy = 0;
                st.baseWrist = wrist ? {...wrist} : null; st.baseAnkle = ankle ? {...ankle} : null; st.feedbackCode = 'ready_go_down';
              }
            } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'straighten_body'; }
            return;
          }
          if (st.phase === 'up' && eAng >= 145 && shoulder.y < st.baseShoulderY - 0.004) {
            st.baseShoulderY = st.baseShoulderY * 0.65 + shoulder.y * 0.35;
          }
          const dropY = shoulder.y - st.baseShoulderY;
          st.lastTrackDy = st.lastTrackY !== null ? shoulder.y - st.lastTrackY : 0;
          st.lastTrackY = shoulder.y;
          const deepBot = eAng <= 116 || shoulder.y >= aw.y - 0.06;
          if (st.phase === 'up') {
            if (deepBot && dropY >= minDrop) {
              st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
              if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
              else st.feedbackCode = 'go_lower';
            } else {
              st.phaseFrames = 0; st.repStartMs = eAng < 134 ? (st.repStartMs ?? ts) : null;
              st.feedbackCode = eAng < 134 ? 'go_lower' : 'ready_go_down';
            }
            return;
          }
          const reqF = st.edgeLatchedDown ? 1 : 2;
          if (eAng >= 134 && shoulder.y <= st.baseShoulderY + minDrop * 0.58) {
            st.phaseFrames += 1;
            const repEl = ts - (st.repStartMs ?? ts), downEl = ts - (st.downEnteredMs ?? ts);
            const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : Infinity;
            if (st.phaseFrames >= reqF && repEl >= 300 && downEl >= 50 && sinceLast >= 250) {
              st.phase = 'up'; st.phaseFrames = 0; st.edgeLatchedDown = false; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null;
              st.lastRepAtMs = ts; st.baseShoulderY = st.baseShoulderY * 0.65 + shoulder.y * 0.35; st.feedbackCode = 'rep_counted';
            } else st.feedbackCode = 'push_up';
          } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
          return;
        }
      }
    }

    const ls = lm[11], rs = lm[12], le = lm[13], re = lm[14], lw = lm[15], rw = lm[16];
    const lsOk = vis(ls, 0.28), rsOk = vis(rs, 0.28);
    const leOk = vis(le, 0.28), reOk = vis(re, 0.28);
    const leftPairOk = lsOk && leOk, rightPairOk = rsOk && reOk;
    const anyElbowOk = leftPairOk || rightPairOk;
    const wrOk = vis(lw, 0.34) && vis(rw, 0.34);
    const armedCont = isArmed && st.viewMode === 'front' && (noseOk || lsOk || rsOk || headTopY !== null);
    if (!anyElbowOk && !(noseOk && lsOk && rsOk) && !armedCont) {
      if (isArmed) return handlePushupEdgeLoss(dt, ts, lm);
      return holdOrDisarm(dt, 'body_not_visible', 3400);
    }
    if (st.phase === 'down' && !noseOk && !lsOk && !rsOk && headTopY === null && (leOk || reOk)) {
      return handlePushupEdgeLoss(dt, ts, lm);
    }

    const bothSh = lsOk && rsOk, anySh = lsOk || rsOk;
    const avgSY = bothSh ? (ls.y + rs.y) / 2 : (lsOk ? ls.y : rsOk ? rs.y : (st.baseShoulderY ?? nose.y));
    const avgSX = bothSh ? (ls.x + rs.x) / 2 : (lsOk ? ls.x : rsOk ? rs.x : (st.baseShoulderX ?? nose.x));
    const sw = bothSh ? Math.abs(ls.x - rs.x) : 0;
    const wideSh = bothSh && sw >= 0.12;
    const lhConf = vis(lm[23], 0.65), rhConf = vis(lm[24], 0.65);
    let vertical = false;
    if (lhConf && rhConf && anySh && (lm[23].y + lm[24].y) / 2 - avgSY > Math.max(0.28, sw * 1.05)) vertical = true;
    const sVL = vis(ls, 0.65) && lhConf && lm[23].y - ls.y > 0.22 && Math.abs(lm[23].y - ls.y) > Math.abs(lm[23].x - ls.x) * 1.35;
    const sVR = vis(rs, 0.65) && rhConf && lm[24].y - rs.y > 0.22 && Math.abs(lm[24].y - rs.y) > Math.abs(lm[24].x - rs.x) * 1.35;
    if (!wideSh && (sVL || sVR)) vertical = true;
    if (wrOk && vis(lm[27], 0.55) && vis(lm[28], 0.55) && (lm[27].y + lm[28].y) / 2 > (lw.y + rw.y) / 2 + 0.16) vertical = true;
    const levelS = !bothSh || anyElbowOk || (sw >= 0.10 && Math.abs(ls.y - rs.y) <= Math.max(0.18, sw * 0.60));
    if (!levelS || vertical) return disarm('get_horizontal');

    if (!isArmed && !anyElbowOk && !wrOk && anySh && noseOk && (avgSY - nose.y > Math.max(0.24, sw * 0.78) || sw < 0.12)) {
      return holdOrDisarm(dt, 'body_not_visible');
    }
    if (wrOk && wideSh) {
      const avgWY = (lw.y + rw.y) / 2, ws = Math.abs(lw.x - rw.x);
      const planted = ws >= sw * 0.48 && Math.abs(lw.y - rw.y) <= 0.18 && avgWY > avgSY + 0.03;
      if (!isArmed && !planted) return disarm('get_horizontal');
    }
    if (st.viewMode === 'side') clearBase();
    if (isArmed && wrOk && st.baseLWrist && st.baseRWrist && (dist(lw, st.baseLWrist) > 0.125 || dist(rw, st.baseRWrist) > 0.125)) return disarm('camera_moving', true);
    if (isArmed && !wrOk && bothSh && st.baseShoulderX !== null && Math.abs(avgSX - st.baseShoulderX) > 0.25) return disarm('camera_moving', true);
    st.viewMode = 'front'; st.missingMs = 0;

    let trackY;
    if (anySh && noseOk) trackY = avgSY * 0.65 + nose.y * 0.35;
    else if (anySh) trackY = avgSY;
    else if (noseOk) trackY = nose.y;
    else if (headTopY !== null && st.baseShoulderY !== null && st.baseHeadY !== null) trackY = st.baseShoulderY + (headTopY - st.baseHeadY);
    else if (headTopY !== null) trackY = headTopY;
    else trackY = st.lastTrackY ?? 0.5;
    const armH = (wrOk && anySh) ? ((lw.y + rw.y) / 2 - avgSY) : null;
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      if (armH === null || armH >= 0.08) {
        st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 250) {
          st.phase = 'up'; st.phaseFrames = 0; st.edgeLatchedDown = false; st.baseShoulderY = trackY; st.baseHeadY = headTopY ?? trackY;
          st.lastTrackY = trackY; st.lastTrackDy = 0; st.baseShoulderX = avgSX; st.baseNoseY = noseOk ? nose.y : trackY;
          st.baseArmH = armH; st.baseLWrist = wrOk ? {...lw} : null; st.baseRWrist = wrOk ? {...rw} : null; st.feedbackCode = 'ready_go_down';
        }
      } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'straighten_body'; }
      return;
    }

    if (wrOk && (!st.baseLWrist || !st.baseRWrist)) {
      st.baseLWrist = {...lw}; st.baseRWrist = {...rw};
    }
    st.lastTrackDy = st.lastTrackY !== null ? trackY - st.lastTrackY : 0;
    st.lastTrackY = trackY;
    if (st.phase === 'up' && st.phaseFrames === 0) {
      if (trackY < st.baseShoulderY - 0.004) st.baseShoulderY = st.baseShoulderY * 0.65 + trackY * 0.35;
      if (headTopY !== null && st.baseHeadY !== null && headTopY < st.baseHeadY - 0.004) st.baseHeadY = st.baseHeadY * 0.65 + headTopY * 0.35;
      if (armH !== null && (st.baseArmH === null || armH > st.baseArmH)) {
        st.baseArmH = st.baseArmH !== null ? st.baseArmH * 0.65 + armH * 0.35 : armH;
      }
    }

    const activeAH = st.baseArmH ?? armH;
    let upperArmLen = 0.16;
    if (leftPairOk && rightPairOk) upperArmLen = Math.max(dist(ls, le), dist(rs, re));
    else if (leftPairOk) upperArmLen = dist(ls, le);
    else if (rightPairOk) upperArmLen = dist(rs, re);
    const minDrop = activeAH !== null ? Math.max(0.042, Math.max(0.11, activeAH) * 0.25) : wideSh ? Math.max(0.048, Math.min(0.10, sw * 0.18)) : anyElbowOk ? Math.max(0.045, Math.min(0.10, upperArmLen * 0.32)) : 0.052;
    const drop = trackY - st.baseShoulderY;
    const headOnly = !anySh && !noseOk && headTopY !== null;

    if (st.phase === 'up') {
      if (drop >= minDrop) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2 || (headOnly && drop >= minDrop * 1.15)) {
          st.phase = 'down'; st.phaseFrames = 0; st.edgeLatchedDown = headOnly; st.downEnteredMs = ts; st.feedbackCode = 'push_up';
        }
        else st.feedbackCode = 'go_lower';
      } else {
        st.phaseFrames = 0;
        const low = drop >= minDrop * 0.32;
        st.repStartMs = low ? (st.repStartMs ?? ts) : null;
        st.feedbackCode = low ? 'go_lower' : 'ready_go_down';
      }
      return;
    }
    const reqUpF = st.edgeLatchedDown ? 1 : 2;
    if (trackY <= st.baseShoulderY + minDrop * 0.62) {
      st.phaseFrames += 1;
      const repEl = ts - (st.repStartMs ?? ts), downEl = ts - (st.downEnteredMs ?? ts);
      const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : Infinity;
      if (st.phaseFrames >= reqUpF && repEl >= 300 && downEl >= 50 && sinceLast >= 250) {
        st.phase = 'up'; st.phaseFrames = 0; st.edgeLatchedDown = false; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null;
        st.lastRepAtMs = ts; st.baseShoulderY = st.baseShoulderY * 0.65 + trackY * 0.35;
        st.feedbackCode = 'rep_counted';
      } else st.feedbackCode = 'push_up';
    } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    return;
  }

  if (EXERCISE === 'chair_dips') {
    const nose = lm[0];
    const lS0 = lm[11], rS0 = lm[12];
    const wideFrontDips = vis(lS0, 0.34) && vis(rS0, 0.34) && Math.abs(lS0.x - rS0.x) >= 0.12 && Math.abs(lS0.y - rS0.y) <= Math.max(0.14, Math.abs(lS0.x - rS0.x) * 0.52);
    const side = pickBestUpperSide(lm, 0.35);
    if (!wideFrontDips && side && side.wrist) {
      const { shoulder, elbow, wrist, hip } = side;
      if ((isArmed || wrist.y > shoulder.y + 0.035) && hip.y > shoulder.y + 0.055) {
        if (st.viewMode === 'front') clearBase();
        if (isArmed && st.baseWrist && dist(wrist, st.baseWrist) > 0.11) return disarm('camera_moving', true);
        st.viewMode = 'side'; st.missingMs = 0;
        const eAng = angleDeg(shoulder, elbow, wrist);
        const minDrop = Math.max(0.038, Math.max(0.14, dist(shoulder, hip)) * 0.16);
        if (st.phase === 'disarmed' || st.phase === 'arming') {
          if (eAng >= 134) {
            st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
            if (st.armingMs >= 300) {
              st.phase = 'up'; st.phaseFrames = 0; st.baseShoulderY = shoulder.y; st.baseHipY = hip.y;
              st.baseWrist = {...wrist}; st.feedbackCode = 'ready_go_down';
            }
          } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'straighten_body'; }
          return;
        }
        const sDrop = shoulder.y - st.baseShoulderY, hDrop = hip.y - st.baseHipY;
        if (st.phase === 'up') {
          if ((eAng <= 122 || sDrop >= minDrop * 1.1) && sDrop >= minDrop && hDrop >= minDrop * 0.65) {
            st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
            if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
            else st.feedbackCode = 'go_lower';
          } else {
            st.phaseFrames = 0; st.repStartMs = eAng < 134 ? (st.repStartMs ?? ts) : null;
            st.feedbackCode = eAng < 134 ? 'go_lower' : 'ready_go_down';
          }
          return;
        }
        if (eAng >= 134 && shoulder.y <= st.baseShoulderY + minDrop * 0.55 && hip.y <= st.baseHipY + minDrop * 0.60) {
          st.phaseFrames += 1;
          const repEl = ts - (st.repStartMs ?? ts), downEl = ts - (st.downEnteredMs ?? ts);
          const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : Infinity;
          if (st.phaseFrames >= 2 && repEl >= 320 && downEl >= 60 && sinceLast >= 260) {
            st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null;
            st.lastRepAtMs = ts; st.baseShoulderY = st.baseShoulderY * 0.65 + shoulder.y * 0.35;
            st.baseHipY = st.baseHipY * 0.65 + hip.y * 0.35; st.feedbackCode = 'rep_counted';
          } else st.feedbackCode = 'push_up';
        } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
        return;
      }
    }

    const ls = lm[11], rs = lm[12], lh = lm[23], rh = lm[24];
    const shOk = vis(nose, 0.34) && vis(ls, 0.34) && vis(rs, 0.34);
    const hipsVis = vis(lh, 0.34) && vis(rh, 0.34);
    if (!shOk || (!hipsVis && !(isArmed && st.viewMode === 'front'))) {
      return holdOrDisarm(dt, 'body_not_visible');
    }
    const avgSY = (ls.y + rs.y) / 2, avgSX = (ls.x + rs.x) / 2;
    const avgHY = hipsVis ? (lh.y + rh.y) / 2 : (st.baseHipY ?? avgSY + (st.baseTorsoH ?? 0.22));
    const sw = Math.abs(ls.x - rs.x), tH = hipsVis ? avgHY - avgSY : (st.baseTorsoH ?? 0.22);
    if (!(sw >= 0.07 && Math.abs(ls.y - rs.y) <= Math.max(0.15, sw * 0.55) && (!hipsVis || tH > 0.06))) return disarm('stand_upright');
    const lw = lm[15], rw = lm[16], wVis = vis(lw, 0.40) && vis(rw, 0.40);
    if (!isArmed && wVis && (lw.y + rw.y) / 2 <= avgSY + 0.03) return disarm('stand_upright');
    if (st.viewMode === 'side') clearBase();
    if (isArmed && wVis && st.baseLWrist && st.baseRWrist && (dist(lw, st.baseLWrist) > 0.11 || dist(rw, st.baseRWrist) > 0.11)) return disarm('camera_moving', true);
    if (isArmed && st.baseShoulderX !== null && Math.abs(avgSX - st.baseShoulderX) > 0.18) return disarm('camera_moving', true);
    st.viewMode = 'front'; st.missingMs = 0;
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
      if (st.armingMs >= 300) {
        st.phase = 'up'; st.phaseFrames = 0; st.baseShoulderY = avgSY; st.baseShoulderX = avgSX; st.baseHipY = avgHY;
        st.baseNoseY = nose.y; st.baseTorsoH = tH; st.baseLWrist = wVis ? {...lw} : null; st.baseRWrist = wVis ? {...rw} : null; st.feedbackCode = 'ready_go_down';
      }
      return;
    }
    const minDrop = Math.max(0.035, Math.max(0.14, st.baseTorsoH) * 0.16);
    const sDrop = avgSY - st.baseShoulderY, hDrop = hipsVis ? avgHY - st.baseHipY : sDrop, nDrop = nose.y - st.baseNoseY;
    if (st.phase === 'up') {
      if (sDrop >= minDrop && hDrop >= minDrop * 0.65 && nDrop >= minDrop * 0.55) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
        else st.feedbackCode = 'go_lower';
      } else {
        st.phaseFrames = 0; st.repStartMs = sDrop >= minDrop * 0.35 ? (st.repStartMs ?? ts) : null;
        st.feedbackCode = sDrop >= minDrop * 0.35 ? 'go_lower' : 'ready_go_down';
      }
      return;
    }
    if (avgSY <= st.baseShoulderY + minDrop * 0.55 && (!hipsVis || avgHY <= st.baseHipY + minDrop * 0.60)) {
      st.phaseFrames += 1;
      const repEl = ts - (st.repStartMs ?? ts), downEl = ts - (st.downEnteredMs ?? ts);
      const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : Infinity;
      if (st.phaseFrames >= 2 && repEl >= 320 && downEl >= 60 && sinceLast >= 260) {
        st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null;
        st.lastRepAtMs = ts; st.baseShoulderY = st.baseShoulderY * 0.65 + avgSY * 0.35;
        st.baseHipY = hipsVis ? st.baseHipY * 0.65 + avgHY * 0.35 : st.baseHipY;
        st.baseNoseY = st.baseNoseY * 0.65 + nose.y * 0.35; st.feedbackCode = 'rep_counted';
      } else st.feedbackCode = 'push_up';
    } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    return;
  }

  if (EXERCISE === 'squats' || EXERCISE === 'lunges') {
    const side = pickBestUpperSide(lm, 0.35);
    if (side && side.knee && side.ankle) {
      const { shoulder, hip, knee, ankle } = side;
      if (!(hip.y > shoulder.y + 0.08 && ankle.y > knee.y + 0.04)) return disarm('stand_upright');
      if (isArmed && st.baseAnkle && dist(ankle, st.baseAnkle) > 0.14) return disarm('camera_moving', true);
      st.viewMode = 'side'; st.missingMs = 0;
      const kAng = angleDeg(hip, knee, ankle);
      if (st.phase === 'disarmed' || st.phase === 'arming') {
        if (kAng >= 142) {
          st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
          if (st.armingMs >= 300) { st.phase = 'up'; st.phaseFrames = 0; st.baseHipY = hip.y; st.baseAnkle = {...ankle}; st.feedbackCode = 'ready_go_down'; }
        } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'stand_upright'; }
        return;
      }
      const hDrop = hip.y - st.baseHipY;
      if (st.phase === 'up') {
        if ((kAng <= 118 && hDrop >= 0.042) || hDrop >= 0.055) {
          st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
          if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
          else st.feedbackCode = 'go_lower';
        } else { st.phaseFrames = 0; st.repStartMs = kAng < 140 ? (st.repStartMs ?? ts) : null; st.feedbackCode = kAng < 140 ? 'go_lower' : 'ready_go_down'; }
        return;
      }
      if (kAng >= 140 && hip.y <= st.baseHipY + 0.05) {
        st.phaseFrames += 1;
        if (st.phaseFrames >= 2 && ts - (st.repStartMs ?? ts) >= 360 && ts - (st.downEnteredMs ?? ts) >= 60) {
          st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null; st.feedbackCode = 'rep_counted';
        }
      } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
      return;
    }

    const ls = lm[11], rs = lm[12], lh = lm[23], rh = lm[24], lk = lm[25], rk = lm[26];
    if (!(vis(ls, 0.34) && vis(rs, 0.34) && vis(lh, 0.34) && vis(rh, 0.34) && vis(lk, 0.34) && vis(rk, 0.34))) return holdOrDisarm(dt, 'body_not_visible');
    const avgSY = (ls.y + rs.y) / 2, avgSX = (ls.x + rs.x) / 2, avgHY = (lh.y + rh.y) / 2, tH = avgHY - avgSY;
    if (tH <= 0.08) return disarm('stand_upright');
    if (isArmed && st.baseShoulderX !== null && Math.abs(avgSX - st.baseShoulderX) > 0.16) return disarm('camera_moving', true);
    st.viewMode = 'front'; st.missingMs = 0;
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
      if (st.armingMs >= 300) { st.phase = 'up'; st.phaseFrames = 0; st.baseShoulderY = avgSY; st.baseShoulderX = avgSX; st.baseHipY = avgHY; st.baseTorsoH = tH; st.feedbackCode = 'ready_go_down'; }
      return;
    }
    const minDrop = Math.max(0.045, Math.max(0.14, st.baseTorsoH) * 0.20);
    const sDrop = avgSY - st.baseShoulderY, hDrop = avgHY - st.baseHipY;
    if (st.phase === 'up') {
      if (hDrop >= minDrop && sDrop >= minDrop * 0.80) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
        else st.feedbackCode = 'go_lower';
      } else { st.phaseFrames = 0; st.repStartMs = sDrop >= minDrop * 0.35 ? (st.repStartMs ?? ts) : null; st.feedbackCode = sDrop >= minDrop * 0.35 ? 'go_lower' : 'ready_go_down'; }
      return;
    }
    if (avgSY <= st.baseShoulderY + minDrop * 0.52 && avgHY <= st.baseHipY + minDrop * 0.56) {
      st.phaseFrames += 1;
      if (st.phaseFrames >= 2 && ts - (st.repStartMs ?? ts) >= 360 && ts - (st.downEnteredMs ?? ts) >= 60) {
        st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null; st.feedbackCode = 'rep_counted';
      }
    } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    return;
  }

  if (EXERCISE === 'situps') {
    const side = pickBestUpperSide(lm, 0.35);
    if (!side || !side.knee) return holdOrDisarm(dt, 'body_not_visible');
    if (isArmed && side.ankle && st.baseAnkle && dist(side.ankle, st.baseAnkle) > 0.14) return disarm('camera_moving', true);
    st.viewMode = 'side'; st.missingMs = 0;
    const hAng = angleDeg(side.shoulder, side.hip, side.knee);
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      if (hAng >= 112) {
        st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 350) { st.phase = 'down'; st.phaseFrames = 0; st.baseAnkle = side.ankle ? {...side.ankle} : null; st.feedbackCode = 'push_up'; }
      } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'lie_flat'; }
      return;
    }
    if (st.phase === 'down') {
      if (hAng <= 88) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2) { st.phase = 'up'; st.phaseFrames = 0; st.feedbackCode = 'lie_flat'; }
      } else { st.phaseFrames = 0; st.repStartMs = hAng < 108 ? (st.repStartMs ?? ts) : null; st.feedbackCode = 'push_up'; }
      return;
    }
    if (hAng >= 112) {
      st.phaseFrames += 1;
      if (st.phaseFrames >= 2 && ts - (st.repStartMs ?? ts) >= 360) {
        st.phase = 'down'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.feedbackCode = 'rep_counted';
      }
    } else { st.phaseFrames = 0; st.feedbackCode = 'lie_flat'; }
    return;
  }

  // high_knees
  if (EXERCISE === 'high_knees') {
    const ls = lm[11], rs = lm[12], lh = lm[23], rh = lm[24], lk = lm[25], rk = lm[26];
    const ok = (vis(ls,0.34)||vis(rs,0.34)) && (vis(lh,0.34)||vis(rh,0.34)) && (vis(lk,0.34)||vis(rk,0.34));
    if (!ok) return holdOrDisarm(dt, 'body_not_visible');
    const avgSY = (vis(ls,0.34)&&vis(rs,0.34)) ? (ls.y+rs.y)/2 : vis(ls,0.34) ? ls.y : rs.y;
    const avgSX = (vis(ls,0.34)&&vis(rs,0.34)) ? (ls.x+rs.x)/2 : vis(ls,0.34) ? ls.x : rs.x;
    const avgHY = (vis(lh,0.34)&&vis(rh,0.34)) ? (lh.y+rh.y)/2 : vis(lh,0.34) ? lh.y : rh.y;
    const torsoH = avgHY - avgSY;
    if (torsoH <= 0.08) return disarm('stand_upright');
    if (isArmed && st.baseShoulderX !== null && Math.abs(avgSX - st.baseShoulderX) > 0.22) return disarm('camera_moving', true);
    const lKY = vis(lk,0.34) ? lk.y : avgHY + 0.20;
    const rKY = vis(rk,0.34) ? rk.y : avgHY + 0.20;
    const kneeUp = Math.min(lKY, rKY) <= avgHY + Math.max(0.068, torsoH * 0.28);
    const bothLow = lKY >= avgHY + Math.max(0.095, torsoH * 0.40) && rKY >= avgHY + Math.max(0.095, torsoH * 0.40);
    st.viewMode = (vis(ls,0.34)&&vis(rs,0.34)) ? 'front' : 'side'; st.missingMs = 0;
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      if (bothLow) {
        st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 250) { st.phase = 'up'; st.phaseFrames = 0; st.baseShoulderX = avgSX; st.baseHipY = avgHY; st.feedbackCode = 'ready_go_down'; }
      } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'stand_upright'; }
      return;
    }
    if (st.phase === 'up') {
      if (kneeUp) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
      } else { st.phaseFrames = 0; st.feedbackCode = 'ready_go_down'; }
      return;
    }
    if (bothLow) {
      st.phaseFrames += 1;
      const sinceLast = st.lastRepAtMs !== null ? ts - st.lastRepAtMs : 1e9;
      if (st.phaseFrames >= 1 && ts - (st.repStartMs ?? ts) >= 200 && sinceLast >= 180) {
        st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null; st.lastRepAtMs = ts; st.feedbackCode = 'rep_counted';
      }
    } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    return;
  }

  // burpees
  if (EXERCISE === 'burpees') {
    const ls = lm[11], rs = lm[12], lh = lm[23], rh = lm[24], lw = lm[15], rw = lm[16];
    if (!(vis(ls,0.30)||vis(rs,0.30)) || !(vis(lh,0.30)||vis(rh,0.30))) return holdOrDisarm(dt, 'body_not_visible', 2600);
    const avgSY = (vis(ls,0.30)&&vis(rs,0.30)) ? (ls.y+rs.y)/2 : vis(ls,0.30) ? ls.y : rs.y;
    const avgSX = (vis(ls,0.30)&&vis(rs,0.30)) ? (ls.x+rs.x)/2 : vis(ls,0.30) ? ls.x : rs.x;
    const avgHY = (vis(lh,0.30)&&vis(rh,0.30)) ? (lh.y+rh.y)/2 : vis(lh,0.30) ? lh.y : rh.y;
    const avgHX = (vis(lh,0.30)&&vis(rh,0.30)) ? (lh.x+rh.x)/2 : vis(lh,0.30) ? lh.x : rh.x;
    const dxT = Math.abs(avgSX - avgHX), dyT = avgHY - avgSY;
    const upright = dyT > 0.08 && dyT > dxT * 0.9;
    const handsUp = (vis(lw,0.30) && lw.y < avgSY - 0.02) || (vis(rw,0.30) && rw.y < avgSY - 0.02);
    st.viewMode = (vis(ls,0.30)&&vis(rs,0.30)) ? 'front' : 'side'; st.missingMs = 0;
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      if (upright) {
        st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 300) { st.phase = 'up'; st.phaseFrames = 0; st.baseShoulderY = avgSY; st.baseHipY = avgHY; st.feedbackCode = 'ready_go_down'; }
      } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'stand_upright'; }
      return;
    }
    const baseSY = st.baseShoulderY ?? avgSY, baseHY = st.baseHipY ?? avgHY;
    const dropped = avgSY >= baseHY - 0.04 || (dxT > Math.abs(dyT) * 0.85 && avgSY >= baseSY + 0.14);
    if (st.phase === 'up') {
      if (dropped) {
        st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
        if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.downEnteredMs = ts; st.feedbackCode = 'push_up'; }
        else st.feedbackCode = 'go_lower';
      } else { st.phaseFrames = 0; const low = avgSY > baseSY + 0.07; st.repStartMs = low ? (st.repStartMs ?? ts) : null; st.feedbackCode = low ? 'go_lower' : 'ready_go_down'; }
      return;
    }
    if (upright && avgSY <= baseSY + 0.065 && (handsUp || avgSY <= baseSY - 0.015)) {
      st.phaseFrames += 1;
      if (st.phaseFrames >= 2 && ts - (st.repStartMs ?? ts) >= 650 && ts - (st.downEnteredMs ?? ts) >= 100) {
        st.phase = 'up'; st.phaseFrames = 0; st.reps += 1; st.repStartMs = null; st.downEnteredMs = null; st.lastRepAtMs = ts; st.feedbackCode = 'rep_counted';
      } else st.feedbackCode = 'push_up';
    } else { st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    return;
  }

  // wall_sit_seconds
  if (EXERCISE === 'wall_sit_seconds') {
    const side = pickBestUpperSide(lm, 0.35);
    const ls = lm[11], rs = lm[12], lh = lm[23], rh = lm[24], lk = lm[25], rk = lm[26];
    let ok = false, curY = 0, view = 'side';
    if (side && side.knee && side.ankle) {
      const up = side.hip.y > side.shoulder.y + 0.07 && Math.abs(side.shoulder.x - side.hip.x) < Math.abs(side.shoulder.y - side.hip.y) * 0.85;
      const kAng = angleDeg(side.hip, side.knee, side.ankle);
      ok = up && kAng >= 62 && kAng <= 128 && Math.abs(side.hip.y - side.knee.y) <= 0.14;
      curY = side.hip.y; view = 'side';
    } else if (vis(ls,0.34)&&vis(rs,0.34)&&vis(lh,0.34)&&vis(rh,0.34)&&vis(lk,0.34)&&vis(rk,0.34)) {
      const avgSY = (ls.y+rs.y)/2, avgHY = (lh.y+rh.y)/2, avgKY = (lk.y+rk.y)/2, torsoH = avgHY - avgSY;
      ok = torsoH > 0.08 && (avgKY - avgHY) <= Math.max(0.11, torsoH * 0.52) && avgKY >= avgHY - 0.06;
      curY = avgHY; view = 'front';
    } else return holdOrDisarm(dt, 'body_not_visible', 1400);
    if (!ok) return disarm('go_lower');
    st.viewMode = view; st.missingMs = 0;
    const dy = st.lastTrackY !== null ? Math.abs(curY - st.lastTrackY) : 0;
    st.lastTrackY = curY;
    if (st.phase === 'disarmed' || st.phase === 'arming') {
      const anchorY = st.plankAnchorY ?? curY;
      if (dy > 0.020 || Math.abs(curY - anchorY) > 0.042) {
        st.phase = 'arming'; st.armingMs = 0; st.plankAnchorY = curY; st.feedbackCode = 'hold_to_arm';
      } else {
        st.phase = 'arming'; st.armingMs += dt; st.plankAnchorY = anchorY * 0.7 + curY * 0.3; st.feedbackCode = 'hold_to_arm';
        if (st.armingMs >= 700) { st.phase = 'up'; st.baseHipY = curY; st.feedbackCode = 'ready_go_down'; }
      }
    } else {
      const baseY = st.baseHipY ?? curY;
      if (dy > 0.024 || Math.abs(curY - baseY) > 0.085) return disarm('straighten_body');
      st.holdMs += dt; st.reps = Math.floor(st.holdMs / 1000); st.feedbackCode = 'ready_go_down';
    }
    return;
  }

  // jumping_jacks
  const req = [11,12,15,16,23,24];
  if (!req.every(i => vis(lm[i], 0.34))) return holdOrDisarm(dt, 'body_not_visible');
  if (lm[23].y <= lm[11].y + 0.08) return disarm('stand_upright');
  const wUp = lm[15].y < lm[11].y && lm[16].y < lm[12].y;
  const wDn = lm[15].y > lm[11].y + 0.04 && lm[16].y > lm[12].y + 0.04;
  const aOk = vis(lm[27], 0.34) && vis(lm[28], 0.34);
  const aSp = aOk ? Math.abs(lm[27].x - lm[28].x) : 0, hSp = Math.max(0.04, Math.abs(lm[23].x - lm[24].x));
  st.viewMode = 'front'; st.missingMs = 0;
  if (st.phase === 'disarmed' || st.phase === 'arming') {
    if (wDn && (!aOk || aSp < hSp * 1.45)) {
      st.phase = 'arming'; st.armingMs += dt; st.feedbackCode = 'hold_to_arm';
      if (st.armingMs >= 300) { st.phase = 'up'; st.phaseFrames = 0; st.feedbackCode = 'ready_go_down'; }
    } else { st.phase = 'arming'; st.armingMs = 0; st.feedbackCode = 'stand_upright'; }
    return;
  }
  if (st.phase === 'up') {
    if (wUp && (!aOk || aSp > hSp * 1.25)) {
      st.phaseFrames += 1; st.repStartMs = st.repStartMs ?? ts;
      if (st.phaseFrames >= 2) { st.phase = 'down'; st.phaseFrames = 0; st.feedbackCode = 'push_up'; }
    } else st.phaseFrames = 0;
    return;
  }
  if (wDn && (!aOk || aSp < hSp * 1.45)) {
    st.phaseFrames += 1;
    if (st.phaseFrames >= 2 && ts - (st.repStartMs ?? ts) >= 300) {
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
      landmarker = await vision.PoseLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: model, delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.25, minPosePresenceConfidence: 0.25, minTrackingConfidence: 0.25 });
    } catch {
      landmarker = await vision.PoseLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: model, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.25, minPosePresenceConfidence: 0.25, minTrackingConfidence: 0.25 });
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
          armPct: st.phase === 'arming' ? Math.min(100, Math.round((st.armingMs / ((EXERCISE === 'plank_seconds' || EXERCISE === 'wall_sit_seconds') ? 700 : (EXERCISE === 'pushups' || EXERCISE === 'high_knees') ? 250 : 300)) * 100)) : (st.phase === 'up' || st.phase === 'down') ? 100 : 0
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
            if (a && b && (a.visibility ?? 0) >= 0.25 && (b.visibility ?? 0) >= 0.25) {
              ctx.beginPath(); ctx.moveTo(a.x * c.width, a.y * c.height); ctx.lineTo(b.x * c.width, b.y * c.height); ctx.stroke();
            }
          }
          ctx.fillStyle = col;
          for (const pt of pts) {
            if ((pt.visibility ?? 0) >= 0.25) {
              ctx.beginPath(); ctx.arc(pt.x * c.width, pt.y * c.height, 4.5, 0, Math.PI * 2); ctx.fill();
            }
          }
          const nosePt = pts[0];
          if (nosePt && (nosePt.visibility ?? 0) >= 0.25) {
            ctx.beginPath(); ctx.arc(nosePt.x * c.width, nosePt.y * c.height, 7, 0, Math.PI * 2); ctx.stroke();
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
