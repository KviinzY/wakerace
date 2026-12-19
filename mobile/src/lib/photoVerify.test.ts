import { describe, expect, it } from 'vitest';
import { DetectedObject, findBestPresetMatch, PRESET_TARGET_LABELS } from './photoVerify';

describe('photoVerify on-device preset matching', () => {
  it('matches made_bed when a bed fills at least 8% of the frame with confidence >= 0.28', () => {
    const detections: DetectedObject[] = [
      { label: 'Bed', score: 0.72, bbox: { originX: 40, originY: 100, width: 320, height: 220 } },
    ];
    const res = findBestPresetMatch('made_bed', detections, 640, 480);
    expect(res.matched).not.toBeNull();
    expect(res.matched?.label).toBe('bed');
    expect(res.matched?.score).toBeCloseTo(0.72);
    expect(res.topOtherLabel).toBeNull();
  });

  it('rejects tiny bed bounding boxes (< 8% frame area) and low confidence (< 0.28)', () => {
    const tinyBed: DetectedObject[] = [
      { label: 'bed', score: 0.85, bbox: { originX: 10, originY: 10, width: 60, height: 60 } },
    ];
    expect(findBestPresetMatch('made_bed', tinyBed, 640, 480).matched).toBeNull();

    const lowConfBed: DetectedObject[] = [
      { label: 'bed', score: 0.22, bbox: { originX: 40, originY: 100, width: 320, height: 220 } },
    ];
    expect(findBestPresetMatch('made_bed', lowConfBed, 640, 480).matched).toBeNull();
  });

  it('reports topOtherLabel when non-bed objects are detected on made_bed', () => {
    const detections: DetectedObject[] = [
      { label: 'chair', score: 0.61, bbox: { originX: 20, originY: 20, width: 100, height: 120 } },
      { label: 'person', score: 0.44, bbox: { originX: 200, originY: 40, width: 140, height: 280 } },
    ];
    const res = findBestPresetMatch('made_bed', detections, 640, 480);
    expect(res.matched).toBeNull();
    expect(res.topOtherLabel).toBe('chair');
  });

  it('matches cup/bottle for glass_of_water, toothbrush for brush_teeth, and sink for bathroom_sink', () => {
    expect(
      findBestPresetMatch(
        'glass_of_water',
        [{ label: 'cup', score: 0.54, bbox: { originX: 100, originY: 100, width: 80, height: 110 } }],
        640,
        480
      ).matched?.label
    ).toBe('cup');

    expect(
      findBestPresetMatch(
        'brush_teeth',
        [{ label: 'toothbrush', score: 0.49, bbox: { originX: 100, originY: 100, width: 30, height: 100 } }],
        640,
        480
      ).matched?.label
    ).toBe('toothbrush');

    expect(
      findBestPresetMatch(
        'bathroom_sink',
        [{ label: 'sink', score: 0.65, bbox: { originX: 120, originY: 140, width: 200, height: 150 } }],
        640,
        480
      ).matched?.label
    ).toBe('sink');

    expect(PRESET_TARGET_LABELS.outside_sky).toEqual([]);
    expect(PRESET_TARGET_LABELS.custom).toEqual([]);
  });
});
