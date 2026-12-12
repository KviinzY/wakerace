import React from 'react';
import { ApiClient } from '../../lib/api';
import { MissionConfig } from '../../lib/types';
import { AudioChallengeRunner } from './AudioChallengeRunner';
import { BarcodeQrRunner } from './BarcodeQrRunner';
import {
  MathSprintRunner,
  MemoryGridRunner,
  StroopReflexRunner,
  TypingRaceRunner,
} from './BrainRunners';
import { LightSensorRunner } from './LightSensorRunner';
import { PhotoProofRunner } from './PhotoProofRunner';
import { PoseExerciseRunner } from './PoseExerciseRunner';
import { SensorRunner } from './SensorRunner';

interface Props {
  api: ApiClient;
  raceId: string;
  stepIndex: number;
  mission: MissionConfig;
  isSimulation: boolean;
  onProgress: (pct: number) => void;
  onComplete: () => void;
}

export function MissionDispatcher({
  api,
  raceId,
  stepIndex,
  mission,
  isSimulation,
  onProgress,
  onComplete,
}: Props) {
  switch (mission.type) {
    case 'pose_exercise':
      return (
        <PoseExerciseRunner
          exercise={mission.exercise}
          target={mission.target}
          isSimulation={isSimulation}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
    case 'photo_proof':
      return (
        <PhotoProofRunner
          api={api}
          raceId={raceId}
          stepIndex={stepIndex}
          preset={mission.preset}
          customPrompt={mission.custom_prompt}
          verification={mission.verification}
          isSimulation={isSimulation}
          onComplete={onComplete}
        />
      );
    case 'audio_challenge':
      return (
        <AudioChallengeRunner
          mode={mission.mode}
          durationSecs={mission.duration_secs}
          targetCount={mission.target_count}
          phrase={mission.phrase}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
    case 'light_sensor':
      return (
        <LightSensorRunner
          minLux={mission.min_lux}
          durationSecs={mission.duration_secs}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
    case 'barcode_scan':
      return (
        <BarcodeQrRunner
          label={mission.label}
          expectedCode={mission.expected_code}
          onComplete={onComplete}
        />
      );
    case 'shake_phone':
      return (
        <SensorRunner
          kind="shake_phone"
          target={mission.target_shakes}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
    case 'step_walk':
      return (
        <SensorRunner
          kind="step_walk"
          target={mission.target_steps}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
    case 'gps_move':
      return (
        <SensorRunner
          kind="gps_move"
          target={mission.min_meters}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
    case 'math_sprint':
      return (
        <MathSprintRunner
          count={mission.count}
          difficulty={mission.difficulty}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
    case 'memory_grid':
      return (
        <MemoryGridRunner
          rounds={mission.rounds}
          gridSize={mission.grid_size}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
    case 'typing_race':
      return (
        <TypingRaceRunner
          phrasePack={mission.phrase_pack}
          customText={mission.custom_text}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
    case 'stroop_reflex':
      return (
        <StroopReflexRunner
          targetCorrect={mission.target_correct}
          onProgress={onProgress}
          onComplete={onComplete}
        />
      );
  }
}
