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
  phaseFrames: number;
  lastTimestampMs: number | null;
  repStartMs: number | null;
  downEnteredMs: number | null;
  lastRepAtMs: number | null;
  baselineShoulderY: number | null;
  baselineNoseY: number | null;
  baselineArmHeight: number | null;
  baselineHipY: number | null;
  baselineWrist: { x: number; y: number } | null;
  baselineLeftWrist: { x: number; y: number } | null;
  baselineRightWrist: { x: number; y: number } | null;
  baselineAnkle: { x: number; y: number } | null;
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
    phaseFrames: 0,
    lastTimestampMs: null,
    repStartMs: null,
    downEnteredMs: null,
    lastRepAtMs: null,
    baselineShoulderY: null,
    baselineNoseY: null,
    baselineArmHeight: null,
    baselineHipY: null,
    baselineWrist: null,
    baselineLeftWrist: null,
    baselineRightWrist: null,
    baselineAnkle: null,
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
 * Requires explicit visibility >= minVis (missing visibility defaults to 0!)
 * AND strictly inside normalized camera bounds [0.01, 0.99] so hallucinated
 * off-screen MediaPipe limbs are always rejected.
 */
export function isJointVisible(pt: Landmark2D | undefined, minVis = 0.65): pt is Landmark2D {
  if (!pt) return false;
  const vis = pt.visibility ?? 0;
  return vis >= minVis && pt.x >= 0.01 && pt.x <= 0.99 && pt.y >= 0.01 && pt.y <= 0.99;
}

export interface SideJoints {
  shoulder: Landmark2D;
  elbow: Landmark2D;
  wrist: Landmark2D;
  hip: Landmark2D;
  knee: Landmark2D;
  ankle: Landmark2D;
}

function pickBestSide(landmarks: Landmark2D[], minVis = 0.72): SideJoints | null {
  const leftIdx = [11, 13, 15, 23, 25, 27] as const;
  const rightIdx = [12, 14, 16, 24, 26, 28] as const;

  const leftOk = leftIdx.every((i) => isJointVisible(landmarks[i], minVis));
  const rightOk = rightIdx.every((i) => isJointVisible(landmarks[i], minVis));

  const minLeft = leftOk
    ? Math.min(...leftIdx.map((i) => landmarks[i].visibility ?? 0))
    : -1;
  const minRight = rightOk
    ? Math.min(...rightIdx.map((i) => landmarks[i].visibility ?? 0))
    : -1;

  if (!leftOk && !rightOk) return null;
  const idx = minRight >= minLeft ? rightIdx : leftIdx;
  return {
    shoulder: landmarks[idx[0]],
    elbow: landmarks[idx[1]],
    wrist: landmarks[idx[2]],
    hip: landmarks[idx[3]],
    knee: landmarks[idx[4]],
    ankle: landmarks[idx[5]],
  };
}

function smoothLandmarks(prev: Landmark2D[] | null, raw: Landmark2D[]): Landmark2D[] {
  if (!prev || prev.length !== raw.length) {
    return raw.map((p) => ({ ...p }));
  }
  const alpha = 0.55;
  return raw.map((p, i) => ({
    x: prev[i].x * (1 - alpha) + p.x * alpha,
    y: prev[i].y * (1 - alpha) + p.y * alpha,
    visibility: p.visibility,
  }));
}

function disarm(
  next: PoseTrackerState,
  feedbackCode: PoseFeedbackCode,
  resetSmooth = false
): PoseTrackerState {
  next.phase = 'disarmed';
  next.viewMode = 'none';
  next.armingMs = 0;
  next.phaseFrames = 0;
  next.repStartMs = null;
  next.downEnteredMs = null;
  next.baselineShoulderY = null;
  next.baselineNoseY = null;
  next.baselineArmHeight = null;
  next.baselineHipY = null;
  next.baselineWrist = null;
  next.baselineLeftWrist = null;
  next.baselineRightWrist = null;
  next.baselineAnkle = null;
  next.isAligned = false;
  next.feedbackCode = feedbackCode;
  if (resetSmooth) next.smoothedLandmarks = null;
  return next;
}

/**
 * Strict anti-cheat pose tracker for pushups, squats, situps, jumping_jacks, and plank_seconds.
 * Designed so holding/shaking the phone near your face or sitting in a chair NEVER counts reps.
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

  if (rawLandmarks.length < 29) {
    return disarm(next, 'body_not_visible');
  }

  const landmarks = smoothLandmarks(prev.smoothedLandmarks, rawLandmarks);
  next.smoothedLandmarks = landmarks;

  if (exercise === 'pushups' || exercise === 'plank_seconds') {
    const nose = landmarks[0];
    const noseOk = isJointVisible(nose, 0.6);

    // 1. Try Side-Profile Mode first (full body head-to-ankles horizontal across frame)
    const side = pickBestSide(landmarks, 0.65);
    if (noseOk && side) {
      const { shoulder, elbow, wrist, hip, ankle } = side;
      const dxFull = Math.abs(shoulder.x - ankle.x);
      const dyFull = Math.abs(shoulder.y - ankle.y);
      const dxTorso = Math.abs(shoulder.x - hip.x);
      const dyTorso = Math.abs(shoulder.y - hip.y);

      const isHorizontal = dxFull > dyFull * 1.12 && dxTorso > dyTorso * 1.02;
      const handsBelowShoulders = wrist.y > shoulder.y + 0.04;

      if (isHorizontal && handsBelowShoulders) {
        const bodyLine = calculateAngleDeg(shoulder, hip, ankle);
        if (bodyLine < 142) {
          return disarm(next, 'straighten_body');
        }

        if (prev.viewMode === 'front') {
          next.phase = 'disarmed';
          next.armingMs = 0;
          next.phaseFrames = 0;
          next.repStartMs = null;
          next.downEnteredMs = null;
          next.baselineShoulderY = null;
          next.baselineNoseY = null;
          next.baselineArmHeight = null;
          next.baselineLeftWrist = null;
          next.baselineRightWrist = null;
        }

        if (
          (next.phase === 'up' || next.phase === 'down') &&
          prev.baselineWrist &&
          prev.baselineAnkle
        ) {
          if (
            dist2D(wrist, prev.baselineWrist) > 0.11 ||
            dist2D(ankle, prev.baselineAnkle) > 0.11
          ) {
            return disarm(next, 'camera_moving', true);
          }
        }

        next.viewMode = 'side';
        next.isAligned = true;

        if (exercise === 'plank_seconds') {
          if (next.phase === 'disarmed' || next.phase === 'arming') {
            const armMs = next.armingMs + dt;
            next.phase = 'arming';
            next.armingMs = armMs;
            next.feedbackCode = 'hold_to_arm';
            if (armMs >= 550) {
              next.phase = 'up';
              next.baselineWrist = { x: wrist.x, y: wrist.y };
              next.baselineAnkle = { x: ankle.x, y: ankle.y };
              next.feedbackCode = 'ready_go_down';
            }
          } else {
            next.holdMs += dt;
            next.reps = Math.floor(next.holdMs / 1000);
            next.feedbackCode = 'ready_go_down';
          }
          return next;
        }

        const elbowAngle = calculateAngleDeg(shoulder, elbow, wrist);
        const torsoLen = Math.max(0.12, dist2D(shoulder, hip));
        const minDrop = Math.max(0.05, torsoLen * 0.18);

        if (next.phase === 'disarmed' || next.phase === 'arming') {
          if (elbowAngle >= 148) {
            const armMs = next.armingMs + dt;
            next.phase = 'arming';
            next.armingMs = armMs;
            next.feedbackCode = 'hold_to_arm';
            if (armMs >= 550) {
              next.phase = 'up';
              next.phaseFrames = 0;
              next.baselineShoulderY = shoulder.y;
              next.baselineWrist = { x: wrist.x, y: wrist.y };
              next.baselineAnkle = { x: ankle.x, y: ankle.y };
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
        const dropY = shoulder.y - baseY;

        if (next.phase === 'up') {
          if (elbowAngle <= 95 && dropY >= minDrop) {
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
            next.repStartMs = elbowAngle < 142 ? (prev.repStartMs ?? timestampMs) : null;
            next.feedbackCode = elbowAngle < 142 ? 'go_lower' : 'ready_go_down';
          }
          return next;
        }

        // next.phase === 'down'
        const returnedHigh = shoulder.y <= baseY + minDrop * 0.48;
        if (elbowAngle >= 148 && returnedHigh) {
          const frames = prev.phaseFrames + 1;
          next.phaseFrames = frames;
          const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
          const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
          const sinceLastRep =
            prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;

          if (frames >= 2 && repElapsed >= 600 && downElapsed >= 120 && sinceLastRep >= 380) {
            next.phase = 'up';
            next.phaseFrames = 0;
            next.reps += 1;
            next.repStartMs = null;
            next.downEnteredMs = null;
            next.lastRepAtMs = timestampMs;
            next.baselineShoulderY = baseY * 0.6 + shoulder.y * 0.4;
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

    // 2. Automatic Front-Facing Bilateral Mode (ankles/knees may be occluded behind torso)
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    const lElbow = landmarks[13];
    const rElbow = landmarks[14];
    const lWrist = landmarks[15];
    const rWrist = landmarks[16];

    const frontVisible =
      noseOk &&
      isJointVisible(lShoulder, 0.58) &&
      isJointVisible(rShoulder, 0.58) &&
      isJointVisible(lElbow, 0.58) &&
      isJointVisible(rElbow, 0.58) &&
      isJointVisible(lWrist, 0.58) &&
      isJointVisible(rWrist, 0.58);

    if (!frontVisible) {
      return disarm(next, 'body_not_visible');
    }

    const avgShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const avgElbowY = (lElbow.y + rElbow.y) / 2;
    const avgWristY = (lWrist.y + rWrist.y) / 2;
    const shoulderWidth = Math.abs(lShoulder.x - rShoulder.x);
    const wristSpread = Math.abs(lWrist.x - rWrist.x);
    const armHeight = avgWristY - avgShoulderY;

    const shouldersLevel =
      shoulderWidth >= 0.1 &&
      Math.abs(lShoulder.y - rShoulder.y) <= Math.max(0.12, shoulderWidth * 0.48);
    const wristsPlantedLevel =
      wristSpread >= shoulderWidth * 0.65 &&
      Math.abs(lWrist.y - rWrist.y) <= 0.13 &&
      avgWristY > avgShoulderY + 0.06 &&
      lWrist.y > lShoulder.y + 0.03 &&
      rWrist.y > rShoulder.y + 0.03;

    // Block upright sitting or standing in front of camera
    let verticalTorso = false;
    if (isJointVisible(landmarks[23], 0.55) && isJointVisible(landmarks[24], 0.55)) {
      const avgHipY = (landmarks[23].y + landmarks[24].y) / 2;
      if (avgHipY - avgShoulderY > Math.max(0.22, shoulderWidth * 0.95)) {
        verticalTorso = true;
      }
    }
    if (isJointVisible(landmarks[27], 0.55) && isJointVisible(landmarks[28], 0.55)) {
      const avgAnkleY = (landmarks[27].y + landmarks[28].y) / 2;
      if (avgAnkleY > avgWristY + 0.15) {
        verticalTorso = true;
      }
    }

    if (!shouldersLevel || !wristsPlantedLevel || verticalTorso) {
      return disarm(next, 'get_horizontal');
    }

    if (prev.viewMode === 'side') {
      next.phase = 'disarmed';
      next.armingMs = 0;
      next.phaseFrames = 0;
      next.repStartMs = null;
      next.downEnteredMs = null;
      next.baselineShoulderY = null;
      next.baselineNoseY = null;
      next.baselineArmHeight = null;
      next.baselineWrist = null;
      next.baselineAnkle = null;
    }

    if (
      (next.phase === 'up' || next.phase === 'down') &&
      prev.baselineLeftWrist &&
      prev.baselineRightWrist
    ) {
      if (
        dist2D(lWrist, prev.baselineLeftWrist) > 0.11 ||
        dist2D(rWrist, prev.baselineRightWrist) > 0.11
      ) {
        return disarm(next, 'camera_moving', true);
      }
    }

    next.viewMode = 'front';
    next.isAligned = true;

    if (exercise === 'plank_seconds') {
      if (next.phase === 'disarmed' || next.phase === 'arming') {
        const armMs = next.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 500) {
          next.phase = 'up';
          next.baselineLeftWrist = { x: lWrist.x, y: lWrist.y };
          next.baselineRightWrist = { x: rWrist.x, y: rWrist.y };
          next.feedbackCode = 'ready_go_down';
        }
      } else {
        next.holdMs += dt;
        next.reps = Math.floor(next.holdMs / 1000);
        next.feedbackCode = 'ready_go_down';
      }
      return next;
    }

    // Front-facing pushup state machine
    if (next.phase === 'disarmed' || next.phase === 'arming') {
      if (armHeight >= 0.12) {
        const armMs = next.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 500) {
          next.phase = 'up';
          next.phaseFrames = 0;
          next.baselineShoulderY = avgShoulderY;
          next.baselineNoseY = nose.y;
          next.baselineArmHeight = armHeight;
          next.baselineLeftWrist = { x: lWrist.x, y: lWrist.y };
          next.baselineRightWrist = { x: rWrist.x, y: rWrist.y };
          next.feedbackCode = 'ready_go_down';
        }
      } else {
        next.phase = 'arming';
        next.armingMs = 0;
        next.feedbackCode = 'straighten_body';
      }
      return next;
    }

    const baseShoulderY = prev.baselineShoulderY ?? avgShoulderY;
    const baseNoseY = prev.baselineNoseY ?? nose.y;
    const baseArmH = Math.max(0.12, prev.baselineArmHeight ?? armHeight);
    const shoulderDrop = avgShoulderY - baseShoulderY;
    const noseDrop = nose.y - baseNoseY;
    const minDrop = Math.max(0.05, baseArmH * 0.32);
    const minNoseDrop = Math.max(0.04, baseArmH * 0.25);

    const leftElbowAngle = calculateAngleDeg(lShoulder, lElbow, lWrist);
    const rightElbowAngle = calculateAngleDeg(rShoulder, rElbow, rWrist);
    const elbowsBent =
      Math.min(leftElbowAngle, rightElbowAngle) <= 135 || avgShoulderY >= avgElbowY - 0.05;

    if (next.phase === 'up') {
      if (shoulderDrop >= minDrop && noseDrop >= minNoseDrop && elbowsBent) {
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

    // next.phase === 'down'
    const returnedHigh =
      avgShoulderY <= baseShoulderY + minDrop * 0.48 && nose.y <= baseNoseY + minNoseDrop * 0.55;
    if (returnedHigh) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      const sinceLastRep =
        prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;

      if (frames >= 2 && repElapsed >= 550 && downElapsed >= 120 && sinceLastRep >= 380) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.reps += 1;
        next.repStartMs = null;
        next.downEnteredMs = null;
        next.lastRepAtMs = timestampMs;
        next.baselineShoulderY = baseShoulderY * 0.65 + avgShoulderY * 0.35;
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

  if (exercise === 'chair_dips') {
    const nose = landmarks[0];
    const side = pickBestSide(landmarks, 0.62);
    if (side) {
      const { shoulder, elbow, wrist, hip, knee } = side;
      const handsAnchoredBelowShoulders = wrist.y > shoulder.y + 0.06;
      const hipsBelowShoulders = hip.y > shoulder.y + 0.08;
      const kneeVisible = isJointVisible(knee, 0.55);

      if (handsAnchoredBelowShoulders && hipsBelowShoulders && kneeVisible) {
        if (prev.viewMode === 'front') {
          next.phase = 'disarmed';
          next.armingMs = 0;
          next.phaseFrames = 0;
          next.repStartMs = null;
          next.downEnteredMs = null;
          next.baselineShoulderY = null;
          next.baselineHipY = null;
          next.baselineLeftWrist = null;
          next.baselineRightWrist = null;
        }

        if ((prev.phase === 'up' || prev.phase === 'down') && prev.baselineWrist) {
          if (dist2D(wrist, prev.baselineWrist) > 0.11) {
            return disarm(next, 'camera_moving', true);
          }
        }

        next.viewMode = 'side';
        next.isAligned = true;
        const elbowAngle = calculateAngleDeg(shoulder, elbow, wrist);
        const torsoLen = Math.max(0.14, dist2D(shoulder, hip));
        const minDrop = Math.max(0.045, torsoLen * 0.22);

        if (prev.phase === 'disarmed' || prev.phase === 'arming') {
          if (elbowAngle >= 145) {
            const armMs = prev.armingMs + dt;
            next.phase = 'arming';
            next.armingMs = armMs;
            next.feedbackCode = 'hold_to_arm';
            if (armMs >= 500) {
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
          if (elbowAngle <= 108 && shoulderDrop >= minDrop && hipDrop >= minDrop * 0.8) {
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
            next.repStartMs = elbowAngle < 138 ? (prev.repStartMs ?? timestampMs) : null;
            next.feedbackCode = elbowAngle < 138 ? 'go_lower' : 'ready_go_down';
          }
          return next;
        }

        // prev.phase === 'down'
        if (
          elbowAngle >= 145 &&
          shoulder.y <= baseShoulder + minDrop * 0.45 &&
          hip.y <= baseHip + minDrop * 0.5
        ) {
          const frames = prev.phaseFrames + 1;
          next.phaseFrames = frames;
          const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
          const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
          const sinceLastRep =
            prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
          if (frames >= 2 && repElapsed >= 550 && downElapsed >= 120 && sinceLastRep >= 380) {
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

    // Front-facing Chair Dips fallback
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    const lElbow = landmarks[13];
    const rElbow = landmarks[14];
    const lWrist = landmarks[15];
    const rWrist = landmarks[16];
    const lHip = landmarks[23];
    const rHip = landmarks[24];

    const frontReady =
      isJointVisible(nose, 0.58) &&
      isJointVisible(lShoulder, 0.58) &&
      isJointVisible(rShoulder, 0.58) &&
      isJointVisible(lElbow, 0.58) &&
      isJointVisible(rElbow, 0.58) &&
      isJointVisible(lWrist, 0.58) &&
      isJointVisible(rWrist, 0.58) &&
      isJointVisible(lHip, 0.58) &&
      isJointVisible(rHip, 0.58);

    if (!frontReady) {
      return disarm(next, 'body_not_visible');
    }

    const avgShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const avgElbowY = (lElbow.y + rElbow.y) / 2;
    const avgWristY = (lWrist.y + rWrist.y) / 2;
    const avgHipY = (lHip.y + rHip.y) / 2;
    const shoulderWidth = Math.abs(lShoulder.x - rShoulder.x);
    const armHeight = avgWristY - avgShoulderY;

    const levelShoulders =
      shoulderWidth >= 0.08 && Math.abs(lShoulder.y - rShoulder.y) <= Math.max(0.12, shoulderWidth * 0.48);
    const handsBelowShoulders = avgWristY > avgShoulderY + 0.08;
    const hipsBelowShoulders = avgHipY > avgShoulderY + 0.08;

    if (!levelShoulders || !handsBelowShoulders || !hipsBelowShoulders) {
      return disarm(next, 'stand_upright');
    }

    if (prev.viewMode === 'side') {
      next.phase = 'disarmed';
      next.armingMs = 0;
      next.phaseFrames = 0;
      next.repStartMs = null;
      next.downEnteredMs = null;
      next.baselineShoulderY = null;
      next.baselineHipY = null;
      next.baselineArmHeight = null;
      next.baselineWrist = null;
    }

    if ((prev.phase === 'up' || prev.phase === 'down') && prev.baselineLeftWrist && prev.baselineRightWrist) {
      if (
        dist2D(lWrist, prev.baselineLeftWrist) > 0.11 ||
        dist2D(rWrist, prev.baselineRightWrist) > 0.11
      ) {
        return disarm(next, 'camera_moving', true);
      }
    }

    next.viewMode = 'front';
    next.isAligned = true;

    if (prev.phase === 'disarmed' || prev.phase === 'arming') {
      if (armHeight >= 0.11) {
        const armMs = prev.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 500) {
          next.phase = 'up';
          next.phaseFrames = 0;
          next.baselineShoulderY = avgShoulderY;
          next.baselineHipY = avgHipY;
          next.baselineArmHeight = armHeight;
          next.baselineLeftWrist = { x: lWrist.x, y: lWrist.y };
          next.baselineRightWrist = { x: rWrist.x, y: rWrist.y };
          next.feedbackCode = 'ready_go_down';
        }
      } else {
        next.phase = 'arming';
        next.armingMs = 0;
        next.feedbackCode = 'straighten_body';
      }
      return next;
    }

    const baseShoulderY = prev.baselineShoulderY ?? avgShoulderY;
    const baseHipY = prev.baselineHipY ?? avgHipY;
    const baseArmH = Math.max(0.11, prev.baselineArmHeight ?? armHeight);
    const shoulderDrop = avgShoulderY - baseShoulderY;
    const hipDrop = avgHipY - baseHipY;
    const minDrop = Math.max(0.045, baseArmH * 0.28);
    const minHipDrop = Math.max(0.04, baseArmH * 0.24);
    const leftElbowAngle = calculateAngleDeg(lShoulder, lElbow, lWrist);
    const rightElbowAngle = calculateAngleDeg(rShoulder, rElbow, rWrist);
    const elbowsBent =
      Math.min(leftElbowAngle, rightElbowAngle) <= 135 || avgShoulderY >= avgElbowY - 0.05;

    if (prev.phase === 'up') {
      if (shoulderDrop >= minDrop && hipDrop >= minHipDrop && elbowsBent) {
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
        next.repStartMs = shoulderDrop >= minDrop * 0.35 ? (prev.repStartMs ?? timestampMs) : null;
        next.feedbackCode = shoulderDrop >= minDrop * 0.35 ? 'go_lower' : 'ready_go_down';
      }
      return next;
    }

    if (
      avgShoulderY <= baseShoulderY + minDrop * 0.48 &&
      avgHipY <= baseHipY + minHipDrop * 0.55
    ) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      const sinceLastRep =
        prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
      if (frames >= 2 && repElapsed >= 550 && downElapsed >= 120 && sinceLastRep >= 380) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.reps += 1;
        next.repStartMs = null;
        next.downEnteredMs = null;
        next.lastRepAtMs = timestampMs;
        next.baselineShoulderY = baseShoulderY * 0.65 + avgShoulderY * 0.35;
        next.baselineHipY = baseHipY * 0.65 + avgHipY * 0.35;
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

  if (exercise === 'squats') {
    const side = pickBestSide(landmarks, 0.72);
    if (!side) return disarm(next, 'body_not_visible');

    const { shoulder, hip, knee, ankle } = side;
    const upright = hip.y > shoulder.y + 0.1 && ankle.y > knee.y + 0.06;
    if (!upright) return disarm(next, 'stand_upright');

    if ((prev.phase === 'up' || prev.phase === 'down') && prev.baselineAnkle) {
      if (dist2D(ankle, prev.baselineAnkle) > 0.11) {
        return disarm(next, 'camera_moving', true);
      }
    }

    next.isAligned = true;
    const kneeAngle = calculateAngleDeg(hip, knee, ankle);

    if (prev.phase === 'disarmed' || prev.phase === 'arming') {
      if (kneeAngle >= 158) {
        const armMs = prev.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 600) {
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
      if (kneeAngle <= 98 && hipDrop >= 0.055) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        next.repStartMs = prev.repStartMs ?? timestampMs;
        if (frames >= 3) {
          next.phase = 'down';
          next.phaseFrames = 0;
          next.downEnteredMs = timestampMs;
          next.feedbackCode = 'push_up';
        } else {
          next.feedbackCode = 'go_lower';
        }
      } else {
        next.phaseFrames = 0;
        next.repStartMs = kneeAngle < 148 ? (prev.repStartMs ?? timestampMs) : null;
        next.feedbackCode = kneeAngle < 148 ? 'go_lower' : 'ready_go_down';
      }
      return next;
    }

    if (kneeAngle >= 158 && hip.y <= baseHip + 0.04) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      if (frames >= 3 && repElapsed >= 750 && downElapsed >= 150) {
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

  if (exercise === 'situps') {
    const side = pickBestSide(landmarks, 0.72);
    if (!side) return disarm(next, 'body_not_visible');

    const { shoulder, hip, knee, ankle } = side;
    if ((prev.phase === 'up' || prev.phase === 'down') && prev.baselineAnkle) {
      if (dist2D(ankle, prev.baselineAnkle) > 0.12) {
        return disarm(next, 'camera_moving', true);
      }
    }

    next.isAligned = true;
    const hipAngle = calculateAngleDeg(shoulder, hip, knee);

    if (prev.phase === 'disarmed' || prev.phase === 'arming') {
      if (hipAngle >= 125) {
        const armMs = prev.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 600) {
          next.phase = 'down'; // lying flat is starting position
          next.phaseFrames = 0;
          next.baselineAnkle = { x: ankle.x, y: ankle.y };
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
      if (hipAngle <= 72) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        next.repStartMs = prev.repStartMs ?? timestampMs;
        if (frames >= 3) {
          next.phase = 'up';
          next.phaseFrames = 0;
          next.downEnteredMs = timestampMs;
          next.feedbackCode = 'lie_flat';
        }
      } else {
        next.phaseFrames = 0;
        next.repStartMs = hipAngle < 115 ? (prev.repStartMs ?? timestampMs) : null;
        next.feedbackCode = 'push_up';
      }
      return next;
    }

    // Returning flat from crunched up
    if (hipAngle >= 125) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      if (frames >= 3 && repElapsed >= 750) {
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

  // jumping_jacks: require both left and right full body visible upright
  const reqIdx = [11, 12, 15, 16, 23, 24, 27, 28];
  if (!reqIdx.every((i) => isJointVisible(landmarks[i], 0.70))) {
    return disarm(next, 'body_not_visible');
  }

  const wristsUp = landmarks[15].y < landmarks[11].y && landmarks[16].y < landmarks[12].y;
  const wristsDown = landmarks[15].y > landmarks[11].y + 0.04 && landmarks[16].y > landmarks[12].y + 0.04;
  const ankleSpread = Math.abs(landmarks[27].x - landmarks[28].x);
  const hipSpread = Math.max(0.04, Math.abs(landmarks[23].x - landmarks[24].x));
  const upright = landmarks[23].y > landmarks[11].y + 0.1 && landmarks[27].y > landmarks[23].y + 0.1;

  if (!upright) return disarm(next, 'stand_upright');
  next.isAligned = true;

  if (prev.phase === 'disarmed' || prev.phase === 'arming') {
    if (wristsDown && ankleSpread < hipSpread * 1.35) {
      const armMs = prev.armingMs + dt;
      next.phase = 'arming';
      next.armingMs = armMs;
      next.feedbackCode = 'hold_to_arm';
      if (armMs >= 500) {
        next.phase = 'up'; // closed stance armed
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
    if (wristsUp && ankleSpread > hipSpread * 1.5) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      next.repStartMs = prev.repStartMs ?? timestampMs;
      if (frames >= 2) {
        next.phase = 'down'; // open star
        next.phaseFrames = 0;
        next.feedbackCode = 'push_up';
      }
    } else {
      next.phaseFrames = 0;
    }
    return next;
  }

  if (wristsDown && ankleSpread < hipSpread * 1.25) {
    const frames = prev.phaseFrames + 1;
    next.phaseFrames = frames;
    const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
    if (frames >= 2 && repElapsed >= 450) {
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
