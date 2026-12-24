import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Accelerometer } from 'expo-sensors';
import { Activity, Camera, CheckCircle2, ShieldAlert } from 'lucide-react-native';
import { COLORS, UI } from '../../theme';
import { useI18n } from '../../i18n';
import { playCoachCue } from '../../lib/alarmAudio';
import { buildPoseCameraHtml } from '../../lib/nativeAiCameraHtml';
import {
  createInitialPoseState,
  Landmark2D,
  PoseFeedbackCode,
  PosePhase,
  PoseViewMode,
  stepPoseTracker,
} from '../../lib/poseMath';
import { PoseExerciseKind } from '../../lib/types';
import { AnimatedNumberPop, AnimatedProgressBar } from '../Motion';

const NativeWebView = Platform.OS === 'web' ? null : require('react-native-webview').WebView;

interface Props {
  exercise: PoseExerciseKind;
  target: number;
  isSimulation?: boolean;
  onProgress: (pct: number) => void;
  onComplete: () => void;
}

const SKELETON_BONES: [number, number][] = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

function feedbackLabel(
  code: PoseFeedbackCode,
  lang: 'en' | 'sr',
  exercise: PoseExerciseKind
): string {
  const isPlank = exercise === 'plank_seconds';
  const isWallSit = exercise === 'wall_sit_seconds';
  const isPushups = exercise === 'pushups';
  const isChairDips = exercise === 'chair_dips';
  const isHighKnees = exercise === 'high_knees';
  const isBurpees = exercise === 'burpees';
  const isLunges = exercise === 'lunges';
  const enMap: Record<PoseFeedbackCode, string> = {
    camera_moving: 'Phone is moving — set it steady on the floor/wall!',
    body_not_visible: isChairDips
      ? 'Face or turn sideways to camera — keep shoulders & hips in frame'
      : isPlank
        ? 'Show full plank sideways OR elbows + shoulders from front'
        : isWallSit
          ? 'Show your back against the wall — hips & knees in frame'
          : isPushups
            ? 'Front, side, or close-up view works — keep head & shoulders visible'
            : 'Step back — full body or upper body + knees in view',
    get_horizontal: isPlank
      ? 'Get flat on the floor in a straight plank — no squatting or crouching!'
      : 'Get down on the floor in a push-up plank (hands planted below shoulders)',
    straighten_body: isChairDips
      ? 'Straighten arms with hands planted on chair edge'
      : isPlank
        ? 'Hold hips level & body completely still to keep plank active'
        : isWallSit
          ? 'Keep your hips still at 90° — no standing up or bouncing!'
          : 'Hold high plank — arms & body extended straight',
    stand_upright: isChairDips
      ? 'Plant hands on chair edge with hips in front of the seat'
      : 'Step back and stand upright inside the camera frame',
    lie_flat: 'Lie flat on your back with full body visible',
    hold_to_arm: isPlank
      ? 'Hold straight plank completely still to start timer...'
      : isWallSit
        ? 'Hold 90° wall sit completely still to start timer...'
        : 'Hold starting position steady to arm...',
    ready_go_down: isChairDips
      ? 'Locked on! Dip hips down until elbows reach 90°'
      : isPlank
        ? 'Plank locked! Keep your core tight & stay steady!'
        : isWallSit
          ? 'Wall sit locked! Hold 90° knees steady & burn!'
          : isHighKnees
            ? 'Locked on! Drive alternating knees up to hip height!'
            : isBurpees
              ? 'Locked on! Drop to the floor, then jump up with hands high!'
              : isLunges
                ? 'Locked on! Step & drop into a deep lunge'
                : 'Locked on! Lower your chest down smoothly',
    go_lower: isChairDips
      ? 'Go lower — dip hips closer to floor'
      : isWallSit
        ? 'Slide lower down the wall until knees bend near 90°'
        : isBurpees
          ? 'Drop all the way down to the floor!'
          : isLunges
            ? 'Drop back knee lower into a deeper lunge'
            : 'Go lower — drop your chest closer to the floor',
    push_up: isChairDips
      ? 'Good! Press through hands to lock arms at top'
      : isHighKnees
        ? 'Good knee lift! Drop foot back down to count rep'
        : isBurpees
          ? 'Now explode upright with hands overhead!'
          : isLunges
            ? 'Drive up tall to finish the lunge!'
            : 'Good! Push all the way up to lock out',
    rep_counted: 'Rep counted! Keep going!',
  };
  const srMap: Record<PoseFeedbackCode, string> = {
    camera_moving: 'Telefon se pomera — spusti ga mirno na pod ili policu!',
    body_not_visible: isChairDips
      ? 'Može i spreda i sa strane — neka se vide ramena i kukovi u kadru'
      : isPlank
        ? 'Stani u plank sa strane ili oslonjen na laktove/šake spreda'
        : isWallSit
          ? 'Nasloni leđa uza zid tako da se vide kukovi i kolena'
          : isPushups
            ? 'Može spreda, sa strane ili iz blizine — neka se vide glava i ramena'
            : 'Odmakni se malo da kamera vidi telo u kadru',
    get_horizontal: isPlank
      ? 'Spusti se ravno u plank na pod — čučanj i savijanje se ne priznaju!'
      : 'Spusti se na pod u položaj za sklek (šake oslonjene ispod ramena)',
    straighten_body: isChairDips
      ? 'Ispravi ruke dok si oslonjen na ivicu stolice'
      : isPlank
        ? 'Drži kukove ravno i budi potpuno miran dok traje plank!'
        : isWallSit
          ? 'Drži kolena mirno na 90° — bez ustajanja i pomeranja!'
          : 'Zadrži gornji položaj za sklek — ruke i telo ispravljeni',
    stand_upright: isChairDips
      ? 'Stavi šake na ivicu stolice i izvuci kukove ispred sedišta'
      : 'Odmakni se i stani uspravno u kadar kamere',
    lie_flat: 'Lezi ravno na leđa tako da se vidi celo telo',
    hold_to_arm: isPlank
      ? 'Zadrži ravan plank potpuno mirno da krene štoperica...'
      : isWallSit
        ? 'Zadrži izdržaj uza zid mirno da krene štoperica...'
        : 'Zadrži početni položaj mirno da se aktivira...',
    ready_go_down: isChairDips
      ? 'Zaključano! Spusti kukove dole dok laktovi ne budu na 90°'
      : isPlank
        ? 'Plank aktivan! Drži stomak zategnut i ostani miran!'
        : isWallSit
          ? 'Izdržaj aktivan! Drži kolena na 90° i izdrži!'
          : isHighKnees
            ? 'Zaključano! Diži kolena visoko do nivoa kukova!'
            : isBurpees
              ? 'Zaključano! Spusti se skroz do poda pa skoči sa rukama gore!'
              : isLunges
                ? 'Zaključano! Spusti se duboko u iskorak'
                : 'Zaključano! Spusti grudi skroz do dole',
    go_lower: isChairDips
      ? 'Spusti se niže — spusti kukove bliže podu'
      : isWallSit
        ? 'Spusti se niže uza zid dok kolena ne budu na ~90°'
        : isBurpees
          ? 'Spusti se skroz na pod u donji položaj!'
          : isLunges
            ? 'Spusti zadnje koleno niže u iskorak'
            : 'Spusti se niže — približi grudi podu',
    push_up: isChairDips
      ? 'Odlično! Izguri se rukama skroz gore'
      : isHighKnees
        ? 'Odlično! Spusti nogu dole da se prizna ponavljanje'
        : isBurpees
          ? 'Sad skoči uspravno sa rukama iznad glave!'
          : isLunges
            ? 'Izguri se uspravno da završiš iskorak!'
            : 'Odlično! Izguri se skroz gore do kraja',
    rep_counted: 'Ponavljanje priznato! Nastavi!',
  };
  return lang === 'sr' ? srMap[code] : enMap[code];
}

export function PoseExerciseRunner({
  exercise,
  target,
  onProgress,
  onComplete,
}: Props) {
  const { t, lang } = useI18n();
  const [count, setCount] = useState(0);
  const [phase, setPhase] = useState<PosePhase>('disarmed');
  const [viewMode, setViewMode] = useState<PoseViewMode>('none');
  const [feedbackCode, setFeedbackCode] = useState<PoseFeedbackCode>('body_not_visible');
  const [armPct, setArmPct] = useState(0);
  const [repFlash, setRepFlash] = useState(false);
  const [statusMsg, setStatusMsg] = useState(
    lang === 'sr' ? 'Pokretanje AI kamere...' : 'Initializing AI pose camera...'
  );
  const [cameraReady, setCameraReady] = useState(false);

  const trackerRef = useRef(createInitialPoseState());
  const completedRef = useRef(false);
  const prevCountRef = useRef(0);
  const videoRef = useRef<any>(null);
  const canvasRef = useRef<any>(null);
  const webViewRef = useRef<any>(null);
  const cameraMovingUntilRef = useRef(0);

  const poseHtml = useMemo(() => buildPoseCameraHtml(exercise), [exercise]);

  const isTimedHold = exercise === 'plank_seconds' || exercise === 'wall_sit_seconds';

  const reportCount = (nextCount: number) => {
    setCount(nextCount);
    setRepFlash(true);
    setTimeout(() => setRepFlash(false), 320);
    onProgress(Math.min(100, Math.round((nextCount / Math.max(1, target)) * 100)));
    if (nextCount >= target && !completedRef.current) {
      completedRef.current = true;
      playCoachCue('complete');
      onComplete();
    } else if (nextCount === Math.ceil(target / 2) && target >= 4) {
      playCoachCue('milestone');
    } else if (!isTimedHold) {
      playCoachCue('rep');
    }
  };

  useEffect(() => {
    trackerRef.current = createInitialPoseState();
    completedRef.current = false;
    prevCountRef.current = 0;
    setCount(0);
    setPhase('disarmed');
    setViewMode('none');
    setArmPct(0);
  }, [exercise, target]);

  // Real-time phone motion / anti-shake guard (both Web DeviceMotion & Native Accelerometer)
  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return;
      let prevMag: number | null = null;
      const onMotion = (ev: DeviceMotionEvent) => {
        const acc = ev.accelerationIncludingGravity;
        if (!acc || acc.x === null || acc.y === null || acc.z === null) return;
        const mag = Math.hypot(acc.x, acc.y, acc.z);
        if (prevMag !== null && Math.abs(mag - prevMag) > 1.8) {
          cameraMovingUntilRef.current = Date.now() + 1000;
        }
        prevMag = mag;
      };
      window.addEventListener('devicemotion', onMotion);
      return () => window.removeEventListener('devicemotion', onMotion);
    }

    let sub: { remove: () => void } | null = null;
    try {
      let avgMag: number | null = null;
      Accelerometer.setUpdateInterval(120);
      sub = Accelerometer.addListener(({ x, y, z }) => {
        const mag = Math.hypot(x, y, z);
        if (avgMag === null) {
          avgMag = mag;
          return;
        }
        avgMag = avgMag * 0.85 + mag * 0.15;
        if (Math.abs(mag - avgMag) > 0.48) {
          cameraMovingUntilRef.current = Date.now() + 900;
          webViewRef.current?.injectJavaScript(
            'window.__setCameraMoving && window.__setCameraMoving(true); true;'
          );
        }
      });
    } catch {}
    return () => sub?.remove();
  }, []);

  // Web live MediaPipe PoseLandmarker camera pipeline
  useEffect(() => {
    if (Platform.OS !== 'web') return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let landmarker: any = null;

    async function initWebPose() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setStatusMsg('Camera unavailable in this browser.');
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }

        const loadVision = new Function('u', 'return import(u)') as (url: string) => Promise<any>;
        const vision = await loadVision(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/+esm'
        );
        const fileset = await vision.FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
        );
        const poseModelAsset =
          'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
        try {
          landmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: poseModelAsset, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.25,
            minPosePresenceConfidence: 0.25,
            minTrackingConfidence: 0.25,
          });
        } catch {
          landmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: poseModelAsset, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.25,
            minPosePresenceConfidence: 0.25,
            minTrackingConfidence: 0.25,
          });
        }
        setStatusMsg('Anti-cheat AI camera active — front or side view ready');

        let lastTime = -1;
        const loop = () => {
          if (cancelled || !videoRef.current || !landmarker) return;
          const v = videoRef.current as HTMLVideoElement;
          if (v.readyState >= 2 && v.currentTime !== lastTime) {
            lastTime = v.currentTime;
            const now = performance.now();
            const res = landmarker.detectForVideo(v, now);
            const canvas = canvasRef.current as HTMLCanvasElement | null;
            const cameraMoving = Date.now() < cameraMovingUntilRef.current;

            const pts = (res.landmarks?.[0] as Landmark2D[] | undefined) ?? [];
            const prevReps = trackerRef.current.reps;
            const nextState = stepPoseTracker(
              trackerRef.current,
              exercise,
              pts,
              now,
              cameraMoving
            );
            trackerRef.current = nextState;

            setPhase(nextState.phase);
            setViewMode(nextState.viewMode);
            setFeedbackCode(nextState.feedbackCode);
            const armTargetMs =
              isTimedHold ? 700 : exercise === 'pushups' || exercise === 'high_knees' ? 250 : 300;
            setArmPct(
              nextState.phase === 'arming'
                ? Math.min(100, Math.round((nextState.armingMs / armTargetMs) * 100))
                : nextState.phase === 'up' || nextState.phase === 'down'
                  ? 100
                  : 0
            );

            if (nextState.reps > prevReps) {
              reportCount(nextState.reps);
            }

            if (canvas) {
              canvas.width = v.videoWidth || 640;
              canvas.height = v.videoHeight || 480;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                if (pts.length > 0) {
                  const strokeColor =
                    nextState.phase === 'up' || nextState.phase === 'down'
                      ? '#2EE5B5'
                      : nextState.phase === 'arming'
                        ? '#FFB547'
                        : '#FF3B6B';

                  ctx.strokeStyle = strokeColor;
                  ctx.lineWidth = 3;
                  for (const [aIdx, bIdx] of SKELETON_BONES) {
                    const a = pts[aIdx];
                    const b = pts[bIdx];
                    if (a && b && (a.visibility ?? 0) >= 0.25 && (b.visibility ?? 0) >= 0.25) {
                      ctx.beginPath();
                      ctx.moveTo(a.x * canvas.width, a.y * canvas.height);
                      ctx.lineTo(b.x * canvas.width, b.y * canvas.height);
                      ctx.stroke();
                    }
                  }

                  ctx.fillStyle = strokeColor;
                  for (const pt of pts) {
                    if ((pt.visibility ?? 0) >= 0.25) {
                      ctx.beginPath();
                      ctx.arc(pt.x * canvas.width, pt.y * canvas.height, 4.5, 0, Math.PI * 2);
                      ctx.fill();
                    }
                  }

                  const nosePt = pts[0];
                  if (nosePt && (nosePt.visibility ?? 0) >= 0.25) {
                    ctx.beginPath();
                    ctx.arc(nosePt.x * canvas.width, nosePt.y * canvas.height, 7, 0, Math.PI * 2);
                    ctx.stroke();
                  }
                }
              }
            }
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch {
        setStatusMsg('Camera / AI model failed to load — check camera permissions.');
      }
    }

    initWebPose();
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((tr) => tr.stop());
      landmarker?.close?.();
    };
  }, [exercise, target]);

  const handleNativeMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready' || msg.type === 'model_ready') {
        setCameraReady(true);
      } else if (msg.type === 'error') {
        setStatusMsg(msg.message || 'Camera AI error');
      } else if (msg.type === 'pose') {
        setCameraReady(true);
        setPhase(msg.phase || 'disarmed');
        setViewMode(msg.viewMode || 'none');
        if (msg.feedbackCode) setFeedbackCode(msg.feedbackCode);
        setArmPct(msg.armPct ?? 0);
        if (typeof msg.reps === 'number' && msg.reps > prevCountRef.current) {
          prevCountRef.current = msg.reps;
          reportCount(msg.reps);
        }
      }
    } catch {}
  };

  const titleMap: Record<PoseExerciseKind, string> = {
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
  const title = titleMap[exercise];

  const pct = Math.min(100, Math.round((count / Math.max(1, target)) * 100));
  const isArmed = phase === 'up' || phase === 'down';
  const isArming = phase === 'arming';
  const coachColor = isArmed ? COLORS.mint : isArming ? COLORS.amber : COLORS.crimson;
  const remaining = Math.max(0, target - count);
  const milestoneMsg =
    count >= target
      ? null
      : remaining > 0 && remaining <= (isTimedHold ? 5 : 3)
        ? lang === 'sr'
          ? `Još samo ${remaining}${isTimedHold ? 's' : ''}!`
          : `Final ${remaining}${isTimedHold ? 's' : ' reps'}!`
        : pct >= 50 && count > 0
          ? lang === 'sr'
            ? 'Pola gotovo — drži tempo!'
            : 'Halfway there — keep pushing!'
          : null;
  const steadyOk = feedbackCode !== 'camera_moving';
  const postureOk = isArmed || (isArming && feedbackCode === 'hold_to_arm');

  return (
    <View style={UI.cardElevated}>
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
          <Activity size={18} color={COLORS.mint} />
          <Text style={styles.title}>{title}</Text>
        </View>
        <Text style={styles.counter}>
          {count} / {target}
          {isTimedHold ? 's' : ''}
        </Text>
      </View>

      <AnimatedProgressBar
        pct={pct}
        color={COLORS.mint}
        trackColor={COLORS.surface}
        height={8}
        style={{ marginBottom: 12 }}
      />

      <View
        style={[
          styles.cameraBox,
          {
            borderColor: repFlash ? '#6EFFD8' : coachColor,
            borderWidth: repFlash || isArmed ? 2.5 : 1.5,
          },
        ]}
      >
        {Platform.OS === 'web' ? (
          <View style={styles.webCamWrap}>
            {React.createElement('video', {
              ref: videoRef,
              playsInline: true,
              muted: true,
              style: {
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: 14,
                transform: 'scaleX(-1)',
                display: cameraReady ? 'block' : 'none',
              },
            })}
            {React.createElement('canvas', {
              ref: canvasRef,
              style: {
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
                transform: 'scaleX(-1)',
              },
            })}
            {!cameraReady && (
              <View style={styles.placeholder}>
                <Camera size={28} color={COLORS.textMuted} />
                <Text style={styles.statusText}>{statusMsg}</Text>
              </View>
            )}
            {cameraReady && isArmed && viewMode !== 'none' && (
              <View style={styles.viewBadge}>
                <Text style={styles.viewBadgeText}>
                  {viewMode === 'front'
                    ? lang === 'sr'
                      ? 'SPREDA ZAKLJUČANO'
                      : 'FRONT VIEW LOCKED'
                    : lang === 'sr'
                      ? 'SA STRANE ZAKLJUČANO'
                      : 'SIDE VIEW LOCKED'}
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.webCamWrap}>
            {NativeWebView && (
              <NativeWebView
                ref={webViewRef}
                source={{ html: poseHtml, baseUrl: 'https://kviinzy.github.io/wakerace/' }}
                style={StyleSheet.absoluteFill}
                javaScriptEnabled
                domStorageEnabled
                allowsInlineMediaPlayback
                mediaPlaybackRequiresUserAction={false}
                mediaCapturePermissionGrantType="grant"
                originWhitelist={['*']}
                onMessage={handleNativeMessage}
              />
            )}
            {cameraReady && isArmed && viewMode !== 'none' && (
              <View style={styles.viewBadge}>
                <Text style={styles.viewBadgeText}>
                  {viewMode === 'front'
                    ? lang === 'sr'
                      ? 'SPREDA ZAKLJUČANO'
                      : 'FRONT VIEW LOCKED'
                    : lang === 'sr'
                      ? 'SA STRANE ZAKLJUČANO'
                      : 'SIDE VIEW LOCKED'}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Glanceable Top-Right Big Counter HUD */}
        <View style={[styles.hudCounterPill, repFlash && { borderColor: COLORS.mint, backgroundColor: '#169C6B' }]}>
          <AnimatedNumberPop value={`${count}/${target}${isTimedHold ? 's' : ''}`} style={styles.hudCounterText} />
        </View>

        {milestoneMsg && isArmed && (
          <View style={styles.milestoneBadge}>
            <Text style={styles.milestoneText}>{milestoneMsg}</Text>
          </View>
        )}
      </View>

      {/* Pre-Workout & Live Form Checklist Chips */}
      <View style={styles.checkRow}>
        {[
          [lang === 'sr' ? 'Mirna kamera' : 'Steady', steadyOk],
          [lang === 'sr' ? 'Pravilan stav' : 'Posture', postureOk],
          [
            viewMode === 'front'
              ? lang === 'sr'
                ? 'Spreda'
                : 'Front AI'
              : viewMode === 'side'
                ? lang === 'sr'
                  ? 'Sa strane'
                  : 'Side AI'
                : lang === 'sr'
                  ? 'Detekcija'
                  : 'Tracking',
            cameraReady && isArmed,
          ],
        ].map(([lbl, ok]) => (
          <View
            key={String(lbl)}
            style={[
              styles.checkChip,
              ok ? { borderColor: 'rgba(46,229,181,0.45)', backgroundColor: COLORS.mintSoft } : null,
            ]}
          >
            <CheckCircle2 size={11} color={ok ? COLORS.mint : COLORS.textDim} />
            <Text style={[styles.checkTxt, ok ? { color: COLORS.mint } : null]}>{lbl}</Text>
          </View>
        ))}
      </View>

      {/* Live Anti-Cheat Coaching Badge */}
      <View
        style={[
          styles.coachBox,
          {
            borderColor: coachColor,
            backgroundColor: isArmed
              ? COLORS.mintSoft
              : isArming
                ? COLORS.amberSoft
                : COLORS.crimsonSoft,
          },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ShieldAlert size={15} color={coachColor} />
          <Text style={{ color: coachColor, fontSize: 12, fontWeight: '800', flex: 1 }}>
            {feedbackLabel(feedbackCode, lang, exercise)}
          </Text>
        </View>
        {isArming && (
          <View style={styles.armTrack}>
            <View style={[styles.armFill, { width: `${armPct}%` }]} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1 },
  counter: { color: COLORS.mint, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
  progressTrack: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 99,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: { height: '100%', backgroundColor: COLORS.mint, borderRadius: 99 },
  cameraBox: {
    height: Platform.OS === 'web' ? 230 : 280,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#05070D',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  webCamWrap: { width: '100%', height: '100%', position: 'relative' },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 8,
  },
  statusText: { color: COLORS.textMuted, fontSize: 13, textAlign: 'center' },
  coachBox: {
    marginTop: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 6,
  },
  armTrack: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 99,
    overflow: 'hidden',
  },
  armFill: { height: '100%', backgroundColor: COLORS.amber },
  viewBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(13,18,30,0.84)',
    borderWidth: 1,
    borderColor: COLORS.mint,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  viewBadgeText: { color: COLORS.mint, fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  hudCounterPill: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(23, 25, 30, 0.84)',
    borderWidth: 1.5,
    borderColor: COLORS.mint,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  hudCounterText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  milestoneBadge: {
    position: 'absolute',
    bottom: 10,
    alignSelf: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  milestoneText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  checkRow: { flexDirection: 'row', gap: 6, marginTop: 10 },
  checkChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: COLORS.glass,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 6,
  },
  checkTxt: { color: COLORS.textDim, fontSize: 10, fontWeight: '800' },
});
