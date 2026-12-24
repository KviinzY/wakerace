import { PhotoPreset } from './types';

export interface DetectedObject {
  label: string;
  score: number;
  bbox: {
    originX: number;
    originY: number;
    width: number;
    height: number;
  };
}

export const PRESET_TARGET_LABELS: Record<PhotoPreset, string[]> = {
  made_bed: ['bed'],
  glass_of_water: ['cup', 'bottle', 'wine glass'],
  brush_teeth: ['toothbrush'],
  bathroom_sink: ['sink'],
  outside_sky: [],
  custom: [],
};

export interface PresetMatchResult {
  matched: DetectedObject | null;
  topOtherLabel: string | null;
}

export function findBestPresetMatch(
  preset: PhotoPreset,
  detections: DetectedObject[],
  frameWidth: number,
  frameHeight: number
): PresetMatchResult {
  const targets = PRESET_TARGET_LABELS[preset] ?? [];
  const frameArea = Math.max(1, frameWidth * frameHeight);
  const minAreaFraction = preset === 'made_bed' ? 0.08 : 0.005;

  let matched: DetectedObject | null = null;
  let topOther: { label: string; score: number } | null = null;

  for (const det of detections) {
    const normLabel = det.label.trim().toLowerCase();
    const boxArea = Math.max(0, det.bbox.width) * Math.max(0, det.bbox.height);
    const areaFraction = boxArea / frameArea;

    if (targets.includes(normLabel)) {
      if (det.score >= 0.28 && areaFraction >= minAreaFraction) {
        if (!matched || det.score > matched.score) {
          matched = { ...det, label: normLabel };
        }
      }
    } else if (det.score >= 0.35) {
      if (!topOther || det.score > topOther.score) {
        topOther = { label: normLabel, score: det.score };
      }
    }
  }

  return {
    matched,
    topOtherLabel: topOther ? topOther.label : null,
  };
}
