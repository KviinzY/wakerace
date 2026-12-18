import { describe, expect, it } from 'vitest';
import {
  calculateAngleDeg,
  createInitialPoseState,
  Landmark2D,
  PoseTrackerState,
  stepPoseTracker,
} from './poseMath';

function blankLandmarks(visibility = 0.95): Landmark2D[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility }));
}

function makeHorizontalPushupFrame(
  shoulderY: number,
  elbowOffset: { x: number; y: number },
  wristX = 0.25,
  wristY = 0.72
): Landmark2D[] {
  const lm = blankLandmarks(0.95);
  lm[0] = { x: 0.18, y: shoulderY - 0.04, visibility: 0.95 }; // nose
  // Right side aligned horizontally across frame (shoulder 0.26 -> hip 0.52 -> ankle 0.80)
  lm[12] = { x: 0.26, y: shoulderY, visibility: 0.95 };
  lm[14] = { x: 0.26 + elbowOffset.x, y: shoulderY + elbowOffset.y, visibility: 0.95 };
  lm[16] = { x: wristX, y: wristY, visibility: 0.95 };
  lm[24] = { x: 0.52, y: 0.52, visibility: 0.95 };
  lm[26] = { x: 0.66, y: 0.56, visibility: 0.95 };
  lm[28] = { x: 0.80, y: 0.60, visibility: 0.95 };
  return lm;
}

function armPushups(startTime = 0): PoseTrackerState {
  let st = createInitialPoseState();
  // Extended arm plank: shoulder (0.26, 0.42), elbow (0.255, 0.57), wrist (0.25, 0.72) => ~180 deg
  const upFrame = makeHorizontalPushupFrame(0.42, { x: -0.005, y: 0.15 });
  for (let t = startTime; t <= startTime + 1000; t += 200) {
    st = stepPoseTracker(st, 'pushups', upFrame, t);
  }
  return st;
}

describe('poseMath anti-cheat', () => {
  it('calculates 90 degree joint angles accurately', () => {
    const angle = calculateAngleDeg({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 });
    expect(Math.round(angle)).toBe(90);
  });

  it('NEVER counts pushups when only face/shoulders are visible (holding phone 10cm from face)', () => {
    let st = createInitialPoseState();
    const faceOnly = blankLandmarks(0.05);
    faceOnly[0] = { x: 0.5, y: 0.45, visibility: 0.99 };
    faceOnly[11] = { x: 0.35, y: 0.8, visibility: 0.9 };
    faceOnly[12] = { x: 0.65, y: 0.8, visibility: 0.9 };
    // Lower body hallucinated off-screen or invisible
    faceOnly[24] = { x: 0.5, y: 1.4, visibility: 0.2 };
    faceOnly[28] = { x: 0.5, y: 1.9, visibility: 0.1 };

    for (let t = 0; t <= 3000; t += 100) {
      st = stepPoseTracker(st, 'pushups', faceOnly, t);
    }
    expect(st.reps).toBe(0);
    expect(st.phase).toBe('disarmed');
    expect(st.feedbackCode).toBe('body_not_visible');
  });

  it('NEVER counts pushups while sitting upright in a chair even with full body visible', () => {
    let st = createInitialPoseState();
    const sitting = blankLandmarks(0.95);
    sitting[0] = { x: 0.5, y: 0.15, visibility: 0.95 };
    sitting[12] = { x: 0.5, y: 0.28, visibility: 0.95 }; // vertical torso above hip
    sitting[14] = { x: 0.5, y: 0.45, visibility: 0.95 };
    sitting[16] = { x: 0.5, y: 0.60, visibility: 0.95 };
    sitting[24] = { x: 0.5, y: 0.58, visibility: 0.95 };
    sitting[26] = { x: 0.5, y: 0.76, visibility: 0.95 };
    sitting[28] = { x: 0.5, y: 0.92, visibility: 0.95 };

    for (let t = 0; t <= 2000; t += 100) {
      st = stepPoseTracker(st, 'pushups', sitting, t);
    }
    expect(st.reps).toBe(0);
    expect(st.feedbackCode).toBe('get_horizontal');
  });

  it('immediately disarms and ignores reps when phone accelerometer detects movement/shaking', () => {
    let st = armPushups(0);
    expect(st.phase).toBe('up');

    const downFrame = makeHorizontalPushupFrame(0.56, { x: 0.12, y: 0.14 });
    st = stepPoseTracker(st, 'pushups', downFrame, 1200, true);
    expect(st.phase).toBe('disarmed');
    expect(st.feedbackCode).toBe('camera_moving');
    expect(st.reps).toBe(0);
  });

  it('disarms if wrists drift across the camera frame (phone shaking without accelerometer)', () => {
    let st = armPushups(0);
    expect(st.phase).toBe('up');

    // Shift wrist horizontally by 0.20 (impossible if hands are planted on the floor)
    const shakenFrame = makeHorizontalPushupFrame(0.56, { x: 0.12, y: 0.14 }, 0.45, 0.72);
    st = stepPoseTracker(st, 'pushups', shakenFrame, 1200, false);
    st = stepPoseTracker(st, 'pushups', shakenFrame, 1250, false);
    expect(st.phase).toBe('disarmed');
    expect(st.feedbackCode).toBe('camera_moving');
    expect(st.reps).toBe(0);
  });

  it('counts 1 clean pushup only after arming + sustained down + sustained full extension >= 750ms', () => {
    let st = armPushups(0);
    expect(st.phase).toBe('up');

    // Lower chest (shoulderY 0.42 -> 0.58) with bent elbow (<88 deg) for 5 frames
    const downFrame = makeHorizontalPushupFrame(0.58, { x: 0.13, y: 0.13 });
    for (let i = 0; i < 5; i++) {
      st = stepPoseTracker(st, 'pushups', downFrame, 1200 + i * 90);
    }
    expect(st.phase).toBe('down');
    expect(st.reps).toBe(0);

    // Push all the way back up for 6 frames (total rep >= 750ms)
    const upFrame = makeHorizontalPushupFrame(0.42, { x: -0.005, y: 0.15 });
    let sawRepCounted = false;
    for (let i = 0; i < 6; i++) {
      st = stepPoseTracker(st, 'pushups', upFrame, 1850 + i * 90);
      if (st.feedbackCode === 'rep_counted') sawRepCounted = true;
    }
    expect(st.phase).toBe('up');
    expect(st.reps).toBe(1);
    expect(sawRepCounted).toBe(true);
  });

  it('counts squats only when upright full body squats deep and stands back up', () => {
    let st = createInitialPoseState();
    const stand = blankLandmarks(0.95);
    stand[12] = { x: 0.5, y: 0.20, visibility: 0.95 };
    stand[14] = { x: 0.5, y: 0.34, visibility: 0.95 };
    stand[16] = { x: 0.5, y: 0.46, visibility: 0.95 };
    stand[24] = { x: 0.5, y: 0.50, visibility: 0.95 };
    stand[26] = { x: 0.5, y: 0.70, visibility: 0.95 };
    stand[28] = { x: 0.5, y: 0.90, visibility: 0.95 };

    for (let t = 0; t <= 800; t += 200) {
      st = stepPoseTracker(st, 'squats', stand, t);
    }
    expect(st.phase).toBe('up');

    const squatDown = blankLandmarks(0.95);
    squatDown[12] = { x: 0.5, y: 0.36, visibility: 0.95 };
    squatDown[14] = { x: 0.5, y: 0.48, visibility: 0.95 };
    squatDown[16] = { x: 0.5, y: 0.56, visibility: 0.95 };
    squatDown[24] = { x: 0.55, y: 0.68, visibility: 0.95 };
    squatDown[26] = { x: 0.38, y: 0.70, visibility: 0.95 }; // knee bent ~85 deg
    squatDown[28] = { x: 0.5, y: 0.90, visibility: 0.95 };

    for (let i = 0; i < 6; i++) {
      st = stepPoseTracker(st, 'squats', squatDown, 1000 + i * 90);
    }
    expect(st.phase).toBe('down');

    for (let i = 0; i < 6; i++) {
      st = stepPoseTracker(st, 'squats', stand, 1650 + i * 90);
    }
    expect(st.reps).toBe(1);
  });

  it('accumulates plank seconds strictly while horizontal and stationary', () => {
    let st = createInitialPoseState();
    const plank = makeHorizontalPushupFrame(0.42, { x: -0.005, y: 0.15 });
    for (let t = 0; t <= 1000; t += 200) {
      st = stepPoseTracker(st, 'plank_seconds', plank, t);
    }
    expect(st.phase).toBe('up');
    expect(st.viewMode).toBe('side');
    st = stepPoseTracker(st, 'plank_seconds', plank, 4100);
    expect(st.reps).toBe(3);
  });

  it('counts clean front-facing pushups when ankles and knees are occluded behind torso', () => {
    const makeFrontFrame = (
      shoulderY: number,
      noseY: number,
      elbowY: number,
      wristSpread = 0.28,
      wristShiftX = 0
    ): Landmark2D[] => {
      const lm = blankLandmarks(0.05); // ankles & knees occluded!
      lm[0] = { x: 0.5, y: noseY, visibility: 0.96 };
      // Both shoulders visible, level, wide enough
      lm[11] = { x: 0.36, y: shoulderY, visibility: 0.95 };
      lm[12] = { x: 0.64, y: shoulderY, visibility: 0.95 };
      // Elbows flare outward at bottom of pushup
      lm[13] = { x: 0.31, y: elbowY, visibility: 0.92 };
      lm[14] = { x: 0.69, y: elbowY, visibility: 0.92 };
      // Both wrists planted on floor below shoulders
      lm[15] = { x: 0.5 - wristSpread / 2 + wristShiftX, y: 0.78, visibility: 0.94 };
      lm[16] = { x: 0.5 + wristSpread / 2 + wristShiftX, y: 0.78, visibility: 0.94 };
      // Hips close to shoulder height (foreshortened front-facing plank)
      lm[23] = { x: 0.41, y: shoulderY + 0.08, visibility: 0.85 };
      lm[24] = { x: 0.59, y: shoulderY + 0.08, visibility: 0.85 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeFrontFrame(0.46, 0.38, 0.62);
    for (let t = 0; t <= 600; t += 150) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');
    expect(st.viewMode).toBe('front');

    // Lower chest & head toward floor while wrists stay planted
    const down = makeFrontFrame(0.66, 0.58, 0.63);
    for (let i = 0; i < 4; i++) {
      st = stepPoseTracker(st, 'pushups', down, 800 + i * 80);
    }
    expect(st.phase).toBe('down');
    expect(st.reps).toBe(0);

    // Push back up to lock out (>= 550ms total rep)
    for (let i = 0; i < 4; i++) {
      st = stepPoseTracker(st, 'pushups', up, 1450 + i * 80);
    }
    expect(st.phase).toBe('up');
    expect(st.reps).toBe(1);
    expect(st.viewMode).toBe('front');
  });

  it('rejects front-facing sitting upright in a chair when hips are far below shoulders', () => {
    const lm = blankLandmarks(0.05);
    lm[0] = { x: 0.5, y: 0.16, visibility: 0.95 };
    lm[11] = { x: 0.36, y: 0.28, visibility: 0.95 };
    lm[12] = { x: 0.64, y: 0.28, visibility: 0.95 };
    lm[13] = { x: 0.32, y: 0.44, visibility: 0.95 };
    lm[14] = { x: 0.68, y: 0.44, visibility: 0.95 };
    lm[15] = { x: 0.33, y: 0.56, visibility: 0.95 };
    lm[16] = { x: 0.67, y: 0.56, visibility: 0.95 };
    // Hips straight down -> vertical seated torso
    lm[23] = { x: 0.40, y: 0.62, visibility: 0.95 };
    lm[24] = { x: 0.60, y: 0.62, visibility: 0.95 };

    let st = createInitialPoseState();
    for (let t = 0; t <= 1200; t += 150) {
      st = stepPoseTracker(st, 'pushups', lm, t);
    }
    expect(st.reps).toBe(0);
    expect(st.phase).toBe('disarmed');
    expect(st.feedbackCode).toBe('get_horizontal');
  });

  it('disarms front-facing pushups immediately if wrists drift across frame (phone shake)', () => {
    const makeFront = (shiftX: number, shoulderY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.5, y: shoulderY - 0.08, visibility: 0.95 };
      lm[11] = { x: 0.36, y: shoulderY, visibility: 0.95 };
      lm[12] = { x: 0.64, y: shoulderY, visibility: 0.95 };
      lm[13] = { x: 0.32, y: 0.62, visibility: 0.95 };
      lm[14] = { x: 0.68, y: 0.62, visibility: 0.95 };
      lm[15] = { x: 0.34 + shiftX, y: 0.78, visibility: 0.95 };
      lm[16] = { x: 0.66 + shiftX, y: 0.78, visibility: 0.95 };
      return lm;
    };

    let st = createInitialPoseState();
    for (let t = 0; t <= 600; t += 150) {
      st = stepPoseTracker(st, 'pushups', makeFront(0, 0.46), t);
    }
    expect(st.phase).toBe('up');

    // Shake phone so planted wrists jump sideways by 0.22 -> disarms on impact
    const shaken = makeFront(0.22, 0.64);
    st = stepPoseTracker(st, 'pushups', shaken, 800);
    expect(st.phase).toBe('disarmed');
    expect(st.feedbackCode).toBe('camera_moving');
    expect(st.reps).toBe(0);
  });

  it('accumulates front-facing plank seconds when ankles are occluded behind torso', () => {
    const lm = blankLandmarks(0.05);
    lm[0] = { x: 0.5, y: 0.38, visibility: 0.95 };
    lm[11] = { x: 0.36, y: 0.46, visibility: 0.95 };
    lm[12] = { x: 0.64, y: 0.46, visibility: 0.95 };
    lm[13] = { x: 0.33, y: 0.62, visibility: 0.95 };
    lm[14] = { x: 0.67, y: 0.62, visibility: 0.95 };
    lm[15] = { x: 0.34, y: 0.78, visibility: 0.95 };
    lm[16] = { x: 0.66, y: 0.78, visibility: 0.95 };

    let st = createInitialPoseState();
    for (let t = 0; t <= 750; t += 150) {
      st = stepPoseTracker(st, 'plank_seconds', lm, t);
    }
    expect(st.phase).toBe('up');
    expect(st.viewMode).toBe('front');
    st = stepPoseTracker(st, 'plank_seconds', lm, 3750);
    expect(st.reps).toBe(3);
  });

  it('counts valid side-view and front-view chair dips and rejects shallow/shaken motion', () => {
    const makeSideDip = (
      shoulderY: number,
      elbowPos: { x: number; y: number },
      hipY: number,
      wristX = 0.30
    ): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.35, y: shoulderY - 0.1, visibility: 0.95 };
      lm[12] = { x: 0.35, y: shoulderY, visibility: 0.95 };
      lm[14] = { x: elbowPos.x, y: elbowPos.y, visibility: 0.95 };
      lm[16] = { x: wristX, y: 0.56, visibility: 0.95 };
      lm[24] = { x: 0.42, y: hipY, visibility: 0.95 };
      lm[26] = { x: 0.62, y: hipY + 0.02, visibility: 0.95 };
      lm[28] = { x: 0.65, y: 0.88, visibility: 0.95 };
      return lm;
    };

    const upDip = makeSideDip(0.28, { x: 0.325, y: 0.42 }, 0.52);
    let st = createInitialPoseState();
    for (let t = 0; t <= 750; t += 150) {
      st = stepPoseTracker(st, 'chair_dips', upDip, t);
    }
    expect(st.phase).toBe('up');
    expect(st.viewMode).toBe('side');

    // Dip down: shoulder drops by 0.14, hip drops by 0.14, elbow bent sharply behind (~80 deg)
    const downDip = makeSideDip(0.42, { x: 0.19, y: 0.45 }, 0.66);
    st = stepPoseTracker(st, 'chair_dips', downDip, 1000);
    st = stepPoseTracker(st, 'chair_dips', downDip, 1150);
    st = stepPoseTracker(st, 'chair_dips', downDip, 1300);
    expect(st.phase).toBe('down');

    // Press back up
    st = stepPoseTracker(st, 'chair_dips', upDip, 1550);
    st = stepPoseTracker(st, 'chair_dips', upDip, 1700);
    st = stepPoseTracker(st, 'chair_dips', upDip, 1850);
    st = stepPoseTracker(st, 'chair_dips', upDip, 2000);
    expect(st.reps).toBe(1);

    // Wrist drift anti-cheat disarms immediately
    const drifted = makeSideDip(0.42, { x: 0.21, y: 0.46 }, 0.66, 0.50);
    st = stepPoseTracker(st, 'chair_dips', drifted, 2200);
    expect(st.phase).toBe('disarmed');
    expect(st.feedbackCode).toBe('camera_moving');

    // Front-facing chair dips
    const makeFrontDip = (shoulderY: number, hipY: number, elbowY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.5, y: shoulderY - 0.1, visibility: 0.95 };
      lm[11] = { x: 0.38, y: shoulderY, visibility: 0.95 };
      lm[12] = { x: 0.62, y: shoulderY, visibility: 0.95 };
      lm[13] = { x: 0.35, y: elbowY, visibility: 0.95 };
      lm[14] = { x: 0.65, y: elbowY, visibility: 0.95 };
      lm[15] = { x: 0.37, y: 0.58, visibility: 0.95 };
      lm[16] = { x: 0.63, y: 0.58, visibility: 0.95 };
      lm[23] = { x: 0.42, y: hipY, visibility: 0.95 };
      lm[24] = { x: 0.58, y: hipY, visibility: 0.95 };
      return lm;
    };

    const frontUp = makeFrontDip(0.30, 0.54, 0.44);
    let fSt = createInitialPoseState();
    for (let t = 0; t <= 750; t += 150) {
      fSt = stepPoseTracker(fSt, 'chair_dips', frontUp, t);
    }
    expect(fSt.phase).toBe('up');
    expect(fSt.viewMode).toBe('front');

    const frontDown = makeFrontDip(0.44, 0.68, 0.40);
    fSt = stepPoseTracker(fSt, 'chair_dips', frontDown, 1000);
    fSt = stepPoseTracker(fSt, 'chair_dips', frontDown, 1150);
    fSt = stepPoseTracker(fSt, 'chair_dips', frontDown, 1300);
    expect(fSt.phase).toBe('down');

    fSt = stepPoseTracker(fSt, 'chair_dips', frontUp, 1550);
    fSt = stepPoseTracker(fSt, 'chair_dips', frontUp, 1700);
    fSt = stepPoseTracker(fSt, 'chair_dips', frontUp, 1850);
    fSt = stepPoseTracker(fSt, 'chair_dips', frontUp, 2000);
    expect(fSt.reps).toBe(1);
  });

  it('counts ultra-deep chest-to-floor pushups where shoulders drop below wrist level', () => {
    const makeDeepFront = (shoulderY: number, noseY: number, elbowY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.5, y: noseY, visibility: 0.95 };
      lm[11] = { x: 0.36, y: shoulderY, visibility: 0.95 };
      lm[12] = { x: 0.64, y: shoulderY, visibility: 0.95 };
      lm[13] = { x: 0.28, y: elbowY, visibility: 0.92 };
      lm[14] = { x: 0.72, y: elbowY, visibility: 0.92 };
      lm[15] = { x: 0.36, y: 0.72, visibility: 0.92 };
      lm[16] = { x: 0.64, y: 0.72, visibility: 0.92 };
      lm[23] = { x: 0.42, y: shoulderY + 0.06, visibility: 0.8 };
      lm[24] = { x: 0.58, y: shoulderY + 0.06, visibility: 0.8 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeDeepFront(0.45, 0.37, 0.59);
    for (let t = 0; t <= 500; t += 125) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    // Deep chest-to-floor: shoulders drop all the way PAST wrist Y (0.72 -> 0.76)!
    const chestFloor = makeDeepFront(0.76, 0.68, 0.60);
    for (let t = 650; t <= 1100; t += 110) {
      st = stepPoseTracker(st, 'pushups', chestFloor, t);
    }
    expect(st.phase).toBe('down');
    expect(st.feedbackCode).toBe('push_up');

    for (let t = 1250; t <= 1700; t += 110) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('counts close-range partial-body pushups when wrists and ankles are off-screen', () => {
    const makeCloseUp = (shoulderY: number, noseY: number, elbowY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05); // wrists (15,16), hips (23,24), ankles all off-screen
      lm[0] = { x: 0.5, y: noseY, visibility: 0.95 };
      lm[11] = { x: 0.34, y: shoulderY, visibility: 0.95 };
      lm[12] = { x: 0.66, y: shoulderY, visibility: 0.95 };
      lm[13] = { x: 0.28, y: elbowY, visibility: 0.88 };
      lm[14] = { x: 0.72, y: elbowY, visibility: 0.88 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeCloseUp(0.44, 0.34, 0.60);
    for (let t = 0; t <= 500; t += 125) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');
    expect(st.viewMode).toBe('front');

    const down = makeCloseUp(0.68, 0.58, 0.62);
    for (let t = 650; t <= 1050; t += 100) {
      st = stepPoseTracker(st, 'pushups', down, t);
    }
    expect(st.phase).toBe('down');

    for (let t = 1200; t <= 1650; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('preserves active down phase across brief 150ms frame occlusion mid-rep', () => {
    let st = armPushups(0);
    const downFrame = makeHorizontalPushupFrame(0.58, { x: 0.13, y: 0.13 });
    for (let i = 0; i < 4; i++) {
      st = stepPoseTracker(st, 'pushups', downFrame, 1150 + i * 90);
    }
    expect(st.phase).toBe('down');

    // Brief dropped detection frame (empty landmarks) -> grace window holds 'down'
    st = stepPoseTracker(st, 'pushups', [], 1500);
    expect(st.phase).toBe('down');

    const upFrame = makeHorizontalPushupFrame(0.42, { x: -0.005, y: 0.15 });
    for (let i = 0; i < 6; i++) {
      st = stepPoseTracker(st, 'pushups', upFrame, 1650 + i * 90);
    }
    expect(st.reps).toBe(1);
  });

  it('counts front-facing chair dips even when wrists and elbows are occluded behind hips', () => {
    const makeOccludedFrontDip = (shoulderY: number, hipY: number, noseY?: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05); // wrists/elbows occluded behind torso (vis 0.05!)
      lm[0] = { x: 0.5, y: noseY ?? shoulderY - 0.1, visibility: 0.95 };
      lm[11] = { x: 0.38, y: shoulderY, visibility: 0.95 };
      lm[12] = { x: 0.62, y: shoulderY, visibility: 0.95 };
      lm[23] = { x: 0.42, y: hipY, visibility: 0.92 };
      lm[24] = { x: 0.58, y: hipY, visibility: 0.92 };
      return lm;
    };

    const up = makeOccludedFrontDip(0.32, 0.58);
    let st = createInitialPoseState();
    for (let t = 0; t <= 500; t += 125) {
      st = stepPoseTracker(st, 'chair_dips', up, t);
    }
    expect(st.phase).toBe('up');
    expect(st.viewMode).toBe('front');

    // Just nodding head down without dropping hips should NOT trigger dip
    const headNodOnly = makeOccludedFrontDip(0.32, 0.58, 0.36);
    st = stepPoseTracker(st, 'chair_dips', headNodOnly, 700);
    st = stepPoseTracker(st, 'chair_dips', headNodOnly, 850);
    expect(st.phase).toBe('up');

    // True front dip down + press back up
    const down = makeOccludedFrontDip(0.48, 0.74);
    for (let t = 950; t <= 1350; t += 100) {
      st = stepPoseTracker(st, 'chair_dips', down, t);
    }
    expect(st.phase).toBe('down');

    for (let t = 1500; t <= 1950; t += 100) {
      st = stepPoseTracker(st, 'chair_dips', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('counts front-facing squats without ankles visible', () => {
    const makeFrontSquat = (shoulderY: number, hipY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05); // ankles off-screen
      lm[11] = { x: 0.40, y: shoulderY, visibility: 0.92 };
      lm[12] = { x: 0.60, y: shoulderY, visibility: 0.92 };
      lm[23] = { x: 0.42, y: hipY, visibility: 0.92 };
      lm[24] = { x: 0.58, y: hipY, visibility: 0.92 };
      lm[25] = { x: 0.41, y: 0.80, visibility: 0.90 };
      lm[26] = { x: 0.59, y: 0.80, visibility: 0.90 };
      return lm;
    };

    const up = makeFrontSquat(0.24, 0.52);
    let st = createInitialPoseState();
    for (let t = 0; t <= 500; t += 125) {
      st = stepPoseTracker(st, 'squats', up, t);
    }
    expect(st.phase).toBe('up');
    expect(st.viewMode).toBe('front');

    const down = makeFrontSquat(0.42, 0.68);
    for (let t = 650; t <= 1050; t += 100) {
      st = stepPoseTracker(st, 'squats', down, t);
    }
    expect(st.phase).toBe('down');

    for (let t = 1200; t <= 1700; t += 100) {
      st = stepPoseTracker(st, 'squats', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('counts close-up wall pushups when ONLY head and shoulders are visible (elbows/wrists/hips cropped)', () => {
    const makeWallCloseUp = (shoulderY: number, noseY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05); // elbows, wrists, hips, ankles completely off-screen
      lm[0] = { x: 0.5, y: noseY, visibility: 0.94 };
      lm[11] = { x: 0.33, y: shoulderY, visibility: 0.92 };
      lm[12] = { x: 0.67, y: shoulderY, visibility: 0.92 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeWallCloseUp(0.42, 0.36);
    for (let t = 0; t <= 450; t += 150) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');
    expect(st.viewMode).toBe('front');

    const down = makeWallCloseUp(0.60, 0.54);
    for (let t = 600; t <= 900; t += 100) {
      st = stepPoseTracker(st, 'pushups', down, t);
    }
    expect(st.phase).toBe('down');

    for (let t = 1050; t <= 1450; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('seamlessly counts front pushup even if elbows and wrists disappear at the bottom of the rep', () => {
    const up = blankLandmarks(0.05);
    up[0] = { x: 0.5, y: 0.36, visibility: 0.95 };
    up[11] = { x: 0.36, y: 0.44, visibility: 0.95 };
    up[12] = { x: 0.64, y: 0.44, visibility: 0.95 };
    up[13] = { x: 0.32, y: 0.60, visibility: 0.92 };
    up[14] = { x: 0.68, y: 0.60, visibility: 0.92 };
    up[15] = { x: 0.35, y: 0.76, visibility: 0.92 };
    up[16] = { x: 0.65, y: 0.76, visibility: 0.92 };

    const downCropped = blankLandmarks(0.05); // elbows & wrists cropped at bottom!
    downCropped[0] = { x: 0.5, y: 0.58, visibility: 0.94 };
    downCropped[11] = { x: 0.34, y: 0.66, visibility: 0.92 };
    downCropped[12] = { x: 0.66, y: 0.66, visibility: 0.92 };

    let st = createInitialPoseState();
    for (let t = 0; t <= 450; t += 150) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    for (let t = 600; t <= 900; t += 100) {
      st = stepPoseTracker(st, 'pushups', downCropped, t);
    }
    expect(st.phase).toBe('down');

    for (let t = 1050; t <= 1450; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('auto-adapts top baseline when user arms slightly low and extends higher on first rep', () => {
    const makeCloseUp = (shoulderY: number, noseY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.5, y: noseY, visibility: 0.95 };
      lm[11] = { x: 0.33, y: shoulderY, visibility: 0.92 };
      lm[12] = { x: 0.67, y: shoulderY, visibility: 0.92 };
      return lm;
    };

    let st = createInitialPoseState();
    const midArm = makeCloseUp(0.50, 0.44);
    for (let t = 0; t <= 450; t += 150) {
      st = stepPoseTracker(st, 'pushups', midArm, t);
    }
    expect(st.phase).toBe('up');

    // User pushes higher to full extension before descending
    const highTop = makeCloseUp(0.40, 0.34);
    for (let t = 600; t <= 1000; t += 100) {
      st = stepPoseTracker(st, 'pushups', highTop, t);
    }
    expect(st.baselineShoulderY).toBeLessThan(0.45);

    const lowBottom = makeCloseUp(0.56, 0.50);
    for (let t = 1150; t <= 1450; t += 100) {
      st = stepPoseTracker(st, 'pushups', lowBottom, t);
    }
    expect(st.phase).toBe('down');

    const finishTop = makeCloseUp(0.41, 0.35);
    for (let t = 1600; t <= 2000; t += 100) {
      st = stepPoseTracker(st, 'pushups', finishTop, t);
    }
    expect(st.reps).toBe(1);
  });

  it('counts half-body side-view pushups when hips, knees, ankles, and wrists are off-screen', () => {
    const makeHalfSide = (shoulderY: number, elbowY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05); // hips, wrists, knees, ankles completely cropped out
      lm[0] = { x: 0.22, y: shoulderY - 0.05, visibility: 0.90 };
      lm[12] = { x: 0.34, y: shoulderY, visibility: 0.92 };
      lm[14] = { x: 0.36, y: elbowY, visibility: 0.88 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeHalfSide(0.42, 0.58);
    for (let t = 0; t <= 450; t += 150) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    const down = makeHalfSide(0.60, 0.62);
    for (let t = 600; t <= 900; t += 100) {
      st = stepPoseTracker(st, 'pushups', down, t);
    }
    expect(st.phase).toBe('down');

    for (let t = 1050; t <= 1450; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('counts half-body front pushups even when head/nose is cropped out at the top edge', () => {
    const makeHeadlessFront = (shoulderY: number, elbowY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05); // nose, wrists, hips off-screen!
      lm[11] = { x: 0.36, y: shoulderY, visibility: 0.92 };
      lm[12] = { x: 0.64, y: shoulderY, visibility: 0.92 };
      lm[13] = { x: 0.30, y: elbowY, visibility: 0.88 };
      lm[14] = { x: 0.70, y: elbowY, visibility: 0.88 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeHeadlessFront(0.40, 0.58);
    for (let t = 0; t <= 450; t += 150) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    const down = makeHeadlessFront(0.60, 0.62);
    for (let t = 600; t <= 900; t += 100) {
      st = stepPoseTracker(st, 'pushups', down, t);
    }
    expect(st.phase).toBe('down');

    for (let t = 1050; t <= 1450; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('counts 45-degree angled half-body pushups with narrow shoulders and cropped lower body', () => {
    const makeAngledHalf = (shoulderY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05); // hips, legs, wrists out of frame
      lm[0] = { x: 0.42, y: shoulderY - 0.06, visibility: 0.90 };
      // Narrow foreshortened shoulder width (~0.08 < 0.12)
      lm[11] = { x: 0.40, y: shoulderY, visibility: 0.88 };
      lm[12] = { x: 0.48, y: shoulderY + 0.02, visibility: 0.92 };
      lm[14] = { x: 0.52, y: shoulderY + 0.16, visibility: 0.88 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeAngledHalf(0.42);
    for (let t = 0; t <= 450; t += 150) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    const down = makeAngledHalf(0.60);
    for (let t = 600; t <= 900; t += 100) {
      st = stepPoseTracker(st, 'pushups', down, t);
    }
    expect(st.phase).toBe('down');

    for (let t = 1050; t <= 1450; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('counts pushup when bottom of rep drops completely below bottom camera edge and user pushes back up', () => {
    const makeFrame = (y: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.5, y: y - 0.06, visibility: 0.94 };
      lm[11] = { x: 0.34, y, visibility: 0.92 };
      lm[12] = { x: 0.66, y, visibility: 0.92 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeFrame(0.45);
    for (let t = 0; t <= 400; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    // User begins descending and then drops completely past bottom camera edge (empty landmarks [])
    st = stepPoseTracker(st, 'pushups', makeFrame(0.55), 550);
    st = stepPoseTracker(st, 'pushups', makeFrame(0.66), 650);
    st = stepPoseTracker(st, 'pushups', [], 800);
    st = stepPoseTracker(st, 'pushups', [], 950);
    expect(st.phase).toBe('down'); // Latched instead of cancelling!

    // User pushes back up into frame
    for (let t = 1100; t <= 1400; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('counts pushup when top of rep rises above top camera edge (head/shoulders cropped out at top)', () => {
    const makeFrame = (y: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.5, y: y - 0.06, visibility: 0.94 };
      lm[11] = { x: 0.34, y, visibility: 0.92 };
      lm[12] = { x: 0.66, y, visibility: 0.92 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeFrame(0.32);
    for (let t = 0; t <= 400; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    const down = makeFrame(0.56);
    for (let t = 550; t <= 850; t += 100) {
      st = stepPoseTracker(st, 'pushups', down, t);
    }
    expect(st.phase).toBe('down');

    // User rises back up and upper body exits past the top edge of the camera (only elbows visible high)
    const highTopCrop = blankLandmarks(0.05);
    highTopCrop[13] = { x: 0.32, y: 0.22, visibility: 0.85 };
    highTopCrop[14] = { x: 0.68, y: 0.22, visibility: 0.85 };
    st = stepPoseTracker(st, 'pushups', highTopCrop, 1100);
    expect(st.reps).toBe(1);
    expect(st.phase).toBe('up');
  });

  it('does NOT cancel rep progress when leaving camera briefly for 1.2s mid-rep', () => {
    const makeFrame = (y: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.5, y: y - 0.06, visibility: 0.94 };
      lm[11] = { x: 0.34, y, visibility: 0.92 };
      lm[12] = { x: 0.66, y, visibility: 0.92 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeFrame(0.42);
    for (let t = 0; t <= 400; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    const down = makeFrame(0.62);
    for (let t = 550; t <= 850; t += 100) {
      st = stepPoseTracker(st, 'pushups', down, t);
    }
    expect(st.phase).toBe('down');

    // Leave camera completely for 1200ms (1.2s)
    for (let t = 1000; t <= 2000; t += 200) {
      st = stepPoseTracker(st, 'pushups', [], t);
    }
    expect(st.phase).toBe('down'); // Progress NOT cancelled!

    // Return at top -> rep counts immediately
    for (let t = 2200; t <= 2500; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.reps).toBe(1);
  });

  it('plank NEVER counts when squatting or crouching in side view', () => {
    let st = createInitialPoseState();
    const squat = blankLandmarks(0.95);
    squat[0] = { x: 0.45, y: 0.25, visibility: 0.95 };
    squat[12] = { x: 0.46, y: 0.36, visibility: 0.95 };
    squat[14] = { x: 0.46, y: 0.48, visibility: 0.95 };
    squat[16] = { x: 0.46, y: 0.56, visibility: 0.95 };
    squat[24] = { x: 0.56, y: 0.66, visibility: 0.95 }; // hips deep
    squat[26] = { x: 0.40, y: 0.68, visibility: 0.95 }; // bent knee (~80 deg)
    squat[28] = { x: 0.50, y: 0.90, visibility: 0.95 };

    for (let t = 0; t <= 3000; t += 150) {
      st = stepPoseTracker(st, 'plank_seconds', squat, t);
    }
    expect(st.reps).toBe(0);
    expect(st.phase).toBe('disarmed');
  });

  it('plank NEVER counts when crouching in front view', () => {
    let st = createInitialPoseState();
    const frontSquat = blankLandmarks(0.95);
    frontSquat[0] = { x: 0.5, y: 0.22, visibility: 0.95 };
    frontSquat[11] = { x: 0.36, y: 0.34, visibility: 0.95 };
    frontSquat[12] = { x: 0.64, y: 0.34, visibility: 0.95 };
    frontSquat[13] = { x: 0.33, y: 0.48, visibility: 0.95 };
    frontSquat[14] = { x: 0.67, y: 0.48, visibility: 0.95 };
    frontSquat[15] = { x: 0.36, y: 0.56, visibility: 0.95 };
    frontSquat[16] = { x: 0.64, y: 0.56, visibility: 0.95 };
    frontSquat[23] = { x: 0.40, y: 0.68, visibility: 0.95 }; // hips way below shoulders
    frontSquat[24] = { x: 0.60, y: 0.68, visibility: 0.95 };
    frontSquat[25] = { x: 0.38, y: 0.72, visibility: 0.95 };
    frontSquat[26] = { x: 0.62, y: 0.72, visibility: 0.95 };

    for (let t = 0; t <= 3000; t += 150) {
      st = stepPoseTracker(st, 'plank_seconds', frontSquat, t);
    }
    expect(st.reps).toBe(0);
    expect(st.phase).toBe('disarmed');
  });

  it('plank does NOT arm or count while actively climbing down onto the floor', () => {
    let st = createInitialPoseState();
    // Moving down across frames: each frame drops by 0.06
    for (let i = 0; i < 6; i++) {
      const descending = makeHorizontalPushupFrame(0.32 + i * 0.06, { x: -0.005, y: 0.15 });
      st = stepPoseTracker(st, 'plank_seconds', descending, i * 200);
    }
    expect(st.phase).toBe('arming');
    expect(st.reps).toBe(0);
  });

  it('counts pushup when user dips until only eyes/head-top peek at bottom edge then rises up', () => {
    const makeUpFrame = (y: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.5, y: y - 0.06, visibility: 0.94 };
      lm[2] = { x: 0.47, y: y - 0.09, visibility: 0.92 };
      lm[5] = { x: 0.53, y: y - 0.09, visibility: 0.92 };
      lm[11] = { x: 0.34, y, visibility: 0.92 };
      lm[12] = { x: 0.66, y, visibility: 0.92 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeUpFrame(0.42);
    for (let t = 0; t <= 400; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    // Bottom of pushup: shoulders, elbows, AND nose dropped below frame; only eyes/ears remain low!
    const eyesOnlyLow = blankLandmarks(0.05);
    eyesOnlyLow[2] = { x: 0.47, y: 0.84, visibility: 0.78 };
    eyesOnlyLow[5] = { x: 0.53, y: 0.84, visibility: 0.78 };
    eyesOnlyLow[7] = { x: 0.42, y: 0.85, visibility: 0.72 };
    eyesOnlyLow[8] = { x: 0.58, y: 0.85, visibility: 0.72 };

    st = stepPoseTracker(st, 'pushups', eyesOnlyLow, 650);
    st = stepPoseTracker(st, 'pushups', eyesOnlyLow, 750);
    expect(st.phase).toBe('down');

    // Rise back up cleanly -> counts in 1 frame since edge-latched!
    st = stepPoseTracker(st, 'pushups', up, 1050);
    expect(st.reps).toBe(1);
    expect(st.phase).toBe('up');
  });

  it('counts rapid 1-frame descent off bottom edge + 1-frame rise back into view', () => {
    const makeFrame = (y: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[0] = { x: 0.5, y: y - 0.06, visibility: 0.94 };
      lm[11] = { x: 0.34, y, visibility: 0.92 };
      lm[12] = { x: 0.66, y, visibility: 0.92 };
      return lm;
    };

    let st = createInitialPoseState();
    const up = makeFrame(0.44);
    for (let t = 0; t <= 400; t += 100) {
      st = stepPoseTracker(st, 'pushups', up, t);
    }
    expect(st.phase).toBe('up');

    // Sudden rapid drop by +0.04 on one frame, then completely exits bottom edge
    st = stepPoseTracker(st, 'pushups', makeFrame(0.50), 500);
    st = stepPoseTracker(st, 'pushups', [], 650);
    expect(st.phase).toBe('down');

    // Pushes quickly back up
    st = stepPoseTracker(st, 'pushups', up, 950);
    expect(st.reps).toBe(1);
  });

  it('counts high_knees reps accurately when driving knees up to hip level', () => {
    const makeFrame = (lKneeY: number, rKneeY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[11] = { x: 0.38, y: 0.25, visibility: 0.95 };
      lm[12] = { x: 0.62, y: 0.25, visibility: 0.95 };
      lm[23] = { x: 0.42, y: 0.52, visibility: 0.95 };
      lm[24] = { x: 0.58, y: 0.52, visibility: 0.95 };
      lm[25] = { x: 0.42, y: lKneeY, visibility: 0.95 };
      lm[26] = { x: 0.58, y: rKneeY, visibility: 0.95 };
      return lm;
    };

    let st = createInitialPoseState();
    const stand = makeFrame(0.75, 0.75);
    for (let t = 0; t <= 400; t += 100) {
      st = stepPoseTracker(st, 'high_knees', stand, t);
    }
    expect(st.phase).toBe('up');

    // Lift left knee up to hip height -> drop back down
    const leftUp = makeFrame(0.50, 0.75);
    st = stepPoseTracker(st, 'high_knees', leftUp, 550);
    st = stepPoseTracker(st, 'high_knees', leftUp, 650);
    expect(st.phase).toBe('down');
    st = stepPoseTracker(st, 'high_knees', stand, 850);
    expect(st.reps).toBe(1);

    // Lift right knee up -> drop back down
    const rightUp = makeFrame(0.75, 0.49);
    st = stepPoseTracker(st, 'high_knees', rightUp, 1050);
    st = stepPoseTracker(st, 'high_knees', rightUp, 1150);
    st = stepPoseTracker(st, 'high_knees', stand, 1350);
    expect(st.reps).toBe(2);
  });

  it('counts burpees only after full floor drop + upright hands-overhead finish', () => {
    const stand = blankLandmarks(0.05);
    stand[11] = { x: 0.40, y: 0.22, visibility: 0.95 };
    stand[12] = { x: 0.60, y: 0.22, visibility: 0.95 };
    stand[15] = { x: 0.36, y: 0.45, visibility: 0.95 };
    stand[16] = { x: 0.64, y: 0.45, visibility: 0.95 };
    stand[23] = { x: 0.43, y: 0.52, visibility: 0.95 };
    stand[24] = { x: 0.57, y: 0.52, visibility: 0.95 };

    let st = createInitialPoseState();
    for (let t = 0; t <= 400; t += 100) {
      st = stepPoseTracker(st, 'burpees', stand, t);
    }
    expect(st.phase).toBe('up');

    // Drop to floor (shoulders at hip baseline height)
    const floor = blankLandmarks(0.05);
    floor[11] = { x: 0.36, y: 0.68, visibility: 0.92 };
    floor[12] = { x: 0.64, y: 0.68, visibility: 0.92 };
    floor[23] = { x: 0.42, y: 0.72, visibility: 0.92 };
    floor[24] = { x: 0.58, y: 0.72, visibility: 0.92 };
    st = stepPoseTracker(st, 'burpees', floor, 600);
    st = stepPoseTracker(st, 'burpees', floor, 750);
    st = stepPoseTracker(st, 'burpees', floor, 900);
    expect(st.phase).toBe('down');

    // Explode upright with hands overhead
    const jumpUp = blankLandmarks(0.05);
    jumpUp[11] = { x: 0.40, y: 0.20, visibility: 0.95 };
    jumpUp[12] = { x: 0.60, y: 0.20, visibility: 0.95 };
    jumpUp[15] = { x: 0.38, y: 0.08, visibility: 0.95 };
    jumpUp[16] = { x: 0.62, y: 0.08, visibility: 0.95 };
    jumpUp[23] = { x: 0.43, y: 0.50, visibility: 0.95 };
    jumpUp[24] = { x: 0.57, y: 0.50, visibility: 0.95 };
    st = stepPoseTracker(st, 'burpees', jumpUp, 1250);
    st = stepPoseTracker(st, 'burpees', jumpUp, 1450);
    st = stepPoseTracker(st, 'burpees', jumpUp, 1650);
    expect(st.reps).toBe(1);
  });

  it('wall_sit_seconds counts steady 90-deg seated hold and rejects standing straight', () => {
    // Standing straight must NEVER count
    const standing = blankLandmarks(0.05);
    standing[12] = { x: 0.50, y: 0.20, visibility: 0.95 };
    standing[14] = { x: 0.50, y: 0.35, visibility: 0.95 };
    standing[24] = { x: 0.50, y: 0.50, visibility: 0.95 };
    standing[26] = { x: 0.50, y: 0.72, visibility: 0.95 };
    standing[28] = { x: 0.50, y: 0.94, visibility: 0.95 };

    let st = createInitialPoseState();
    for (let t = 0; t <= 2500; t += 200) {
      st = stepPoseTracker(st, 'wall_sit_seconds', standing, t);
    }
    expect(st.reps).toBe(0);
    expect(st.phase).toBe('disarmed');

    // Proper 90-degree wall sit in side view
    const wallSit = blankLandmarks(0.05);
    wallSit[12] = { x: 0.32, y: 0.30, visibility: 0.95 };
    wallSit[14] = { x: 0.36, y: 0.44, visibility: 0.95 };
    wallSit[24] = { x: 0.32, y: 0.62, visibility: 0.95 };
    wallSit[26] = { x: 0.54, y: 0.63, visibility: 0.95 }; // ~90 deg knee angle!
    wallSit[28] = { x: 0.54, y: 0.88, visibility: 0.95 };

    st = createInitialPoseState();
    for (let t = 0; t <= 3000; t += 200) {
      st = stepPoseTracker(st, 'wall_sit_seconds', wallSit, t);
    }
    expect(st.phase).toBe('up');
    expect(st.reps).toBeGreaterThanOrEqual(2);
  });

  it('lunges counts clean lower-body drop and rise', () => {
    const makeLunge = (hipY: number, kneeX: number, kneeY: number): Landmark2D[] => {
      const lm = blankLandmarks(0.05);
      lm[12] = { x: 0.50, y: hipY - 0.28, visibility: 0.95 };
      lm[14] = { x: 0.50, y: hipY - 0.14, visibility: 0.95 };
      lm[24] = { x: 0.50, y: hipY, visibility: 0.95 };
      lm[26] = { x: kneeX, y: kneeY, visibility: 0.95 };
      lm[28] = { x: 0.50, y: 0.92, visibility: 0.95 };
      return lm;
    };

    let st = createInitialPoseState();
    const stand = makeLunge(0.50, 0.50, 0.72);
    for (let t = 0; t <= 400; t += 100) {
      st = stepPoseTracker(st, 'lunges', stand, t);
    }
    expect(st.phase).toBe('up');

    const drop = makeLunge(0.64, 0.36, 0.68);
    st = stepPoseTracker(st, 'lunges', drop, 600);
    st = stepPoseTracker(st, 'lunges', drop, 750);
    st = stepPoseTracker(st, 'lunges', drop, 900);
    expect(st.phase).toBe('down');

    st = stepPoseTracker(st, 'lunges', stand, 1150);
    st = stepPoseTracker(st, 'lunges', stand, 1300);
    st = stepPoseTracker(st, 'lunges', stand, 1450);
    expect(st.reps).toBe(1);
  });
});
