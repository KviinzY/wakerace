import { PoseExerciseKind } from './types';

export interface Landmark2D {
  x: number;
  y: number;
  visibility?: number;
}

export type PosePhase = 'disarmed' | 'arming' | 'up' | 'down';
export type PoseViewMode = 'none' | 'side' | 'front';

export type PoseFeedbackCode =
  | 'camera_moving'
  | 'body_not_visible'
  | 'get_horizontal'
  | 'straighten_body'
  | 'stand_upright'
  | 'lie_flat'
  | 'hold_to_arm'
  | 'ready_go_down'
  | 'go_lower'
  | 'push_up'
  | 'rep_counted';

export interface PoseTrackerState {
  phase: PosePhase;
  viewMode: PoseViewMode;
  reps: number;
  holdMs: number;
  armingMs: number;
  missingMs: number;
  phaseFrames: number;
  lastTimestampMs: number | null;
  repStartMs: number | null;
  downEnteredMs: number | null;
  lastRepAtMs: number | null;
  baselineShoulderY: number | null;
  baselineShoulderX: number | null;
  baselineNoseY: number | null;
  baselineArmHeight: number | null;
  baselineTorsoH: number | null;
  baselineHipY: number | null;
  baselineWrist: { x: number; y: number } | null;
  baselineLeftWrist: { x: number; y: number } | null;
  baselineRightWrist: { x: number; y: number } | null;
  baselineAnkle: { x: number; y: number } | null;
  baselineHeadY: number | null;
  plankAnchorY: number | null;
  lastTrackY: number | null;
  lastTrackDy: number;
  edgeLatchedDown: boolean;
  isAligned: boolean;
  feedbackCode: PoseFeedbackCode;
  smoothedLandmarks: Landmark2D[] | null;
}

export function createInitialPoseState(): PoseTrackerState {
  return {
    phase: 'disarmed',
    viewMode: 'none',
    reps: 0,
    holdMs: 0,
    armingMs: 0,
    missingMs: 0,
    phaseFrames: 0,
    lastTimestampMs: null,
    repStartMs: null,
    downEnteredMs: null,
    lastRepAtMs: null,
    baselineShoulderY: null,
    baselineShoulderX: null,
    baselineNoseY: null,
    baselineArmHeight: null,
    baselineTorsoH: null,
    baselineHipY: null,
    baselineWrist: null,
    baselineLeftWrist: null,
    baselineRightWrist: null,
    baselineAnkle: null,
    baselineHeadY: null,
    plankAnchorY: null,
    lastTrackY: null,
    lastTrackDy: 0,
    edgeLatchedDown: false,
    isAligned: false,
    feedbackCode: 'body_not_visible',
    smoothedLandmarks: null,
  };
}

export function calculateAngleDeg(a: Landmark2D, b: Landmark2D, c: Landmark2D): number {
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs((radians * 180.0) / Math.PI);
  if (angle > 180.0) {
    angle = 360.0 - angle;
  }
  return angle;
}

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Checks landmark visibility with generous vertical & horizontal bounds [-0.18..1.18] x [-0.28..1.28]
 * so deep reps cropping head/shoulders at top or lower body at bottom still track cleanly.
 */
export function isJointVisible(pt: Landmark2D | undefined, minVis = 0.42): pt is Landmark2D {
  if (!pt) return false;
  const vis = pt.visibility ?? 0;
  return vis >= minVis && pt.x >= -0.18 && pt.x <= 1.18 && pt.y >= -0.28 && pt.y <= 1.28;
}

export interface UpperSideJoints {
  shoulder: Landmark2D;
  elbow: Landmark2D;
  hip: Landmark2D;
  wrist: Landmark2D | null;
  knee: Landmark2D | null;
  ankle: Landmark2D | null;
}

function pickBestUpperSide(landmarks: Landmark2D[], minVis = 0.35): UpperSideJoints | null {
  const leftReq = [11, 13, 23] as const;
  const rightReq = [12, 14, 24] as const;

  const leftOk = leftReq.every((i) => isJointVisible(landmarks[i], minVis));
  const rightOk = rightReq.every((i) => isJointVisible(landmarks[i], minVis));

  const minLeft = leftOk ? Math.min(...leftReq.map((i) => landmarks[i].visibility ?? 0)) : -1;
  const minRight = rightOk ? Math.min(...rightReq.map((i) => landmarks[i].visibility ?? 0)) : -1;

  if (!leftOk && !rightOk) return null;
  const useRight = minRight >= minLeft;
  const s = landmarks[useRight ? 12 : 11];
  const e = landmarks[useRight ? 14 : 13];
  const w = landmarks[useRight ? 16 : 15];
  const h = landmarks[useRight ? 24 : 23];
  const k = landmarks[useRight ? 26 : 25];
  const a = landmarks[useRight ? 28 : 27];

  return {
    shoulder: s,
    elbow: e,
    hip: h,
    wrist: isJointVisible(w, minVis) ? w : null,
    knee: isJointVisible(k, minVis) ? k : null,
    ankle: isJointVisible(a, minVis) ? a : null,
  };
}

function smoothLandmarks(prev: Landmark2D[] | null, raw: Landmark2D[]): Landmark2D[] {
  if (!prev || prev.length !== raw.length) {
    return raw.map((p) => ({ ...p }));
  }
  const alpha = 0.62;
  return raw.map((p, i) => {
    const rawVis = p.visibility ?? 0;
    const prevVis = prev[i].visibility ?? 0;
    if (rawVis < 0.25) {
      return { x: prev[i].x, y: prev[i].y, visibility: p.visibility };
    }
    if (prevVis < 0.25) {
      return { x: p.x, y: p.y, visibility: p.visibility };
    }
    return {
      x: prev[i].x * (1 - alpha) + p.x * alpha,
      y: prev[i].y * (1 - alpha) + p.y * alpha,
      visibility: p.visibility,
    };
  });
}

export function getHeadTopY(landmarks: Landmark2D[]): number | null {
  let sum = 0;
  let cnt = 0;
  for (let i = 0; i <= 8; i++) {
    const pt = landmarks[i];
    if (pt && (pt.visibility ?? 0) >= 0.20 && pt.y >= -0.25 && pt.y <= 1.25 && pt.x >= -0.18 && pt.x <= 1.18) {
      sum += pt.y;
      cnt += 1;
    }
  }
  return cnt > 0 ? sum / cnt : null;
}

function clearBaselines(next: PoseTrackerState): void {
  next.phase = 'disarmed';
  next.armingMs = 0;
  next.phaseFrames = 0;
  next.repStartMs = null;
  next.downEnteredMs = null;
  next.baselineShoulderY = null;
  next.baselineShoulderX = null;
  next.baselineNoseY = null;
  next.baselineArmHeight = null;
  next.baselineTorsoH = null;
  next.baselineHipY = null;
  next.baselineWrist = null;
  next.baselineLeftWrist = null;
  next.baselineRightWrist = null;
  next.baselineAnkle = null;
  next.baselineHeadY = null;
  next.plankAnchorY = null;
  next.lastTrackY = null;
  next.lastTrackDy = 0;
  next.edgeLatchedDown = false;
}

function disarm(
  next: PoseTrackerState,
  feedbackCode: PoseFeedbackCode,
  resetSmooth = false
): PoseTrackerState {
  clearBaselines(next);
  next.viewMode = 'none';
  next.missingMs = 0;
  next.isAligned = false;
  next.feedbackCode = feedbackCode;
  if (resetSmooth) next.smoothedLandmarks = null;
  return next;
}

/**
 * Preserves active 'up'/'down' tracking across brief frame occlusion or temporary edge exit
 * so vertical top/bottom cropping never loses rep progress.
 */
function holdOrDisarm(
  prev: PoseTrackerState,
  next: PoseTrackerState,
  dt: number,
  feedbackCode: PoseFeedbackCode,
  graceMs = 2200
): PoseTrackerState {
  if ((prev.phase === 'up' || prev.phase === 'down') && prev.missingMs + dt < graceMs) {
    next.missingMs = prev.missingMs + dt;
    next.feedbackCode = prev.phase === 'down' ? 'push_up' : prev.feedbackCode;
    return next;
  }
  return disarm(next, feedbackCode);
}

/**
 * Handles vertical top/bottom edge exits while armed during push-ups so descending below the
 * bottom edge (even rapidly or until only head/eyes peek) latches 'down', and pushing above the
 * top edge counts the rep instead of losing progress.
 */
function handlePushupEdgeLoss(
  prev: PoseTrackerState,
  next: PoseTrackerState,
  dt: number,
  timestampMs: number,
  landmarks?: Landmark2D[]
): PoseTrackerState {
  if ((prev.phase !== 'up' && prev.phase !== 'down') || prev.missingMs + dt >= 3400) {
    return holdOrDisarm(prev, next, dt, 'body_not_visible', 3400);
  }

  const baseY = prev.baselineShoulderY;
  const lastY = prev.lastTrackY;
  const headTopY = landmarks ? getHeadTopY(landmarks) : null;
  const midPts = landmarks
    ? [landmarks[13], landmarks[14], landmarks[23], landmarks[24]].filter((p) =>
        isJointVisible(p, 0.25)
      )
    : [];
  const topCroppedMidHigh =
    midPts.length > 0 && midPts.reduce((acc, p) => acc + p.y, 0) / midPts.length <= 0.45;

  const rapidDescent = prev.lastTrackDy >= 0.012;
  const dippedViaHead =
    headTopY !== null &&
    (headTopY >= 0.62 || (prev.baselineHeadY !== null && headTopY - prev.baselineHeadY >= 0.045));
  const droppedLowBeforeExit =
    baseY !== null && lastY !== null && (lastY - baseY >= 0.020 || lastY >= 0.60);

  if (prev.phase === 'up' && (droppedLowBeforeExit || rapidDescent || dippedViaHead)) {
    next.phase = 'down';
    next.phaseFrames = 0;
    next.edgeLatchedDown = true;
    next.downEnteredMs = prev.downEnteredMs ?? timestampMs;
    next.repStartMs = prev.repStartMs ?? timestampMs;
    next.missingMs = prev.missingMs + dt;
    next.feedbackCode = 'push_up';
    return next;
  }

  if (
    prev.phase === 'down' &&
    baseY !== null &&
    lastY !== null &&
    (lastY <= baseY + 0.045 || lastY <= 0.30 || topCroppedMidHigh)
  ) {
    const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
    const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
    const sinceLastRep =
      prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
    if (repElapsed >= 300 && downElapsed >= 50 && sinceLastRep >= 250) {
      next.phase = 'up';
      next.phaseFrames = 0;
      next.edgeLatchedDown = false;
      next.reps += 1;
      next.repStartMs = null;
      next.downEnteredMs = null;
      next.lastRepAtMs = timestampMs;
      next.missingMs = prev.missingMs + dt;
      next.feedbackCode = 'rep_counted';
      return next;
    }
    next.missingMs = prev.missingMs + dt;
    next.feedbackCode = 'push_up';
    return next;
  }

  return holdOrDisarm(prev, next, dt, 'body_not_visible', 3400);
}

/**
 * Adaptive anti-cheat pose tracker for pushups, plank_seconds, chair_dips,
 * squats, situps, and jumping_jacks. Supports deep reps, partial-body close-up framing,
 * occluded front-facing wrists (for chair dips), and brief frame occlusion grace,
 * while strictly rejecting phone shaking and wrong postures.
 */
export function stepPoseTracker(
  prev: PoseTrackerState,
  exercise: PoseExerciseKind,
  rawLandmarks: Landmark2D[],
  timestampMs: number,
  cameraMoving = false
): PoseTrackerState {
  const dt = prev.lastTimestampMs !== null ? Math.max(0, timestampMs - prev.lastTimestampMs) : 0;
  const next: PoseTrackerState = {
    ...prev,
    lastTimestampMs: timestampMs,
  };

  if (cameraMoving) {
    return disarm(next, 'camera_moving', true);
  }

  if (rawLandmarks.length < 25) {
    if (exercise === 'pushups' && (prev.phase === 'up' || prev.phase === 'down')) {
      return handlePushupEdgeLoss(prev, next, dt, timestampMs);
    }
    return holdOrDisarm(prev, next, dt, 'body_not_visible');
  }

  const landmarks = smoothLandmarks(prev.smoothedLandmarks, rawLandmarks);
  next.smoothedLandmarks = landmarks;
  const isArmed = prev.phase === 'up' || prev.phase === 'down';

  // =========================================================================
  // PLANK HOLD (Strict Stationary Horizontal Anti-Squat & Anti-Descent)
  // =========================================================================
  if (exercise === 'plank_seconds') {
    const nose = landmarks[0];
    const noseOk = isJointVisible(nose, 0.32);
    const lS = landmarks[11];
    const rS = landmarks[12];
    const bothShouldersWideFront =
      isJointVisible(lS, 0.34) &&
      isJointVisible(rS, 0.34) &&
      Math.abs(lS.x - rS.x) >= 0.12 &&
      Math.abs(lS.y - rS.y) <= Math.max(0.16, Math.abs(lS.x - rS.x) * 0.55);
    const frontSW = bothShouldersWideFront ? Math.abs(lS.x - rS.x) : 0;

    const side = pickBestUpperSide(landmarks, 0.35);
    const hasHorizontalAnkle =
      !!side?.ankle && Math.abs(side.shoulder.x - side.ankle.x) > Math.max(0.24, frontSW * 1.12);

    // Side Plank Branch
    if (noseOk && side && (!bothShouldersWideFront || hasHorizontalAnkle)) {
      const { shoulder, elbow, wrist, hip, knee, ankle } = side;
      const dxTorso = Math.abs(shoulder.x - hip.x);
      const dyTorso = Math.abs(shoulder.y - hip.y);
      let sidePlankOk = dxTorso > dyTorso * 1.15;

      if (knee) {
        sidePlankOk = sidePlankOk && calculateAngleDeg(shoulder, hip, knee) >= 135;
      }
      if (ankle) {
        sidePlankOk =
          sidePlankOk &&
          Math.abs(shoulder.x - ankle.x) > Math.abs(shoulder.y - ankle.y) * 1.25 &&
          calculateAngleDeg(shoulder, hip, ankle) >= 142;
      }

      const armSupportOk =
        elbow.y > shoulder.y + 0.03 || (wrist !== null && wrist.y > shoulder.y + 0.04);

      if (!sidePlankOk || !armSupportOk) {
        return disarm(next, 'get_horizontal');
      }

      if (prev.viewMode === 'front') {
        clearBaselines(next);
      }

      if (isArmed && wrist && prev.baselineWrist && dist2D(wrist, prev.baselineWrist) > 0.12) {
        return disarm(next, 'camera_moving', true);
      }
      if (isArmed && ankle && prev.baselineAnkle && dist2D(ankle, prev.baselineAnkle) > 0.12) {
        return disarm(next, 'camera_moving', true);
      }

      next.viewMode = 'side';
      next.isAligned = true;
      next.missingMs = 0;

      const curY = shoulder.y;
      const dy = prev.lastTrackY !== null ? Math.abs(curY - prev.lastTrackY) : 0;
      next.lastTrackY = curY;

      if (next.phase === 'disarmed' || next.phase === 'arming') {
        const anchorY = prev.plankAnchorY ?? curY;
        const movingTooMuch = dy > 0.020 || Math.abs(curY - anchorY) > 0.042;
        if (movingTooMuch) {
          next.phase = 'arming';
          next.armingMs = 0;
          next.plankAnchorY = curY;
          next.feedbackCode = 'hold_to_arm';
        } else {
          const armMs = next.armingMs + dt;
          next.phase = 'arming';
          next.armingMs = armMs;
          next.plankAnchorY = anchorY * 0.7 + curY * 0.3;
          next.feedbackCode = 'hold_to_arm';
          if (armMs >= 700) {
            next.phase = 'up';
            next.baselineShoulderY = curY;
            next.baselineWrist = wrist ? { x: wrist.x, y: wrist.y } : null;
            next.baselineAnkle = ankle ? { x: ankle.x, y: ankle.y } : null;
            next.feedbackCode = 'ready_go_down';
          }
        }
      } else {
        const baseY = prev.baselineShoulderY ?? curY;
        if (dy > 0.024 || Math.abs(curY - baseY) > 0.085) {
          return disarm(next, 'straighten_body');
        }
        next.holdMs += dt;
        next.reps = Math.floor(next.holdMs / 1000);
        next.feedbackCode = 'ready_go_down';
      }
      return next;
    }

    // Front Plank Branch (requires shoulders + elbows + either wrists OR confident flat hips)
    const lElbow = landmarks[13];
    const rElbow = landmarks[14];
    const lWrist = landmarks[15];
    const rWrist = landmarks[16];
    const lHip = landmarks[23];
    const rHip = landmarks[24];
    const lKnee = landmarks[25];
    const rKnee = landmarks[26];

    const shouldersOk = isJointVisible(lS, 0.34) && isJointVisible(rS, 0.34);
    const elbowsOk = isJointVisible(lElbow, 0.34) && isJointVisible(rElbow, 0.34);
    const wristsOk = isJointVisible(lWrist, 0.34) && isJointVisible(rWrist, 0.34);
    const hipsOk = isJointVisible(lHip, 0.45) && isJointVisible(rHip, 0.45);
    const kneesOk = isJointVisible(lKnee, 0.45) && isJointVisible(rKnee, 0.45);

    if (!shouldersOk || !elbowsOk || (!wristsOk && !hipsOk)) {
      return holdOrDisarm(prev, next, dt, 'body_not_visible', 1400);
    }

    const avgShoulderY = (lS.y + rS.y) / 2;
    const avgShoulderX = (lS.x + rS.x) / 2;
    const avgElbowY = (lElbow.y + rElbow.y) / 2;
    const shoulderWidth = Math.abs(lS.x - rS.x);
    const levelShoulders =
      shoulderWidth >= 0.11 &&
      Math.abs(lS.y - rS.y) <= Math.max(0.16, shoulderWidth * 0.55);

    if (!levelShoulders || avgElbowY < avgShoulderY + 0.015) {
      return disarm(next, 'get_horizontal');
    }

    if (hipsOk) {
      const avgHipY = (lHip.y + rHip.y) / 2;
      if (avgHipY - avgShoulderY > Math.max(0.16, shoulderWidth * 0.68)) {
        return disarm(next, 'get_horizontal');
      }
      if (kneesOk) {
        const avgKneeY = (lKnee.y + rKnee.y) / 2;
        if (Math.abs(avgKneeY - avgHipY) <= 0.12 && avgHipY > avgShoulderY + 0.09) {
          return disarm(next, 'get_horizontal');
        }
      }
    }

    if (prev.viewMode === 'side') {
      clearBaselines(next);
    }
    if (
      isArmed &&
      wristsOk &&
      prev.baselineLeftWrist &&
      prev.baselineRightWrist &&
      (dist2D(lWrist, prev.baselineLeftWrist) > 0.12 ||
        dist2D(rWrist, prev.baselineRightWrist) > 0.12)
    ) {
      return disarm(next, 'camera_moving', true);
    }
    if (
      isArmed &&
      prev.baselineShoulderX !== null &&
      Math.abs(avgShoulderX - prev.baselineShoulderX) > 0.20
    ) {
      return disarm(next, 'camera_moving', true);
    }

    next.viewMode = 'front';
    next.isAligned = true;
    next.missingMs = 0;

    const curY = avgShoulderY;
    const dy = prev.lastTrackY !== null ? Math.abs(curY - prev.lastTrackY) : 0;
    next.lastTrackY = curY;

    if (next.phase === 'disarmed' || next.phase === 'arming') {
      const anchorY = prev.plankAnchorY ?? curY;
      const movingTooMuch = dy > 0.020 || Math.abs(curY - anchorY) > 0.042;
      if (movingTooMuch) {
        next.phase = 'arming';
        next.armingMs = 0;
        next.plankAnchorY = curY;
        next.feedbackCode = 'hold_to_arm';
      } else {
        const armMs = next.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.plankAnchorY = anchorY * 0.7 + curY * 0.3;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 700) {
          next.phase = 'up';
          next.baselineShoulderY = curY;
          next.baselineShoulderX = avgShoulderX;
          next.baselineLeftWrist = wristsOk ? { x: lWrist.x, y: lWrist.y } : null;
          next.baselineRightWrist = wristsOk ? { x: rWrist.x, y: rWrist.y } : null;
          next.feedbackCode = 'ready_go_down';
        }
      }
    } else {
      const baseY = prev.baselineShoulderY ?? curY;
      if (dy > 0.024 || Math.abs(curY - baseY) > 0.085) {
        return disarm(next, 'straighten_body');
      }
      next.holdMs += dt;
      next.reps = Math.floor(next.holdMs / 1000);
      next.feedbackCode = 'ready_go_down';
    }
    return next;
  }

  // =========================================================================
  // PUSH-UPS (Side + Unified Seamless Front & Bottom-Edge Head-Top Tracking)
  // =========================================================================
  if (exercise === 'pushups') {
    const nose = landmarks[0];
    const noseOk = isJointVisible(nose, 0.32);
    const headTopY = getHeadTopY(landmarks);

    // Tier 1: True Side-Profile (ankles optional when only one shoulder faces cam, or full horizontal body)
    const lS = landmarks[11];
    const rS = landmarks[12];
    const bothShouldersWideFront =
      isJointVisible(lS, 0.34) &&
      isJointVisible(rS, 0.34) &&
      Math.abs(lS.x - rS.x) >= 0.12 &&
      Math.abs(lS.y - rS.y) <= Math.max(0.16, Math.abs(lS.x - rS.x) * 0.55);
    const frontSW = bothShouldersWideFront ? Math.abs(lS.x - rS.x) : 0;

    const side = pickBestUpperSide(landmarks, 0.35);
    const hasHorizontalAnkle =
      !!side?.ankle && Math.abs(side.shoulder.x - side.ankle.x) > Math.max(0.24, frontSW * 1.12);

    if (noseOk && side && (!bothShouldersWideFront || hasHorizontalAnkle)) {
      const { shoulder, elbow, wrist, hip, ankle } = side;
      const dxTorso = Math.abs(shoulder.x - hip.x);
      const dyTorso = Math.abs(shoulder.y - hip.y);
      const torsoHorizontal = dxTorso > dyTorso * 0.80;

      let fullHorizontalOk = torsoHorizontal;
      if (ankle) {
        const dxFull = Math.abs(shoulder.x - ankle.x);
        const dyFull = Math.abs(shoulder.y - ankle.y);
        fullHorizontalOk =
          torsoHorizontal &&
          dxFull > dyFull * 0.90 &&
          calculateAngleDeg(shoulder, hip, ankle) >= 128;
      }

      // Only require hands visually below shoulders while arming; at deep bottom, shoulder drops below wrist!
      const wristArmOk = !wrist || isArmed || wrist.y > shoulder.y + 0.025;

      if (fullHorizontalOk && wristArmOk && (wrist !== null || isArmed)) {
        if (prev.viewMode === 'front') {
          clearBaselines(next);
        }

        if (isArmed && wrist && prev.baselineWrist && dist2D(wrist, prev.baselineWrist) > 0.125) {
          return disarm(next, 'camera_moving', true);
        }
        if (isArmed && ankle && prev.baselineAnkle && dist2D(ankle, prev.baselineAnkle) > 0.12) {
          return disarm(next, 'camera_moving', true);
        }

        next.viewMode = 'side';
        next.isAligned = true;
        next.missingMs = 0;

        const activeWrist = wrist ?? prev.baselineWrist;
        if (activeWrist) {
          const elbowAngle = calculateAngleDeg(shoulder, elbow, activeWrist);
          const torsoLen = Math.max(0.12, dist2D(shoulder, hip));
          const minDrop = Math.max(0.038, torsoLen * 0.15);

          if (next.phase === 'disarmed' || next.phase === 'arming') {
            if (elbowAngle >= 134) {
              const armMs = next.armingMs + dt;
              next.phase = 'arming';
              next.armingMs = armMs;
              next.feedbackCode = 'hold_to_arm';
              if (armMs >= 300) {
                next.phase = 'up';
                next.phaseFrames = 0;
                next.edgeLatchedDown = false;
                next.baselineShoulderY = shoulder.y;
                next.baselineHeadY = headTopY;
                next.lastTrackY = shoulder.y;
                next.lastTrackDy = 0;
                next.baselineWrist = wrist ? { x: wrist.x, y: wrist.y } : null;
                next.baselineAnkle = ankle ? { x: ankle.x, y: ankle.y } : null;
                next.feedbackCode = 'ready_go_down';
              }
            } else {
              next.phase = 'arming';
              next.armingMs = 0;
              next.feedbackCode = 'straighten_body';
            }
            return next;
          }

          const baseY = prev.baselineShoulderY ?? shoulder.y;
          // Auto-adapt top baseline upward if user extended higher after arming
          if (next.phase === 'up' && elbowAngle >= 145 && shoulder.y < baseY - 0.004) {
            next.baselineShoulderY = baseY * 0.65 + shoulder.y * 0.35;
          }
          const activeBaseY = next.baselineShoulderY ?? baseY;
          next.lastTrackDy =
            prev.lastTrackY !== null ? shoulder.y - prev.lastTrackY : 0;
          next.lastTrackY = shoulder.y;
          const dropY = shoulder.y - activeBaseY;
          const deepBottom = elbowAngle <= 116 || shoulder.y >= activeWrist.y - 0.06;

          if (next.phase === 'up') {
            if (deepBottom && dropY >= minDrop) {
              const frames = prev.phaseFrames + 1;
              next.phaseFrames = frames;
              next.repStartMs = prev.repStartMs ?? timestampMs;
              if (frames >= 2) {
                next.phase = 'down';
                next.phaseFrames = 0;
                next.downEnteredMs = timestampMs;
                next.feedbackCode = 'push_up';
              } else {
                next.feedbackCode = 'go_lower';
              }
            } else {
              next.phaseFrames = 0;
              next.repStartMs = elbowAngle < 134 ? (prev.repStartMs ?? timestampMs) : null;
              next.feedbackCode = elbowAngle < 134 ? 'go_lower' : 'ready_go_down';
            }
            return next;
          }

          const returnedHigh = shoulder.y <= activeBaseY + minDrop * 0.58;
          const reqFrames = prev.edgeLatchedDown ? 1 : 2;
          if (elbowAngle >= 134 && returnedHigh) {
            const frames = prev.phaseFrames + 1;
            next.phaseFrames = frames;
            const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
            const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
            const sinceLastRep =
              prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
            if (frames >= reqFrames && repElapsed >= 300 && downElapsed >= 50 && sinceLastRep >= 250) {
              next.phase = 'up';
              next.phaseFrames = 0;
              next.edgeLatchedDown = false;
              next.reps += 1;
              next.repStartMs = null;
              next.downEnteredMs = null;
              next.lastRepAtMs = timestampMs;
              next.baselineShoulderY = activeBaseY * 0.65 + shoulder.y * 0.35;
              next.feedbackCode = 'rep_counted';
            } else {
              next.feedbackCode = 'push_up';
            }
          } else {
            next.phaseFrames = 0;
            next.feedbackCode = 'push_up';
          }
          return next;
        }
      }
    }

    // Universal Front / Angled / Half-Body Partial Push-Ups
    // Works with full body, half-body side/diagonal, headless upper body, OR close-up head+shoulders!
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    const lElbow = landmarks[13];
    const rElbow = landmarks[14];
    const lWrist = landmarks[15];
    const rWrist = landmarks[16];

    const lSOk = isJointVisible(lShoulder, 0.28);
    const rSOk = isJointVisible(rShoulder, 0.28);
    const lEOk = isJointVisible(lElbow, 0.28);
    const rEOk = isJointVisible(rElbow, 0.28);
    const leftPairOk = lSOk && lEOk;
    const rightPairOk = rSOk && rEOk;
    const anyElbowOk = leftPairOk || rightPairOk;
    const wristsOk = isJointVisible(lWrist, 0.34) && isJointVisible(rWrist, 0.34);

    const hasHalfBodyArm = anyElbowOk;
    const hasCloseUpFront = noseOk && lSOk && rSOk;
    const armedContinuity =
      isArmed && prev.viewMode === 'front' && (noseOk || lSOk || rSOk || headTopY !== null);

    if (!hasHalfBodyArm && !hasCloseUpFront && !armedContinuity) {
      if (isArmed) {
        return handlePushupEdgeLoss(prev, next, dt, timestampMs, landmarks);
      }
      return holdOrDisarm(prev, next, dt, 'body_not_visible', 3400);
    }

    // If top-cropped on return (no shoulders/nose, only high elbows at top edge), let edge handler finish rep
    const topCropElbowsOnly =
      prev.phase === 'down' &&
      !noseOk &&
      !lSOk &&
      !rSOk &&
      headTopY === null &&
      (lEOk || rEOk);
    if (topCropElbowsOnly) {
      return handlePushupEdgeLoss(prev, next, dt, timestampMs, landmarks);
    }

    const bothShouldersHere = lSOk && rSOk;
    const anyShoulderHere = lSOk || rSOk;
    const avgShoulderY = bothShouldersHere
      ? (lShoulder.y + rShoulder.y) / 2
      : lSOk
        ? lShoulder.y
        : rSOk
          ? rShoulder.y
          : (prev.baselineShoulderY ?? nose.y);
    const avgShoulderX = bothShouldersHere
      ? (lShoulder.x + rShoulder.x) / 2
      : lSOk
        ? lShoulder.x
        : rSOk
          ? rShoulder.x
          : (prev.baselineShoulderX ?? nose.x);
    const shoulderWidth = bothShouldersHere ? Math.abs(lShoulder.x - rShoulder.x) : 0;
    const wideShouldersHere = bothShouldersHere && shoulderWidth >= 0.12;

    // Upright sitting/standing anti-cheat (require confident hip/ankle joints so half-body crops don't misfire)
    const lHipConf = isJointVisible(landmarks[23], 0.65);
    const rHipConf = isJointVisible(landmarks[24], 0.65);
    let verticalTorso = false;
    if (lHipConf && rHipConf && anyShoulderHere) {
      const avgHipY = (landmarks[23].y + landmarks[24].y) / 2;
      if (avgHipY - avgShoulderY > Math.max(0.28, shoulderWidth * 1.05)) {
        verticalTorso = true;
      }
    }
    const sideVerticalLeft =
      isJointVisible(lShoulder, 0.65) &&
      lHipConf &&
      landmarks[23].y - lShoulder.y > 0.22 &&
      Math.abs(landmarks[23].y - lShoulder.y) > Math.abs(landmarks[23].x - lShoulder.x) * 1.35;
    const sideVerticalRight =
      isJointVisible(rShoulder, 0.65) &&
      rHipConf &&
      landmarks[24].y - rShoulder.y > 0.22 &&
      Math.abs(landmarks[24].y - rShoulder.y) > Math.abs(landmarks[24].x - rShoulder.x) * 1.35;
    if (!wideShouldersHere && (sideVerticalLeft || sideVerticalRight)) {
      verticalTorso = true;
    }
    if (wristsOk && isJointVisible(landmarks[27], 0.55) && isJointVisible(landmarks[28], 0.55)) {
      const avgWristY = (lWrist.y + rWrist.y) / 2;
      const avgAnkleY = (landmarks[27].y + landmarks[28].y) / 2;
      if (avgAnkleY > avgWristY + 0.16) {
        verticalTorso = true;
      }
    }

    const shouldersLevel =
      !bothShouldersHere ||
      hasHalfBodyArm ||
      (shoulderWidth >= 0.10 &&
        Math.abs(lShoulder.y - rShoulder.y) <= Math.max(0.18, shoulderWidth * 0.60));

    if (!shouldersLevel || verticalTorso) {
      return disarm(next, 'get_horizontal');
    }

    // Reject upright phone-in-front-of-face holding (high head far above low shoulders, no elbows/wrists)
    if (
      !isArmed &&
      !anyElbowOk &&
      !wristsOk &&
      anyShoulderHere &&
      noseOk &&
      (avgShoulderY - nose.y > Math.max(0.24, shoulderWidth * 0.78) || shoulderWidth < 0.12)
    ) {
      return holdOrDisarm(prev, next, dt, 'body_not_visible');
    }

    if (wristsOk && wideShouldersHere) {
      const avgWristY = (lWrist.y + rWrist.y) / 2;
      const wristSpread = Math.abs(lWrist.x - rWrist.x);
      const wristsPlantedForArm =
        wristSpread >= shoulderWidth * 0.48 &&
        Math.abs(lWrist.y - rWrist.y) <= 0.18 &&
        avgWristY > avgShoulderY + 0.03;

      if (!isArmed && !wristsPlantedForArm) {
        return disarm(next, 'get_horizontal');
      }
    }

    if (prev.viewMode === 'side') {
      clearBaselines(next);
    }

    if (
      isArmed &&
      wristsOk &&
      prev.baselineLeftWrist &&
      prev.baselineRightWrist &&
      (dist2D(lWrist, prev.baselineLeftWrist) > 0.125 ||
        dist2D(rWrist, prev.baselineRightWrist) > 0.125)
    ) {
      return disarm(next, 'camera_moving', true);
    }

    if (
      isArmed &&
      !wristsOk &&
      bothShouldersHere &&
      prev.baselineShoulderX !== null &&
      Math.abs(avgShoulderX - prev.baselineShoulderX) > 0.25
    ) {
      return disarm(next, 'camera_moving', true);
    }

    next.viewMode = 'front';
    next.isAligned = true;
    next.missingMs = 0;

    let trackY: number;
    if (anyShoulderHere && noseOk) {
      trackY = avgShoulderY * 0.65 + nose.y * 0.35;
    } else if (anyShoulderHere) {
      trackY = avgShoulderY;
    } else if (noseOk) {
      trackY = nose.y;
    } else if (
      headTopY !== null &&
      prev.baselineShoulderY !== null &&
      prev.baselineHeadY !== null
    ) {
      trackY = prev.baselineShoulderY + (headTopY - prev.baselineHeadY);
    } else if (headTopY !== null) {
      trackY = headTopY;
    } else {
      trackY = prev.lastTrackY ?? 0.5;
    }
    const armHeight = wristsOk && anyShoulderHere ? (lWrist.y + rWrist.y) / 2 - avgShoulderY : null;

    if (next.phase === 'disarmed' || next.phase === 'arming') {
      const readyToArm = armHeight === null || armHeight >= 0.08;
      if (readyToArm) {
        const armMs = next.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 250) {
          next.phase = 'up';
          next.phaseFrames = 0;
          next.edgeLatchedDown = false;
          next.baselineShoulderY = trackY;
          next.baselineHeadY = headTopY ?? trackY;
          next.lastTrackY = trackY;
          next.lastTrackDy = 0;
          next.baselineShoulderX = avgShoulderX;
          next.baselineNoseY = noseOk ? nose.y : trackY;
          next.baselineArmHeight = armHeight;
          next.baselineLeftWrist = wristsOk ? { x: lWrist.x, y: lWrist.y } : null;
          next.baselineRightWrist = wristsOk ? { x: rWrist.x, y: rWrist.y } : null;
          next.feedbackCode = 'ready_go_down';
        }
      } else {
        next.phase = 'arming';
        next.armingMs = 0;
        next.feedbackCode = 'straighten_body';
      }
      return next;
    }

    // Seed baseline wrists smoothly if wrists enter view after arming close-up
    if (wristsOk && (!prev.baselineLeftWrist || !prev.baselineRightWrist)) {
      next.baselineLeftWrist = { x: lWrist.x, y: lWrist.y };
      next.baselineRightWrist = { x: rWrist.x, y: rWrist.y };
    }

    const baseY = prev.baselineShoulderY ?? trackY;
    next.lastTrackDy = prev.lastTrackY !== null ? trackY - prev.lastTrackY : 0;
    next.lastTrackY = trackY;

    // Auto-adapt top baseline upward if user pushes higher into full lockout while in 'up' phase
    if (next.phase === 'up' && prev.phaseFrames === 0) {
      if (trackY < baseY - 0.004) {
        next.baselineShoulderY = baseY * 0.65 + trackY * 0.35;
      }
      if (headTopY !== null && prev.baselineHeadY !== null && headTopY < prev.baselineHeadY - 0.004) {
        next.baselineHeadY = prev.baselineHeadY * 0.65 + headTopY * 0.35;
      }
      if (armHeight !== null && (prev.baselineArmHeight === null || armHeight > prev.baselineArmHeight)) {
        next.baselineArmHeight =
          prev.baselineArmHeight !== null ? prev.baselineArmHeight * 0.65 + armHeight * 0.35 : armHeight;
      }
    }

    const activeBaseY = next.baselineShoulderY ?? baseY;
    const activeBaseArmH = next.baselineArmHeight ?? armHeight;

    let upperArmLen = 0.16;
    if (leftPairOk && rightPairOk) {
      upperArmLen = Math.max(dist2D(lShoulder, lElbow), dist2D(rShoulder, rElbow));
    } else if (leftPairOk) {
      upperArmLen = dist2D(lShoulder, lElbow);
    } else if (rightPairOk) {
      upperArmLen = dist2D(rShoulder, rElbow);
    }

    const minDrop =
      activeBaseArmH !== null
        ? Math.max(0.042, Math.max(0.11, activeBaseArmH) * 0.25)
        : wideShouldersHere
          ? Math.max(0.048, Math.min(0.10, shoulderWidth * 0.18))
          : hasHalfBodyArm
            ? Math.max(0.045, Math.min(0.10, upperArmLen * 0.32))
            : 0.052;

    const drop = trackY - activeBaseY;
    const headOnlyAtBottom = !anyShoulderHere && !noseOk && headTopY !== null;

    if (next.phase === 'up') {
      if (drop >= minDrop) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        next.repStartMs = prev.repStartMs ?? timestampMs;
        if (frames >= 2 || (headOnlyAtBottom && drop >= minDrop * 1.15)) {
          next.phase = 'down';
          next.phaseFrames = 0;
          next.edgeLatchedDown = headOnlyAtBottom;
          next.downEnteredMs = timestampMs;
          next.feedbackCode = 'push_up';
        } else {
          next.feedbackCode = 'go_lower';
        }
      } else {
        next.phaseFrames = 0;
        const lowering = drop >= minDrop * 0.32;
        next.repStartMs = lowering ? (prev.repStartMs ?? timestampMs) : null;
        next.feedbackCode = lowering ? 'go_lower' : 'ready_go_down';
      }
      return next;
    }

    const reqUpFrames = prev.edgeLatchedDown ? 1 : 2;
    if (trackY <= activeBaseY + minDrop * 0.62) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      const sinceLastRep =
        prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
      if (frames >= reqUpFrames && repElapsed >= 300 && downElapsed >= 50 && sinceLastRep >= 250) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.edgeLatchedDown = false;
        next.reps += 1;
        next.repStartMs = null;
        next.downEnteredMs = null;
        next.lastRepAtMs = timestampMs;
        next.baselineShoulderY = activeBaseY * 0.65 + trackY * 0.35;
        next.feedbackCode = 'rep_counted';
      } else {
        next.feedbackCode = 'push_up';
      }
    } else {
      next.phaseFrames = 0;
      next.feedbackCode = 'push_up';
    }
    return next;
  }

  // =========================================================================
  // CHAIR DIPS (Side + True Front-View Occluded-Wrist Support)
  // =========================================================================
  if (exercise === 'chair_dips') {
    const nose = landmarks[0];
    const lS = landmarks[11];
    const rS = landmarks[12];
    const wideFrontDips =
      isJointVisible(lS, 0.34) &&
      isJointVisible(rS, 0.34) &&
      Math.abs(lS.x - rS.x) >= 0.12 &&
      Math.abs(lS.y - rS.y) <= Math.max(0.14, Math.abs(lS.x - rS.x) * 0.52);

    const side = pickBestUpperSide(landmarks, 0.35);
    if (!wideFrontDips && side && side.wrist) {
      const { shoulder, elbow, wrist, hip } = side;
      const handsArmOk = isArmed || wrist.y > shoulder.y + 0.035;
      const hipsBelowShoulders = hip.y > shoulder.y + 0.055;

      if (handsArmOk && hipsBelowShoulders) {
        if (prev.viewMode === 'front') clearBaselines(next);

        if (isArmed && prev.baselineWrist && dist2D(wrist, prev.baselineWrist) > 0.11) {
          return disarm(next, 'camera_moving', true);
        }

        next.viewMode = 'side';
        next.isAligned = true;
        next.missingMs = 0;

        const elbowAngle = calculateAngleDeg(shoulder, elbow, wrist);
        const torsoLen = Math.max(0.14, dist2D(shoulder, hip));
        const minDrop = Math.max(0.038, torsoLen * 0.16);

        if (prev.phase === 'disarmed' || prev.phase === 'arming') {
          if (elbowAngle >= 134) {
            const armMs = prev.armingMs + dt;
            next.phase = 'arming';
            next.armingMs = armMs;
            next.feedbackCode = 'hold_to_arm';
            if (armMs >= 300) {
              next.phase = 'up';
              next.phaseFrames = 0;
              next.baselineShoulderY = shoulder.y;
              next.baselineHipY = hip.y;
              next.baselineWrist = { x: wrist.x, y: wrist.y };
              next.feedbackCode = 'ready_go_down';
            }
          } else {
            next.phase = 'arming';
            next.armingMs = 0;
            next.feedbackCode = 'straighten_body';
          }
          return next;
        }

        const baseShoulder = prev.baselineShoulderY ?? shoulder.y;
        const baseHip = prev.baselineHipY ?? hip.y;
        const shoulderDrop = shoulder.y - baseShoulder;
        const hipDrop = hip.y - baseHip;

        if (prev.phase === 'up') {
          if (
            (elbowAngle <= 122 || shoulderDrop >= minDrop * 1.1) &&
            shoulderDrop >= minDrop &&
            hipDrop >= minDrop * 0.65
          ) {
            const frames = prev.phaseFrames + 1;
            next.phaseFrames = frames;
            next.repStartMs = prev.repStartMs ?? timestampMs;
            if (frames >= 2) {
              next.phase = 'down';
              next.phaseFrames = 0;
              next.downEnteredMs = timestampMs;
              next.feedbackCode = 'push_up';
            } else {
              next.feedbackCode = 'go_lower';
            }
          } else {
            next.phaseFrames = 0;
            next.repStartMs = elbowAngle < 134 ? (prev.repStartMs ?? timestampMs) : null;
            next.feedbackCode = elbowAngle < 134 ? 'go_lower' : 'ready_go_down';
          }
          return next;
        }

        if (
          elbowAngle >= 134 &&
          shoulder.y <= baseShoulder + minDrop * 0.55 &&
          hip.y <= baseHip + minDrop * 0.60
        ) {
          const frames = prev.phaseFrames + 1;
          next.phaseFrames = frames;
          const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
          const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
          const sinceLastRep =
            prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
          if (frames >= 2 && repElapsed >= 320 && downElapsed >= 60 && sinceLastRep >= 260) {
            next.phase = 'up';
            next.phaseFrames = 0;
            next.reps += 1;
            next.repStartMs = null;
            next.downEnteredMs = null;
            next.lastRepAtMs = timestampMs;
            next.baselineShoulderY = baseShoulder * 0.65 + shoulder.y * 0.35;
            next.baselineHipY = baseHip * 0.65 + hip.y * 0.35;
            next.feedbackCode = 'rep_counted';
          } else {
            next.feedbackCode = 'push_up';
          }
        } else {
          next.phaseFrames = 0;
          next.feedbackCode = 'push_up';
        }
        return next;
      }
    }

    // Front-Facing Chair Dips (wrists & elbows can be occluded; hips allowed to clip out briefly when armed!)
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    const lHip = landmarks[23];
    const rHip = landmarks[24];

    const shouldersReady =
      isJointVisible(nose, 0.34) &&
      isJointVisible(lShoulder, 0.34) &&
      isJointVisible(rShoulder, 0.34);
    const hipsVisible = isJointVisible(lHip, 0.34) && isJointVisible(rHip, 0.34);

    if (!shouldersReady || (!hipsVisible && !(isArmed && prev.viewMode === 'front'))) {
      return holdOrDisarm(prev, next, dt, 'body_not_visible');
    }

    const avgShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const avgShoulderX = (lShoulder.x + rShoulder.x) / 2;
    const avgHipY = hipsVisible
      ? (lHip.y + rHip.y) / 2
      : (prev.baselineHipY ?? avgShoulderY + (prev.baselineTorsoH ?? 0.22));
    const shoulderWidth = Math.abs(lShoulder.x - rShoulder.x);
    const torsoH = hipsVisible ? avgHipY - avgShoulderY : (prev.baselineTorsoH ?? 0.22);

    const levelShoulders =
      shoulderWidth >= 0.07 &&
      Math.abs(lShoulder.y - rShoulder.y) <= Math.max(0.15, shoulderWidth * 0.55);
    if (!levelShoulders || (hipsVisible && torsoH <= 0.06)) {
      return disarm(next, 'stand_upright');
    }

    const lWrist = landmarks[15];
    const rWrist = landmarks[16];
    const wristsVisible = isJointVisible(lWrist, 0.40) && isJointVisible(rWrist, 0.40);
    if (!isArmed && wristsVisible && (lWrist.y + rWrist.y) / 2 <= avgShoulderY + 0.03) {
      return disarm(next, 'stand_upright');
    }

    if (prev.viewMode === 'side') clearBaselines(next);

    if (
      isArmed &&
      wristsVisible &&
      prev.baselineLeftWrist &&
      prev.baselineRightWrist &&
      (dist2D(lWrist, prev.baselineLeftWrist) > 0.11 ||
        dist2D(rWrist, prev.baselineRightWrist) > 0.11)
    ) {
      return disarm(next, 'camera_moving', true);
    }

    if (
      isArmed &&
      prev.baselineShoulderX !== null &&
      Math.abs(avgShoulderX - prev.baselineShoulderX) > 0.18
    ) {
      return disarm(next, 'camera_moving', true);
    }

    next.viewMode = 'front';
    next.isAligned = true;
    next.missingMs = 0;

    if (prev.phase === 'disarmed' || prev.phase === 'arming') {
      const armMs = prev.armingMs + dt;
      next.phase = 'arming';
      next.armingMs = armMs;
      next.feedbackCode = 'hold_to_arm';
      if (armMs >= 300) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.baselineShoulderY = avgShoulderY;
        next.baselineShoulderX = avgShoulderX;
        next.baselineHipY = avgHipY;
        next.baselineNoseY = nose.y;
        next.baselineTorsoH = torsoH;
        next.baselineLeftWrist = wristsVisible ? { x: lWrist.x, y: lWrist.y } : null;
        next.baselineRightWrist = wristsVisible ? { x: rWrist.x, y: rWrist.y } : null;
        next.feedbackCode = 'ready_go_down';
      }
      return next;
    }

    const baseShoulderY = prev.baselineShoulderY ?? avgShoulderY;
    const baseHipY = prev.baselineHipY ?? avgHipY;
    const baseNoseY = prev.baselineNoseY ?? nose.y;
    const baseTorsoH = Math.max(0.14, prev.baselineTorsoH ?? torsoH);
    const minDrop = Math.max(0.035, baseTorsoH * 0.16);

    const shoulderDrop = avgShoulderY - baseShoulderY;
    const hipDrop = hipsVisible ? avgHipY - baseHipY : shoulderDrop;
    const noseDrop = nose.y - baseNoseY;

    if (prev.phase === 'up') {
      if (shoulderDrop >= minDrop && hipDrop >= minDrop * 0.65 && noseDrop >= minDrop * 0.55) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        next.repStartMs = prev.repStartMs ?? timestampMs;
        if (frames >= 2) {
          next.phase = 'down';
          next.phaseFrames = 0;
          next.downEnteredMs = timestampMs;
          next.feedbackCode = 'push_up';
        } else {
          next.feedbackCode = 'go_lower';
        }
      } else {
        next.phaseFrames = 0;
        const lowering = shoulderDrop >= minDrop * 0.35;
        next.repStartMs = lowering ? (prev.repStartMs ?? timestampMs) : null;
        next.feedbackCode = lowering ? 'go_lower' : 'ready_go_down';
      }
      return next;
    }

    if (
      avgShoulderY <= baseShoulderY + minDrop * 0.55 &&
      (!hipsVisible || avgHipY <= baseHipY + minDrop * 0.60)
    ) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      const sinceLastRep =
        prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
      if (frames >= 2 && repElapsed >= 320 && downElapsed >= 60 && sinceLastRep >= 260) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.reps += 1;
        next.repStartMs = null;
        next.downEnteredMs = null;
        next.lastRepAtMs = timestampMs;
        next.baselineShoulderY = baseShoulderY * 0.65 + avgShoulderY * 0.35;
        next.baselineHipY = hipsVisible ? baseHipY * 0.65 + avgHipY * 0.35 : baseHipY;
        next.baselineNoseY = baseNoseY * 0.65 + nose.y * 0.35;
        next.feedbackCode = 'rep_counted';
      } else {
        next.feedbackCode = 'push_up';
      }
    } else {
      next.phaseFrames = 0;
      next.feedbackCode = 'push_up';
    }
    return next;
  }

  // =========================================================================
  // SQUATS & LUNGES (Side + Front-Facing Partial-Ankle Support)
  // =========================================================================
  if (exercise === 'squats' || exercise === 'lunges') {
    const side = pickBestUpperSide(landmarks, 0.35);
    if (side && side.knee && side.ankle) {
      const { shoulder, hip, knee, ankle } = side;
      const upright = hip.y > shoulder.y + 0.08 && ankle.y > knee.y + 0.04;
      if (!upright) return disarm(next, 'stand_upright');

      if (isArmed && prev.baselineAnkle && dist2D(ankle, prev.baselineAnkle) > 0.14) {
        return disarm(next, 'camera_moving', true);
      }

      next.viewMode = 'side';
      next.isAligned = true;
      next.missingMs = 0;
      const kneeAngle = calculateAngleDeg(hip, knee, ankle);

      if (prev.phase === 'disarmed' || prev.phase === 'arming') {
        if (kneeAngle >= 142) {
          const armMs = prev.armingMs + dt;
          next.phase = 'arming';
          next.armingMs = armMs;
          next.feedbackCode = 'hold_to_arm';
          if (armMs >= 300) {
            next.phase = 'up';
            next.phaseFrames = 0;
            next.baselineHipY = hip.y;
            next.baselineAnkle = { x: ankle.x, y: ankle.y };
            next.feedbackCode = 'ready_go_down';
          }
        } else {
          next.phase = 'arming';
          next.armingMs = 0;
          next.feedbackCode = 'stand_upright';
        }
        return next;
      }

      const baseHip = prev.baselineHipY ?? hip.y;
      const hipDrop = hip.y - baseHip;

      if (prev.phase === 'up') {
        if ((kneeAngle <= 118 && hipDrop >= 0.042) || hipDrop >= 0.055) {
          const frames = prev.phaseFrames + 1;
          next.phaseFrames = frames;
          next.repStartMs = prev.repStartMs ?? timestampMs;
          if (frames >= 2) {
            next.phase = 'down';
            next.phaseFrames = 0;
            next.downEnteredMs = timestampMs;
            next.feedbackCode = 'push_up';
          } else {
            next.feedbackCode = 'go_lower';
          }
        } else {
          next.phaseFrames = 0;
          next.repStartMs = kneeAngle < 140 ? (prev.repStartMs ?? timestampMs) : null;
          next.feedbackCode = kneeAngle < 140 ? 'go_lower' : 'ready_go_down';
        }
        return next;
      }

      if (kneeAngle >= 140 && hip.y <= baseHip + 0.05) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
        const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
        if (frames >= 2 && repElapsed >= 360 && downElapsed >= 60) {
          next.phase = 'up';
          next.phaseFrames = 0;
          next.reps += 1;
          next.repStartMs = null;
          next.downEnteredMs = null;
          next.lastRepAtMs = timestampMs;
          next.feedbackCode = 'rep_counted';
        } else {
          next.feedbackCode = 'push_up';
        }
      } else {
        next.phaseFrames = 0;
        next.feedbackCode = 'push_up';
      }
      return next;
    }

    // Front-Facing Squats (works even if feet/ankles are cut off)
    const ls = landmarks[11];
    const rs = landmarks[12];
    const lh = landmarks[23];
    const rh = landmarks[24];
    const lk = landmarks[25];
    const rk = landmarks[26];
    if (
      !(
        isJointVisible(ls, 0.34) &&
        isJointVisible(rs, 0.34) &&
        isJointVisible(lh, 0.34) &&
        isJointVisible(rh, 0.34) &&
        isJointVisible(lk, 0.34) &&
        isJointVisible(rk, 0.34)
      )
    ) {
      return holdOrDisarm(prev, next, dt, 'body_not_visible');
    }

    const avgSY = (ls.y + rs.y) / 2;
    const avgSX = (ls.x + rs.x) / 2;
    const avgHY = (lh.y + rh.y) / 2;
    const torsoH = avgHY - avgSY;
    if (torsoH <= 0.08) return disarm(next, 'stand_upright');

    if (
      isArmed &&
      prev.baselineShoulderX !== null &&
      Math.abs(avgSX - prev.baselineShoulderX) > 0.16
    ) {
      return disarm(next, 'camera_moving', true);
    }

    next.viewMode = 'front';
    next.isAligned = true;
    next.missingMs = 0;

    if (prev.phase === 'disarmed' || prev.phase === 'arming') {
      const armMs = prev.armingMs + dt;
      next.phase = 'arming';
      next.armingMs = armMs;
      next.feedbackCode = 'hold_to_arm';
      if (armMs >= 300) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.baselineShoulderY = avgSY;
        next.baselineShoulderX = avgSX;
        next.baselineHipY = avgHY;
        next.baselineTorsoH = torsoH;
        next.feedbackCode = 'ready_go_down';
      }
      return next;
    }

    const baseSY = prev.baselineShoulderY ?? avgSY;
    const baseHY = prev.baselineHipY ?? avgHY;
    const baseTorso = Math.max(0.14, prev.baselineTorsoH ?? torsoH);
    const minDrop = Math.max(0.045, baseTorso * 0.20);
    const sDrop = avgSY - baseSY;
    const hDrop = avgHY - baseHY;

    if (prev.phase === 'up') {
      if (hDrop >= minDrop && sDrop >= minDrop * 0.80) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        next.repStartMs = prev.repStartMs ?? timestampMs;
        if (frames >= 2) {
          next.phase = 'down';
          next.phaseFrames = 0;
          next.downEnteredMs = timestampMs;
          next.feedbackCode = 'push_up';
        } else {
          next.feedbackCode = 'go_lower';
        }
      } else {
        next.phaseFrames = 0;
        next.repStartMs = sDrop >= minDrop * 0.35 ? (prev.repStartMs ?? timestampMs) : null;
        next.feedbackCode = sDrop >= minDrop * 0.35 ? 'go_lower' : 'ready_go_down';
      }
      return next;
    }

    if (avgSY <= baseSY + minDrop * 0.52 && avgHY <= baseHY + minDrop * 0.56) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      if (frames >= 2 && repElapsed >= 360 && downElapsed >= 60) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.reps += 1;
        next.repStartMs = null;
        next.downEnteredMs = null;
        next.lastRepAtMs = timestampMs;
        next.feedbackCode = 'rep_counted';
      } else {
        next.feedbackCode = 'push_up';
      }
    } else {
      next.phaseFrames = 0;
      next.feedbackCode = 'push_up';
    }
    return next;
  }

  // =========================================================================
  // SIT-UPS (Upper + Knee Required, Ankles Optional)
  // =========================================================================
  if (exercise === 'situps') {
    const side = pickBestUpperSide(landmarks, 0.35);
    if (!side || !side.knee) return holdOrDisarm(prev, next, dt, 'body_not_visible');

    const { shoulder, hip, knee, ankle } = side;
    if (isArmed && ankle && prev.baselineAnkle && dist2D(ankle, prev.baselineAnkle) > 0.14) {
      return disarm(next, 'camera_moving', true);
    }

    next.viewMode = 'side';
    next.isAligned = true;
    next.missingMs = 0;
    const hipAngle = calculateAngleDeg(shoulder, hip, knee);

    if (prev.phase === 'disarmed' || prev.phase === 'arming') {
      if (hipAngle >= 112) {
        const armMs = prev.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 350) {
          next.phase = 'down';
          next.phaseFrames = 0;
          next.baselineAnkle = ankle ? { x: ankle.x, y: ankle.y } : null;
          next.feedbackCode = 'push_up';
        }
      } else {
        next.phase = 'arming';
        next.armingMs = 0;
        next.feedbackCode = 'lie_flat';
      }
      return next;
    }

    if (prev.phase === 'down') {
      if (hipAngle <= 88) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        next.repStartMs = prev.repStartMs ?? timestampMs;
        if (frames >= 2) {
          next.phase = 'up';
          next.phaseFrames = 0;
          next.downEnteredMs = timestampMs;
          next.feedbackCode = 'lie_flat';
        }
      } else {
        next.phaseFrames = 0;
        next.repStartMs = hipAngle < 108 ? (prev.repStartMs ?? timestampMs) : null;
        next.feedbackCode = 'push_up';
      }
      return next;
    }

    if (hipAngle >= 112) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      if (frames >= 2 && repElapsed >= 360) {
        next.phase = 'down';
        next.phaseFrames = 0;
        next.reps += 1;
        next.repStartMs = null;
        next.lastRepAtMs = timestampMs;
        next.feedbackCode = 'rep_counted';
      }
    } else {
      next.phaseFrames = 0;
      next.feedbackCode = 'lie_flat';
    }
    return next;
  }

  // =========================================================================
  // HIGH KNEES (Cardio Alternating Knee Drive — Front or Side)
  // =========================================================================
  if (exercise === 'high_knees') {
    const ls = landmarks[11];
    const rs = landmarks[12];
    const lh = landmarks[23];
    const rh = landmarks[24];
    const lk = landmarks[25];
    const rk = landmarks[26];
    const upperOk =
      (isJointVisible(ls, 0.34) || isJointVisible(rs, 0.34)) &&
      (isJointVisible(lh, 0.34) || isJointVisible(rh, 0.34)) &&
      (isJointVisible(lk, 0.34) || isJointVisible(rk, 0.34));
    if (!upperOk) return holdOrDisarm(prev, next, dt, 'body_not_visible');

    const avgSY =
      isJointVisible(ls, 0.34) && isJointVisible(rs, 0.34)
        ? (ls.y + rs.y) / 2
        : isJointVisible(ls, 0.34)
          ? ls.y
          : rs.y;
    const avgSX =
      isJointVisible(ls, 0.34) && isJointVisible(rs, 0.34)
        ? (ls.x + rs.x) / 2
        : isJointVisible(ls, 0.34)
          ? ls.x
          : rs.x;
    const avgHY =
      isJointVisible(lh, 0.34) && isJointVisible(rh, 0.34)
        ? (lh.y + rh.y) / 2
        : isJointVisible(lh, 0.34)
          ? lh.y
          : rh.y;
    const torsoH = avgHY - avgSY;
    if (torsoH <= 0.08) return disarm(next, 'stand_upright');

    if (
      isArmed &&
      prev.baselineShoulderX !== null &&
      Math.abs(avgSX - prev.baselineShoulderX) > 0.22
    ) {
      return disarm(next, 'camera_moving', true);
    }

    const lKneeY = isJointVisible(lk, 0.34) ? lk.y : avgHY + 0.20;
    const rKneeY = isJointVisible(rk, 0.34) ? rk.y : avgHY + 0.20;
    const highestKneeY = Math.min(lKneeY, rKneeY);
    const kneeUp = highestKneeY <= avgHY + Math.max(0.068, torsoH * 0.28);
    const bothKneesLow =
      lKneeY >= avgHY + Math.max(0.095, torsoH * 0.40) &&
      rKneeY >= avgHY + Math.max(0.095, torsoH * 0.40);

    next.viewMode = isJointVisible(ls, 0.34) && isJointVisible(rs, 0.34) ? 'front' : 'side';
    next.isAligned = true;
    next.missingMs = 0;

    if (prev.phase === 'disarmed' || prev.phase === 'arming') {
      if (bothKneesLow) {
        const armMs = prev.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 250) {
          next.phase = 'up';
          next.phaseFrames = 0;
          next.baselineShoulderX = avgSX;
          next.baselineHipY = avgHY;
          next.feedbackCode = 'ready_go_down';
        }
      } else {
        next.phase = 'arming';
        next.armingMs = 0;
        next.feedbackCode = 'stand_upright';
      }
      return next;
    }

    if (prev.phase === 'up') {
      if (kneeUp) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        next.repStartMs = prev.repStartMs ?? timestampMs;
        if (frames >= 2) {
          next.phase = 'down';
          next.phaseFrames = 0;
          next.downEnteredMs = timestampMs;
          next.feedbackCode = 'push_up';
        }
      } else {
        next.phaseFrames = 0;
        next.feedbackCode = 'ready_go_down';
      }
      return next;
    }

    if (bothKneesLow) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const sinceLast =
        prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
      if (frames >= 1 && repElapsed >= 200 && sinceLast >= 180) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.reps += 1;
        next.repStartMs = null;
        next.downEnteredMs = null;
        next.lastRepAtMs = timestampMs;
        next.feedbackCode = 'rep_counted';
      }
    } else {
      next.phaseFrames = 0;
      next.feedbackCode = 'push_up';
    }
    return next;
  }

  // =========================================================================
  // BURPEES (Stand Upright -> Drop to Floor -> Stand + Hands Overhead)
  // =========================================================================
  if (exercise === 'burpees') {
    const ls = landmarks[11];
    const rs = landmarks[12];
    const lh = landmarks[23];
    const rh = landmarks[24];
    const lw = landmarks[15];
    const rw = landmarks[16];
    const sOk = isJointVisible(ls, 0.30) || isJointVisible(rs, 0.30);
    const hOk = isJointVisible(lh, 0.30) || isJointVisible(rh, 0.30);
    if (!sOk || !hOk) return holdOrDisarm(prev, next, dt, 'body_not_visible', 2600);

    const avgSY =
      isJointVisible(ls, 0.30) && isJointVisible(rs, 0.30)
        ? (ls.y + rs.y) / 2
        : isJointVisible(ls, 0.30)
          ? ls.y
          : rs.y;
    const avgSX =
      isJointVisible(ls, 0.30) && isJointVisible(rs, 0.30)
        ? (ls.x + rs.x) / 2
        : isJointVisible(ls, 0.30)
          ? ls.x
          : rs.x;
    const avgHY =
      isJointVisible(lh, 0.30) && isJointVisible(rh, 0.30)
        ? (lh.y + rh.y) / 2
        : isJointVisible(lh, 0.30)
          ? lh.y
          : rh.y;
    const avgHX =
      isJointVisible(lh, 0.30) && isJointVisible(rh, 0.30)
        ? (lh.x + rh.x) / 2
        : isJointVisible(lh, 0.30)
          ? lh.x
          : rh.x;

    const dxTorso = Math.abs(avgSX - avgHX);
    const dyTorso = avgHY - avgSY;
    const uprightStand = dyTorso > 0.08 && dyTorso > dxTorso * 0.9;
    const handsOverhead =
      (isJointVisible(lw, 0.30) && lw.y < avgSY - 0.02) ||
      (isJointVisible(rw, 0.30) && rw.y < avgSY - 0.02);

    next.viewMode = isJointVisible(ls, 0.30) && isJointVisible(rs, 0.30) ? 'front' : 'side';
    next.isAligned = true;
    next.missingMs = 0;

    if (prev.phase === 'disarmed' || prev.phase === 'arming') {
      if (uprightStand) {
        const armMs = prev.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 300) {
          next.phase = 'up';
          next.phaseFrames = 0;
          next.baselineShoulderY = avgSY;
          next.baselineHipY = avgHY;
          next.feedbackCode = 'ready_go_down';
        }
      } else {
        next.phase = 'arming';
        next.armingMs = 0;
        next.feedbackCode = 'stand_upright';
      }
      return next;
    }

    const baseSY = prev.baselineShoulderY ?? avgSY;
    const baseHY = prev.baselineHipY ?? avgHY;
    const droppedToFloor =
      avgSY >= baseHY - 0.04 || (dxTorso > Math.abs(dyTorso) * 0.85 && avgSY >= baseSY + 0.14);

    if (prev.phase === 'up') {
      if (droppedToFloor) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        next.repStartMs = prev.repStartMs ?? timestampMs;
        if (frames >= 2) {
          next.phase = 'down';
          next.phaseFrames = 0;
          next.downEnteredMs = timestampMs;
          next.feedbackCode = 'push_up';
        } else {
          next.feedbackCode = 'go_lower';
        }
      } else {
        next.phaseFrames = 0;
        const lowering = avgSY > baseSY + 0.07;
        next.repStartMs = lowering ? (prev.repStartMs ?? timestampMs) : null;
        next.feedbackCode = lowering ? 'go_lower' : 'ready_go_down';
      }
      return next;
    }

    const returnedTop = uprightStand && avgSY <= baseSY + 0.065 && (handsOverhead || avgSY <= baseSY - 0.015);
    if (returnedTop) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      if (frames >= 2 && repElapsed >= 650 && downElapsed >= 100) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.reps += 1;
        next.repStartMs = null;
        next.downEnteredMs = null;
        next.lastRepAtMs = timestampMs;
        next.feedbackCode = 'rep_counted';
      } else {
        next.feedbackCode = 'push_up';
      }
    } else {
      next.phaseFrames = 0;
      next.feedbackCode = 'push_up';
    }
    return next;
  }

  // =========================================================================
  // WALL SIT HOLD (Strict Stationary Isometric Seated Hold — Side or Front)
  // =========================================================================
  if (exercise === 'wall_sit_seconds') {
    const side = pickBestUpperSide(landmarks, 0.35);
    const ls = landmarks[11];
    const rs = landmarks[12];
    const lh = landmarks[23];
    const rh = landmarks[24];
    const lk = landmarks[25];
    const rk = landmarks[26];

    let wallSitPoseOk = false;
    let curY = 0;
    let view: PoseViewMode = 'side';

    if (side && side.knee && side.ankle) {
      const { shoulder, hip, knee, ankle } = side;
      const uprightTorso =
        hip.y > shoulder.y + 0.07 &&
        Math.abs(shoulder.x - hip.x) < Math.abs(shoulder.y - hip.y) * 0.85;
      const kneeAngle = calculateAngleDeg(hip, knee, ankle);
      const hipsAtKneeHeight = Math.abs(hip.y - knee.y) <= 0.14;
      wallSitPoseOk = uprightTorso && kneeAngle >= 62 && kneeAngle <= 128 && hipsAtKneeHeight;
      curY = hip.y;
      view = 'side';
    } else if (
      isJointVisible(ls, 0.34) &&
      isJointVisible(rs, 0.34) &&
      isJointVisible(lh, 0.34) &&
      isJointVisible(rh, 0.34) &&
      isJointVisible(lk, 0.34) &&
      isJointVisible(rk, 0.34)
    ) {
      const avgSY = (ls.y + rs.y) / 2;
      const avgHY = (lh.y + rh.y) / 2;
      const avgKY = (lk.y + rk.y) / 2;
      const torsoH = avgHY - avgSY;
      wallSitPoseOk = torsoH > 0.08 && avgKY - avgHY <= Math.max(0.11, torsoH * 0.52) && avgKY >= avgHY - 0.06;
      curY = avgHY;
      view = 'front';
    } else {
      return holdOrDisarm(prev, next, dt, 'body_not_visible', 1400);
    }

    if (!wallSitPoseOk) {
      return disarm(next, 'go_lower');
    }

    next.viewMode = view;
    next.isAligned = true;
    next.missingMs = 0;

    const dy = prev.lastTrackY !== null ? Math.abs(curY - prev.lastTrackY) : 0;
    next.lastTrackY = curY;

    if (prev.phase === 'disarmed' || prev.phase === 'arming') {
      const anchorY = prev.plankAnchorY ?? curY;
      const movingTooMuch = dy > 0.020 || Math.abs(curY - anchorY) > 0.042;
      if (movingTooMuch) {
        next.phase = 'arming';
        next.armingMs = 0;
        next.plankAnchorY = curY;
        next.feedbackCode = 'hold_to_arm';
      } else {
        const armMs = prev.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.plankAnchorY = anchorY * 0.7 + curY * 0.3;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 700) {
          next.phase = 'up';
          next.baselineHipY = curY;
          next.feedbackCode = 'ready_go_down';
        }
      }
    } else {
      const baseY = prev.baselineHipY ?? curY;
      if (dy > 0.024 || Math.abs(curY - baseY) > 0.085) {
        return disarm(next, 'straighten_body');
      }
      next.holdMs += dt;
      next.reps = Math.floor(next.holdMs / 1000);
      next.feedbackCode = 'ready_go_down';
    }
    return next;
  }

  // =========================================================================
  // JUMPING JACKS (Shoulders + Wrists + Hips Required, Ankles Optional)
  // =========================================================================
  const reqIdx = [11, 12, 15, 16, 23, 24];
  if (!reqIdx.every((i) => isJointVisible(landmarks[i], 0.34))) {
    return holdOrDisarm(prev, next, dt, 'body_not_visible');
  }

  const upright = landmarks[23].y > landmarks[11].y + 0.08;
  if (!upright) return disarm(next, 'stand_upright');

  const wristsUp = landmarks[15].y < landmarks[11].y && landmarks[16].y < landmarks[12].y;
  const wristsDown =
    landmarks[15].y > landmarks[11].y + 0.04 && landmarks[16].y > landmarks[12].y + 0.04;
  const anklesOk = isJointVisible(landmarks[27], 0.34) && isJointVisible(landmarks[28], 0.34);
  const ankleSpread = anklesOk ? Math.abs(landmarks[27].x - landmarks[28].x) : 0;
  const hipSpread = Math.max(0.04, Math.abs(landmarks[23].x - landmarks[24].x));

  next.viewMode = 'front';
  next.isAligned = true;
  next.missingMs = 0;

  if (prev.phase === 'disarmed' || prev.phase === 'arming') {
    if (wristsDown && (!anklesOk || ankleSpread < hipSpread * 1.45)) {
      const armMs = prev.armingMs + dt;
      next.phase = 'arming';
      next.armingMs = armMs;
      next.feedbackCode = 'hold_to_arm';
      if (armMs >= 300) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.feedbackCode = 'ready_go_down';
      }
    } else {
      next.phase = 'arming';
      next.armingMs = 0;
      next.feedbackCode = 'stand_upright';
    }
    return next;
  }

  if (prev.phase === 'up') {
    if (wristsUp && (!anklesOk || ankleSpread > hipSpread * 1.25)) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      next.repStartMs = prev.repStartMs ?? timestampMs;
      if (frames >= 2) {
        next.phase = 'down';
        next.phaseFrames = 0;
        next.feedbackCode = 'push_up';
      }
    } else {
      next.phaseFrames = 0;
    }
    return next;
  }

  if (wristsDown && (!anklesOk || ankleSpread < hipSpread * 1.45)) {
    const frames = prev.phaseFrames + 1;
    next.phaseFrames = frames;
    const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
    if (frames >= 2 && repElapsed >= 300) {
      next.phase = 'up';
      next.phaseFrames = 0;
      next.reps += 1;
      next.repStartMs = null;
      next.feedbackCode = 'rep_counted';
    }
  } else {
    next.phaseFrames = 0;
  }
  return next;
}
