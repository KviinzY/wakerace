import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Camera, CheckCircle2, ScanSearch, Sparkles } from 'lucide-react-native';
import { COLORS, UI } from '../../theme';
import { useI18n } from '../../i18n';
import { playRepChime } from '../../lib/alarmAudio';
import { ApiClient } from '../../lib/api';
import { buildPhotoCameraHtml } from '../../lib/nativeAiCameraHtml';
import {
  DetectedObject,
  findBestPresetMatch,
  PRESET_TARGET_LABELS,
} from '../../lib/photoVerify';
import { PhotoPreset, VerificationMode } from '../../lib/types';

const NativeWebView = Platform.OS === 'web' ? null : require('react-native-webview').WebView;

interface Props {
  api: ApiClient;
  raceId: string;
  stepIndex: number;
  preset: PhotoPreset;
  customPrompt?: string | null;
  verification: VerificationMode;
  isSimulation: boolean;
  onComplete: () => void;
}

export function PhotoProofRunner({
  api,
  raceId,
  stepIndex,
  preset,
  customPrompt,
  isSimulation,
  onComplete,
}: Props) {
  const { t, lang } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [waitingProofId, setWaitingProofId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [aiStatus, setAiStatus] = useState<'loading' | 'scanning' | 'locked' | 'unavailable'>('loading');
  const [matchedInfo, setMatchedInfo] = useState<{ label: string; score: number } | null>(null);
  const [topOtherLabel, setTopOtherLabel] = useState<string | null>(null);
  const [steadyPct, setSteadyPct] = useState(0);

  const videoRef = useRef<any>(null);
  const canvasRef = useRef<any>(null);
  const webViewRef = useRef<any>(null);
  const autoTriggeredRef = useRef(false);
  const submittingRef = useRef(false);
  const recentMatchRef = useRef<{ label: string; confidence: number; seenAtMs: number } | null>(null);

  const supportsLiveObjectScan = (PRESET_TARGET_LABELS[preset] ?? []).length > 0;
  const photoHtml = useMemo(() => buildPhotoCameraHtml(preset), [preset]);

  useEffect(() => {
    autoTriggeredRef.current = false;
    recentMatchRef.current = null;
    setMatchedInfo(null);
    setTopOtherLabel(null);
    setSteadyPct(0);
    setWaitingProofId(null);
    setErrorMsg(null);
    setAiStatus(supportsLiveObjectScan ? 'loading' : 'unavailable');
  }, [preset, stepIndex, raceId, supportsLiveObjectScan]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    async function openCam() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
        });
        if (!cancelled && videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch {}
    }
    openCam();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const submitBase64Proof = useCallback(
    async (base64: string, clientAi?: { label: string; confidence: number }) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setErrorMsg(null);
      try {
        const res = await api.submitPhotoProof(raceId, stepIndex, base64, 'image/jpeg', clientAi);
        if (res.auto_resolved) {
          if (res.proof.status === 'approved') {
            onComplete();
          } else {
            autoTriggeredRef.current = false;
            setSteadyPct(0);
            setErrorMsg(res.proof.ai_reason || 'AI rejected photo — take a clearer live shot!');
          }
        } else {
          setWaitingProofId(res.proof.id);
        }
      } catch (e: any) {
        autoTriggeredRef.current = false;
        setSteadyPct(0);
        setErrorMsg(e?.message || 'Photo upload failed');
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [api, onComplete, raceId, stepIndex]
  );

  const captureAndSubmit = useCallback(
    async (explicitAi?: { label: string; confidence: number }) => {
      if (Platform.OS !== 'web') {
        webViewRef.current?.injectJavaScript('window.__captureNow && window.__captureNow(); true;');
        return;
      }

      let base64 = '';
      const v = videoRef.current as HTMLVideoElement | null;
      if (v && cameraReady && v.videoWidth > 0) {
        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = 360;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(v, 0, 0, 480, 360);
        base64 = canvas.toDataURL('image/jpeg', 0.7).split('base64,')[1] || '';
      }
      if (!base64) {
        setErrorMsg(lang === 'sr' ? 'Kamera još nije spremna.' : 'Camera frame not ready yet.');
        return;
      }

      const recent =
        recentMatchRef.current && Date.now() - recentMatchRef.current.seenAtMs <= 2000
          ? { label: recentMatchRef.current.label, confidence: recentMatchRef.current.confidence }
          : undefined;
      await submitBase64Proof(base64, explicitAi ?? recent);
    },
    [cameraReady, lang, submitBase64Proof]
  );

  const captureRef = useRef(captureAndSubmit);
  captureRef.current = captureAndSubmit;

  // Live MediaPipe ObjectDetector pipeline on Web
  useEffect(() => {
    if (Platform.OS !== 'web' || !cameraReady || !supportsLiveObjectScan || waitingProofId) {
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let detector: any = null;
    let steadyMs = 0;
    let lastScanAt = 0;
    let lastFrameAt = 0;

    async function initDetector() {
      try {
        setAiStatus('loading');
        const loadVision = new Function('u', 'return import(u)') as (url: string) => Promise<any>;
        const vision = await loadVision(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/+esm'
        );
        const fileset = await vision.FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
        );
        const modelAsset =
          'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';
        try {
          detector = await vision.ObjectDetector.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: modelAsset, delegate: 'GPU' },
            runningMode: 'VIDEO',
            scoreThreshold: 0.25,
            maxResults: 5,
          });
        } catch {
          detector = await vision.ObjectDetector.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: modelAsset, delegate: 'CPU' },
            runningMode: 'VIDEO',
            scoreThreshold: 0.25,
            maxResults: 5,
          });
        }
        if (cancelled) {
          detector?.close?.();
          return;
        }
        setAiStatus('scanning');

        const loop = () => {
          if (cancelled || !videoRef.current || !detector) return;
          const v = videoRef.current as HTMLVideoElement;
          const now = performance.now();

          if (v.readyState >= 2 && v.videoWidth > 0 && now - lastScanAt >= 140) {
            const dt = lastFrameAt > 0 ? Math.min(350, now - lastFrameAt) : 140;
            lastFrameAt = now;
            lastScanAt = now;

            try {
              const res = detector.detectForVideo(v, now);
              const detections: DetectedObject[] = (res?.detections ?? []).map((d: any) => ({
                label: d.categories?.[0]?.categoryName ?? '',
                score: d.categories?.[0]?.score ?? 0,
                bbox: {
                  originX: d.boundingBox?.originX ?? 0,
                  originY: d.boundingBox?.originY ?? 0,
                  width: d.boundingBox?.width ?? 0,
                  height: d.boundingBox?.height ?? 0,
                },
              }));

              const { matched, topOtherLabel: other } = findBestPresetMatch(
                preset,
                detections,
                v.videoWidth,
                v.videoHeight
              );

              if (matched) {
                steadyMs = Math.min(1200, steadyMs + dt);
                recentMatchRef.current = {
                  label: matched.label,
                  confidence: matched.score,
                  seenAtMs: Date.now(),
                };
                setMatchedInfo({ label: matched.label, score: matched.score });
                setTopOtherLabel(null);
                setAiStatus('locked');
              } else {
                steadyMs = Math.max(0, steadyMs - dt * 0.6);
                setMatchedInfo(null);
                setTopOtherLabel(other);
                setAiStatus('scanning');
              }
              setSteadyPct(Math.min(100, Math.round((steadyMs / 1200) * 100)));

              const canvas = canvasRef.current as HTMLCanvasElement | null;
              if (canvas) {
                canvas.width = v.videoWidth;
                canvas.height = v.videoHeight;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.clearRect(0, 0, canvas.width, canvas.height);
                  for (const det of detections) {
                    const isMatch =
                      matched &&
                      det.label.toLowerCase() === matched.label &&
                      Math.abs(det.score - matched.score) < 0.001;
                    if (!isMatch && det.score < 0.35) continue;

                    const { originX, originY, width, height } = det.bbox;
                    ctx.strokeStyle = isMatch ? '#2EE5B5' : 'rgba(255,255,255,0.28)';
                    ctx.lineWidth = isMatch ? 3 : 1.5;
                    ctx.strokeRect(originX, originY, width, height);

                    const tag = `${det.label.toUpperCase()} ${Math.round(det.score * 100)}%${isMatch ? ' ✓' : ''}`;
                    ctx.font = 'bold 12px sans-serif';
                    const textW = ctx.measureText(tag).width + 14;
                    const pillY = Math.max(4, originY - 24);
                    ctx.fillStyle = isMatch ? '#2EE5B5' : 'rgba(13,18,30,0.78)';
                    ctx.fillRect(originX, pillY, textW, 22);
                    ctx.fillStyle = isMatch ? '#04120B' : '#CBD5E1';
                    ctx.fillText(tag, originX + 7, pillY + 15);
                  }
                }
              }

              if (steadyMs >= 1200 && matched && !autoTriggeredRef.current && !submittingRef.current) {
                autoTriggeredRef.current = true;
                playRepChime();
                void captureRef.current({ label: matched.label, confidence: matched.score });
              }
            } catch {}
          }

          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch {
        if (!cancelled) setAiStatus('unavailable');
      }
    }

    initDetector();
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      detector?.close?.();
    };
  }, [cameraReady, preset, supportsLiveObjectScan, waitingProofId]);

  const handleNativeMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready') {
        setCameraReady(true);
      } else if (msg.type === 'error') {
        setErrorMsg(msg.message || 'Camera error');
      } else if (msg.type === 'scan') {
        setCameraReady(true);
        setAiStatus(msg.status || 'scanning');
        setSteadyPct(msg.steadyPct ?? 0);
        if (msg.label && msg.score) {
          setMatchedInfo({ label: msg.label, score: msg.score });
          setTopOtherLabel(null);
        } else {
          setMatchedInfo(null);
          setTopOtherLabel(msg.otherLabel || null);
        }
      } else if (msg.type === 'captured' && msg.base64) {
        if (!autoTriggeredRef.current && msg.label && msg.confidence) {
          autoTriggeredRef.current = true;
          playRepChime();
        }
        const clientAi =
          msg.label && msg.confidence
            ? { label: msg.label, confidence: msg.confidence }
            : undefined;
        void submitBase64Proof(msg.base64, clientAi);
      }
    } catch {}
  };

  const promptLabel =
    preset === 'made_bed'
      ? t.missions.photo_made_bed
      : preset === 'brush_teeth'
        ? t.missions.photo_brush_teeth
        : preset === 'glass_of_water'
          ? t.missions.photo_glass_of_water
          : preset === 'bathroom_sink'
            ? t.missions.photo_bathroom_sink
            : preset === 'outside_sky'
              ? t.missions.photo_outside_sky
              : `${t.missions.photo_custom}${customPrompt ? `: ${customPrompt}` : ''}`;

  const simulatePeerApprove = async () => {
    if (!waitingProofId) return;
    setSubmitting(true);
    try {
      const voted = await api.votePhotoProof(raceId, waitingProofId, true);
      if (voted.status === 'approved') {
        onComplete();
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'Approval failed');
    } finally {
      setSubmitting(false);
    }
  };

  const scanColor = aiStatus === 'locked' ? COLORS.mint : COLORS.cyan;
  const scanText = (() => {
    if (aiStatus === 'loading') {
      return lang === 'sr' ? 'Učitavanje AI skenera...' : 'Loading on-device AI scanner...';
    }
    if (aiStatus === 'locked' && matchedInfo) {
      const pct = Math.round(matchedInfo.score * 100);
      return lang === 'sr'
        ? `Detektovano: ${matchedInfo.label} (${pct}%) — drži mirno...`
        : `Detected ${matchedInfo.label} (${pct}%) — hold steady...`;
    }
    if (aiStatus === 'scanning') {
      const base =
        lang === 'sr' ? `Usmeri kameru ka: ${promptLabel}` : `Point camera at: ${promptLabel}`;
      if (topOtherLabel) {
        return lang === 'sr'
          ? `${base} (vidim: ${topOtherLabel})`
          : `${base} (seeing: ${topOtherLabel})`;
      }
      return base;
    }
    return lang === 'sr'
      ? 'Klikni ispod da uslikaš dokaz uživo'
      : 'Tap below to capture live camera proof';
  })();

  return (
    <View style={UI.cardElevated}>
      <View style={styles.header}>
        <Camera size={18} color={COLORS.cyan} />
        <Text style={styles.title}>{promptLabel}</Text>
      </View>

      {!waitingProofId ? (
        <>
          <View style={styles.cameraBox}>
            {Platform.OS === 'web' ? (
              <View style={{ flex: 1, position: 'relative' }}>
                {React.createElement('video', {
                  ref: videoRef,
                  playsInline: true,
                  muted: true,
                  style: {
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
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
                  },
                })}
                {!cameraReady && (
                  <View style={styles.center}>
                    <Camera size={28} color={COLORS.textMuted} />
                    <Text style={styles.subText}>Live Camera Ready (anti-cheat: gallery disabled)</Text>
                  </View>
                )}
              </View>
            ) : (
              <View style={{ flex: 1, position: 'relative' }}>
                {NativeWebView && (
                  <NativeWebView
                    ref={webViewRef}
                    source={{ html: photoHtml, baseUrl: 'https://kviinzy.github.io/wakerace/' }}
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
              </View>
            )}
          </View>

          {cameraReady && supportsLiveObjectScan && (
            <View
              style={[
                styles.coachBox,
                {
                  borderColor: scanColor,
                  backgroundColor: aiStatus === 'locked' ? COLORS.mintSoft : COLORS.cyanSoft,
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ScanSearch size={15} color={scanColor} />
                <Text style={{ color: scanColor, fontSize: 12, fontWeight: '800', flex: 1 }}>
                  {scanText}
                </Text>
              </View>
              <View style={styles.scanTrack}>
                <View style={[styles.scanFill, { width: `${steadyPct}%` }]} />
              </View>
            </View>
          )}

          {errorMsg && <Text style={styles.err}>{errorMsg}</Text>}

          <TouchableOpacity
            style={[UI.primaryBtn, { marginTop: 12 }]}
            disabled={submitting}
            onPress={() => void captureAndSubmit()}
          >
            {submitting ? (
              <ActivityIndicator color="#04120B" />
            ) : (
              <>
                <Camera size={17} color="#04120B" />
                <Text style={UI.primaryBtnText}>{t.race.captureLive}</Text>
              </>
            )}
          </TouchableOpacity>
        </>
      ) : (
        <View style={styles.waitBox}>
          <Sparkles size={28} color={COLORS.amber} />
          <Text style={styles.waitText}>{t.race.waitingPeers}</Text>
          {isSimulation && (
            <TouchableOpacity style={UI.primaryBtn} onPress={simulatePeerApprove} disabled={submitting}>
              <CheckCircle2 size={16} color="#04120B" />
              <Text style={UI.primaryBtnText}>{t.race.botAutoApprove}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1 },
  cameraBox: {
    height: Platform.OS === 'web' ? 220 : 260,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#050507',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 8 },
  subText: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center' },
  coachBox: {
    marginTop: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 6,
  },
  scanTrack: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 99,
    overflow: 'hidden',
  },
  scanFill: { height: '100%', backgroundColor: COLORS.mint },
  err: { color: COLORS.crimson, fontSize: 13, marginTop: 8, textAlign: 'center' },
  waitBox: { padding: 20, alignItems: 'center', gap: 14 },
  waitText: { color: COLORS.textMuted, fontSize: 14, textAlign: 'center' },
});
