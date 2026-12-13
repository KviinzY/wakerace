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
 * Checks landmark visibility with relaxed edge bounds [-0.05..1.08] so
 * deep reps touching the bottom edge of the camera never randomly drop out.
 */
export function isJointVisible(pt: Landmark2D | undefined, minVis = 0.5): pt is Landmark2D {
  if (!pt) return false;
  const vis = pt.visibility ?? 0;
  return vis >= minVis && pt.x >= -0.05 && pt.x <= 1.05 && pt.y >= -0.05 && pt.y <= 1.08;
}

export interface UpperSideJoints {
  shoulder: Landmark2D;
  elbow: Landmark2D;
  hip: Landmark2D;
  wrist: Landmark2D | null;
  knee: Landmark2D | null;
  ankle: Landmark2D | null;
}

function pickBestUpperSide(landmarks: Landmark2D[], minVis = 0.45): UpperSideJoints | null {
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
  const alpha = 0.55;
  return raw.map((p, i) => ({
    x: prev[i].x * (1 - alpha) + p.x * alpha,
    y: prev[i].y * (1 - alpha) + p.y * alpha,
    visibility: p.visibility,
  }));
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
 * Preserves active 'up'/'down' tracking across up to 450ms of brief joint occlusion
 * (e.g., elbows/wrists dipping behind knees or near the bottom edge of the camera).
 */
function holdOrDisarm(
  prev: PoseTrackerState,
  next: PoseTrackerState,
  dt: number,
  feedbackCode: PoseFeedbackCode
): PoseTrackerState {
  if ((prev.phase === 'up' || prev.phase === 'down') && prev.missingMs + dt < 450) {
    next.missingMs = prev.missingMs + dt;
    next.feedbackCode = prev.phase === 'down' ? 'push_up' : prev.feedbackCode;
    return next;
  }
  return disarm(next, feedbackCode);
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
    return holdOrDisarm(prev, next, dt, 'body_not_visible');
  }

  const landmarks = smoothLandmarks(prev.smoothedLandmarks, rawLandmarks);
  next.smoothedLandmarks = landmarks;
  const isArmed = prev.phase === 'up' || prev.phase === 'down';

  // =========================================================================
  // PUSH-UPS & PLANK (3-Tier Adaptive: Side, Front-Full, Front-Partial)
  // =========================================================================
  if (exercise === 'pushups' || exercise === 'plank_seconds') {
    const nose = landmarks[0];
    const noseOk = isJointVisible(nose, 0.45);

    // Tier 1: True Side-Profile (ankles optional when only one shoulder faces cam, or full horizontal body)
    const lS = landmarks[11];
    const rS = landmarks[12];
    const bothShouldersWideFront =
      isJointVisible(lS, 0.42) &&
      isJointVisible(rS, 0.42) &&
      Math.abs(lS.x - rS.x) >= 0.14 &&
      Math.abs(lS.y - rS.y) <= Math.max(0.14, Math.abs(lS.x - rS.x) * 0.50);
    const frontSW = bothShouldersWideFront ? Math.abs(lS.x - rS.x) : 0;

    const side = pickBestUpperSide(landmarks, 0.45);
    const hasHorizontalAnkle =
      !!side?.ankle && Math.abs(side.shoulder.x - side.ankle.x) > Math.max(0.24, frontSW * 1.12);

    if (noseOk && side && (!bothShouldersWideFront || hasHorizontalAnkle)) {
      const { shoulder, elbow, wrist, hip, ankle } = side;
      const dxTorso = Math.abs(shoulder.x - hip.x);
      const dyTorso = Math.abs(shoulder.y - hip.y);
      const torsoHorizontal = dxTorso > dyTorso * 0.85;

      let fullHorizontalOk = torsoHorizontal;
      if (ankle) {
        const dxFull = Math.abs(shoulder.x - ankle.x);
        const dyFull = Math.abs(shoulder.y - ankle.y);
        fullHorizontalOk =
          torsoHorizontal &&
          dxFull > dyFull * 0.95 &&
          calculateAngleDeg(shoulder, hip, ankle) >= 132;
      }

      // Only require hands visually below shoulders while arming; at deep bottom, shoulder drops below wrist!
      const wristArmOk = !wrist || isArmed || wrist.y > shoulder.y + 0.03;

      if (fullHorizontalOk && wristArmOk && (wrist !== null || isArmed)) {
        if (prev.viewMode === 'front') {
          clearBaselines(next);
        }

        if (isArmed && wrist && prev.baselineWrist && dist2D(wrist, prev.baselineWrist) > 0.11) {
          return disarm(next, 'camera_moving', true);
        }
        if (isArmed && ankle && prev.baselineAnkle && dist2D(ankle, prev.baselineAnkle) > 0.11) {
          return disarm(next, 'camera_moving', true);
        }

        next.viewMode = 'side';
        next.isAligned = true;
        next.missingMs = 0;

        if (exercise === 'plank_seconds') {
          if (next.phase === 'disarmed' || next.phase === 'arming') {
            const armMs = next.armingMs + dt;
            next.phase = 'arming';
            next.armingMs = armMs;
            next.feedbackCode = 'hold_to_arm';
            if (armMs >= 400) {
              next.phase = 'up';
              next.baselineWrist = wrist ? { x: wrist.x, y: wrist.y } : null;
              next.baselineAnkle = ankle ? { x: ankle.x, y: ankle.y } : null;
              next.feedbackCode = 'ready_go_down';
            }
          } else {
            next.holdMs += dt;
            next.reps = Math.floor(next.holdMs / 1000);
            next.feedbackCode = 'ready_go_down';
          }
          return next;
        }

        const activeWrist = wrist ?? prev.baselineWrist;
        if (activeWrist) {
          const elbowAngle = calculateAngleDeg(shoulder, elbow, activeWrist);
          const torsoLen = Math.max(0.12, dist2D(shoulder, hip));
          const minDrop = Math.max(0.04, torsoLen * 0.16);

          if (next.phase === 'disarmed' || next.phase === 'arming') {
            if (elbowAngle >= 138) {
              const armMs = next.armingMs + dt;
              next.phase = 'arming';
              next.armingMs = armMs;
              next.feedbackCode = 'hold_to_arm';
              if (armMs >= 400) {
                next.phase = 'up';
                next.phaseFrames = 0;
                next.baselineShoulderY = shoulder.y;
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
          const dropY = shoulder.y - baseY;
          const deepBottom = elbowAngle <= 112 || shoulder.y >= activeWrist.y - 0.05;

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

          const returnedHigh = shoulder.y <= baseY + minDrop * 0.52;
          if (elbowAngle >= 138 && returnedHigh) {
            const frames = prev.phaseFrames + 1;
            next.phaseFrames = frames;
            const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
            const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
            const sinceLastRep =
              prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
            if (frames >= 2 && repElapsed >= 450 && downElapsed >= 90 && sinceLastRep >= 300) {
              next.phase = 'up';
              next.phaseFrames = 0;
              next.reps += 1;
              next.repStartMs = null;
              next.downEnteredMs = null;
              next.lastRepAtMs = timestampMs;
              next.baselineShoulderY = baseY * 0.65 + shoulder.y * 0.35;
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

    // Check upright sitting/standing rejection before front-facing tiers
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    const lElbow = landmarks[13];
    const rElbow = landmarks[14];
    const lWrist = landmarks[15];
    const rWrist = landmarks[16];

    const shouldersOk =
      noseOk && isJointVisible(lShoulder, 0.42) && isJointVisible(rShoulder, 0.42);
    const elbowsOk = isJointVisible(lElbow, 0.42) && isJointVisible(rElbow, 0.42);
    const wristsOk = isJointVisible(lWrist, 0.42) && isJointVisible(rWrist, 0.42);

    if (!shouldersOk || !elbowsOk) {
      return holdOrDisarm(prev, next, dt, 'body_not_visible');
    }

    const avgShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const avgShoulderX = (lShoulder.x + rShoulder.x) / 2;
    const avgElbowY = (lElbow.y + rElbow.y) / 2;
    const shoulderWidth = Math.abs(lShoulder.x - rShoulder.x);

    const shouldersLevel =
      shoulderWidth >= 0.10 &&
      Math.abs(lShoulder.y - rShoulder.y) <= Math.max(0.14, shoulderWidth * 0.50);

    let verticalTorso = false;
    if (isJointVisible(landmarks[23], 0.50) && isJointVisible(landmarks[24], 0.50)) {
      const avgHipY = (landmarks[23].y + landmarks[24].y) / 2;
      if (avgHipY - avgShoulderY > Math.max(0.22, shoulderWidth * 0.95)) {
        verticalTorso = true;
      }
    }
    if (wristsOk && isJointVisible(landmarks[27], 0.50) && isJointVisible(landmarks[28], 0.50)) {
      const avgWristY = (lWrist.y + rWrist.y) / 2;
      const avgAnkleY = (landmarks[27].y + landmarks[28].y) / 2;
      if (avgAnkleY > avgWristY + 0.16) {
        verticalTorso = true;
      }
    }

    if (!shouldersLevel || verticalTorso) {
      return disarm(next, 'get_horizontal');
    }

    // Tier 2: Front Bilateral with Visible Wrists
    if (wristsOk) {
      const avgWristY = (lWrist.y + rWrist.y) / 2;
      const wristSpread = Math.abs(lWrist.x - rWrist.x);
      const armHeight = avgWristY - avgShoulderY;

      // Only require wrists cleanly below shoulders while ARMING — never disarm when going chest-to-floor!
      const wristsPlantedForArm =
        wristSpread >= shoulderWidth * 0.55 &&
        Math.abs(lWrist.y - rWrist.y) <= 0.15 &&
        avgWristY > avgShoulderY + 0.04;

      if (!isArmed && !wristsPlantedForArm) {
        return disarm(next, 'get_horizontal');
      }

      if (prev.viewMode === 'side') {
        clearBaselines(next);
      }

      if (
        isArmed &&
        prev.baselineLeftWrist &&
        prev.baselineRightWrist &&
        (dist2D(lWrist, prev.baselineLeftWrist) > 0.11 ||
          dist2D(rWrist, prev.baselineRightWrist) > 0.11)
      ) {
        return disarm(next, 'camera_moving', true);
      }

      next.viewMode = 'front';
      next.isAligned = true;
      next.missingMs = 0;

      if (exercise === 'plank_seconds') {
        if (next.phase === 'disarmed' || next.phase === 'arming') {
          const armMs = next.armingMs + dt;
          next.phase = 'arming';
          next.armingMs = armMs;
          next.feedbackCode = 'hold_to_arm';
          if (armMs >= 400) {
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

      if (next.phase === 'disarmed' || next.phase === 'arming') {
        if (armHeight >= 0.10) {
          const armMs = next.armingMs + dt;
          next.phase = 'arming';
          next.armingMs = armMs;
          next.feedbackCode = 'hold_to_arm';
          if (armMs >= 400) {
            next.phase = 'up';
            next.phaseFrames = 0;
            next.baselineShoulderY = avgShoulderY;
            next.baselineShoulderX = avgShoulderX;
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
      const baseArmH = Math.max(0.11, prev.baselineArmHeight ?? armHeight);
      const shoulderDrop = avgShoulderY - baseShoulderY;
      const noseDrop = nose.y - baseNoseY;
      const minDrop = Math.max(0.045, baseArmH * 0.28);
      const minNoseDrop = Math.max(0.035, baseArmH * 0.22);

      const leftElbowAngle = calculateAngleDeg(lShoulder, lElbow, lWrist);
      const rightElbowAngle = calculateAngleDeg(rShoulder, rElbow, rWrist);
      const deepOrBent =
        Math.min(leftElbowAngle, rightElbowAngle) <= 138 ||
        avgShoulderY >= avgElbowY - 0.05 ||
        avgShoulderY >= avgWristY - 0.06;

      if (next.phase === 'up') {
        if (shoulderDrop >= minDrop && noseDrop >= minNoseDrop && deepOrBent) {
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

      const returnedHigh =
        avgShoulderY <= baseShoulderY + minDrop * 0.52 &&
        nose.y <= baseNoseY + minNoseDrop * 0.58;
      if (returnedHigh) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
        const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
        const sinceLastRep =
          prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
        if (frames >= 2 && repElapsed >= 450 && downElapsed >= 90 && sinceLastRep >= 300) {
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

    // Tier 3: Close-Range Partial-Body Front Push-ups (wrists/ankles off bottom edge)
    if (shoulderWidth < 0.14) {
      return holdOrDisarm(prev, next, dt, 'body_not_visible');
    }

    if (prev.viewMode === 'side') {
      clearBaselines(next);
    }

    if (
      isArmed &&
      prev.baselineShoulderX !== null &&
      Math.abs(avgShoulderX - prev.baselineShoulderX) > 0.16
    ) {
      return disarm(next, 'camera_moving', true);
    }

    next.viewMode = 'front';
    next.isAligned = true;
    next.missingMs = 0;

    if (exercise === 'plank_seconds') {
      if (next.phase === 'disarmed' || next.phase === 'arming') {
        const armMs = next.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 400) {
          next.phase = 'up';
          next.baselineShoulderX = avgShoulderX;
          next.feedbackCode = 'ready_go_down';
        }
      } else {
        next.holdMs += dt;
        next.reps = Math.floor(next.holdMs / 1000);
        next.feedbackCode = 'ready_go_down';
      }
      return next;
    }

    if (next.phase === 'disarmed' || next.phase === 'arming') {
      if (avgElbowY >= avgShoulderY + 0.02) {
        const armMs = next.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 400) {
          next.phase = 'up';
          next.phaseFrames = 0;
          next.baselineShoulderY = avgShoulderY;
          next.baselineShoulderX = avgShoulderX;
          next.baselineNoseY = nose.y;
          next.feedbackCode = 'ready_go_down';
        }
      } else {
        next.phase = 'arming';
        next.armingMs = 0;
        next.feedbackCode = 'get_horizontal';
      }
      return next;
    }

    const baseSY = prev.baselineShoulderY ?? avgShoulderY;
    const baseNY = prev.baselineNoseY ?? nose.y;
    const minDrop = Math.max(0.075, shoulderWidth * 0.24);
    const minNoseDrop = Math.max(0.065, shoulderWidth * 0.20);
    const shoulderDrop = avgShoulderY - baseSY;
    const noseDrop = nose.y - baseNY;

    if (next.phase === 'up') {
      if (shoulderDrop >= minDrop && noseDrop >= minNoseDrop) {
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

    if (avgShoulderY <= baseSY + minDrop * 0.50 && nose.y <= baseNY + minNoseDrop * 0.55) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      const sinceLastRep =
        prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
      if (frames >= 2 && repElapsed >= 450 && downElapsed >= 90 && sinceLastRep >= 300) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.reps += 1;
        next.repStartMs = null;
        next.downEnteredMs = null;
        next.lastRepAtMs = timestampMs;
        next.baselineShoulderY = baseSY * 0.65 + avgShoulderY * 0.35;
        next.baselineNoseY = baseNY * 0.65 + nose.y * 0.35;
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
      isJointVisible(lS, 0.42) &&
      isJointVisible(rS, 0.42) &&
      Math.abs(lS.x - rS.x) >= 0.12 &&
      Math.abs(lS.y - rS.y) <= Math.max(0.12, Math.abs(lS.x - rS.x) * 0.48);

    const side = pickBestUpperSide(landmarks, 0.45);
    if (!wideFrontDips && side && side.wrist) {
      const { shoulder, elbow, wrist, hip } = side;
      const handsArmOk = isArmed || wrist.y > shoulder.y + 0.04;
      const hipsBelowShoulders = hip.y > shoulder.y + 0.06;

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
        const minDrop = Math.max(0.04, torsoLen * 0.18);

        if (prev.phase === 'disarmed' || prev.phase === 'arming') {
          if (elbowAngle >= 138) {
            const armMs = prev.armingMs + dt;
            next.phase = 'arming';
            next.armingMs = armMs;
            next.feedbackCode = 'hold_to_arm';
            if (armMs >= 400) {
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
            (elbowAngle <= 118 || shoulderDrop >= minDrop * 1.15) &&
            shoulderDrop >= minDrop &&
            hipDrop >= minDrop * 0.7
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
          elbowAngle >= 138 &&
          shoulder.y <= baseShoulder + minDrop * 0.50 &&
          hip.y <= baseHip + minDrop * 0.55
        ) {
          const frames = prev.phaseFrames + 1;
          next.phaseFrames = frames;
          const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
          const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
          const sinceLastRep =
            prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
          if (frames >= 2 && repElapsed >= 450 && downElapsed >= 90 && sinceLastRep >= 300) {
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

    // Front-Facing Chair Dips (wrists & elbows can be occluded behind torso/hips!)
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    const lHip = landmarks[23];
    const rHip = landmarks[24];

    const frontCoreReady =
      isJointVisible(nose, 0.42) &&
      isJointVisible(lShoulder, 0.42) &&
      isJointVisible(rShoulder, 0.42) &&
      isJointVisible(lHip, 0.42) &&
      isJointVisible(rHip, 0.42);

    if (!frontCoreReady) {
      return holdOrDisarm(prev, next, dt, 'body_not_visible');
    }

    const avgShoulderY = (lShoulder.y + rShoulder.y) / 2;
    const avgShoulderX = (lShoulder.x + rShoulder.x) / 2;
    const avgHipY = (lHip.y + rHip.y) / 2;
    const shoulderWidth = Math.abs(lShoulder.x - rShoulder.x);
    const torsoH = avgHipY - avgShoulderY;

    const levelShoulders =
      shoulderWidth >= 0.07 &&
      Math.abs(lShoulder.y - rShoulder.y) <= Math.max(0.14, shoulderWidth * 0.52);
    if (!levelShoulders || torsoH <= 0.07) {
      return disarm(next, 'stand_upright');
    }

    const lWrist = landmarks[15];
    const rWrist = landmarks[16];
    const wristsVisible = isJointVisible(lWrist, 0.50) && isJointVisible(rWrist, 0.50);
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
      Math.abs(avgShoulderX - prev.baselineShoulderX) > 0.16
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
      if (armMs >= 400) {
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
    const minDrop = Math.max(0.04, baseTorsoH * 0.18);

    const shoulderDrop = avgShoulderY - baseShoulderY;
    const hipDrop = avgHipY - baseHipY;
    const noseDrop = nose.y - baseNoseY;

    if (prev.phase === 'up') {
      if (shoulderDrop >= minDrop && hipDrop >= minDrop * 0.72 && noseDrop >= minDrop * 0.60) {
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

    if (avgShoulderY <= baseShoulderY + minDrop * 0.50 && avgHipY <= baseHipY + minDrop * 0.55) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      const sinceLastRep =
        prev.lastRepAtMs !== null ? timestampMs - prev.lastRepAtMs : Number.POSITIVE_INFINITY;
      if (frames >= 2 && repElapsed >= 450 && downElapsed >= 90 && sinceLastRep >= 300) {
        next.phase = 'up';
        next.phaseFrames = 0;
        next.reps += 1;
        next.repStartMs = null;
        next.downEnteredMs = null;
        next.lastRepAtMs = timestampMs;
        next.baselineShoulderY = baseShoulderY * 0.65 + avgShoulderY * 0.35;
        next.baselineHipY = baseHipY * 0.65 + avgHipY * 0.35;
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
  // SQUATS (Side + Front-Facing Partial-Ankle Support)
  // =========================================================================
  if (exercise === 'squats') {
    const side = pickBestUpperSide(landmarks, 0.45);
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
        if (kneeAngle >= 145) {
          const armMs = prev.armingMs + dt;
          next.phase = 'arming';
          next.armingMs = armMs;
          next.feedbackCode = 'hold_to_arm';
          if (armMs >= 400) {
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
        if ((kneeAngle <= 115 && hipDrop >= 0.045) || hipDrop >= 0.06) {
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
          next.repStartMs = kneeAngle < 142 ? (prev.repStartMs ?? timestampMs) : null;
          next.feedbackCode = kneeAngle < 142 ? 'go_lower' : 'ready_go_down';
        }
        return next;
      }

      if (kneeAngle >= 142 && hip.y <= baseHip + 0.045) {
        const frames = prev.phaseFrames + 1;
        next.phaseFrames = frames;
        const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
        const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
        if (frames >= 2 && repElapsed >= 500 && downElapsed >= 100) {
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
        isJointVisible(ls, 0.42) &&
        isJointVisible(rs, 0.42) &&
        isJointVisible(lh, 0.42) &&
        isJointVisible(rh, 0.42) &&
        isJointVisible(lk, 0.42) &&
        isJointVisible(rk, 0.42)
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
      if (armMs >= 400) {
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
    const minDrop = Math.max(0.05, baseTorso * 0.22);
    const sDrop = avgSY - baseSY;
    const hDrop = avgHY - baseHY;

    if (prev.phase === 'up') {
      if (hDrop >= minDrop && sDrop >= minDrop * 0.85) {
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

    if (avgSY <= baseSY + minDrop * 0.48 && avgHY <= baseHY + minDrop * 0.52) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      const downElapsed = timestampMs - (prev.downEnteredMs ?? timestampMs);
      if (frames >= 2 && repElapsed >= 500 && downElapsed >= 100) {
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
    const side = pickBestUpperSide(landmarks, 0.45);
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
      if (hipAngle >= 115) {
        const armMs = prev.armingMs + dt;
        next.phase = 'arming';
        next.armingMs = armMs;
        next.feedbackCode = 'hold_to_arm';
        if (armMs >= 450) {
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
      if (hipAngle <= 85) {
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

    if (hipAngle >= 115) {
      const frames = prev.phaseFrames + 1;
      next.phaseFrames = frames;
      const repElapsed = timestampMs - (prev.repStartMs ?? timestampMs);
      if (frames >= 2 && repElapsed >= 500) {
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
  // JUMPING JACKS (Shoulders + Wrists + Hips Required, Ankles Optional)
  // =========================================================================
  const reqIdx = [11, 12, 15, 16, 23, 24];
  if (!reqIdx.every((i) => isJointVisible(landmarks[i], 0.42))) {
    return holdOrDisarm(prev, next, dt, 'body_not_visible');
  }

  const upright = landmarks[23].y > landmarks[11].y + 0.08;
  if (!upright) return disarm(next, 'stand_upright');

  const wristsUp = landmarks[15].y < landmarks[11].y && landmarks[16].y < landmarks[12].y;
  const wristsDown =
    landmarks[15].y > landmarks[11].y + 0.04 && landmarks[16].y > landmarks[12].y + 0.04;
  const anklesOk = isJointVisible(landmarks[27], 0.42) && isJointVisible(landmarks[28], 0.42);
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
      if (armMs >= 400) {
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
    if (frames >= 2 && repElapsed >= 350) {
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
