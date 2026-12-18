use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PoseExerciseKind {
    Pushups,
    ChairDips,
    Squats,
    Situps,
    JumpingJacks,
    PlankSeconds,
    HighKnees,
    Lunges,
    Burpees,
    WallSitSeconds,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PhotoPreset {
    MadeBed,
    BathroomSink,
    GlassOfWater,
    BrushTeeth,
    OutsideSky,
    Custom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VerificationMode {
    AiOnly,
    PeerOnly,
    AiWithPeerFallback,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AudioChallengeMode {
    HairdryerNoise,
    RunningWater,
    ScreamPeak,
    ClapCount,
    VoicePhrase,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DifficultyLevel {
    Easy,
    Medium,
    Hard,
    Brutal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TypingPhrasePack {
    Motivational,
    SavageRoast,
    Custom,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum MissionConfig {
    PoseExercise {
        exercise: PoseExerciseKind,
        target: u32,
    },
    PhotoProof {
        preset: PhotoPreset,
        custom_prompt: Option<String>,
        verification: VerificationMode,
    },
    AudioChallenge {
        mode: AudioChallengeMode,
        duration_secs: u32,
        target_count: Option<u32>,
        phrase: Option<String>,
    },
    BarcodeScan {
        expected_code: Option<String>,
        label: String,
    },
    ShakePhone {
        target_shakes: u32,
        intensity: DifficultyLevel,
    },
    StepWalk {
        target_steps: u32,
    },
    GpsMove {
        min_meters: u32,
    },
    LightSensor {
        min_lux: u32,
        duration_secs: u32,
    },
    MathSprint {
        count: u32,
        difficulty: DifficultyLevel,
    },
    MemoryGrid {
        rounds: u32,
        grid_size: u8,
    },
    TypingRace {
        phrase_pack: TypingPhrasePack,
        custom_text: Option<String>,
    },
    StroopReflex {
        target_correct: u32,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MissionStep {
    pub id: Uuid,
    pub config: MissionConfig,
}

impl MissionStep {
    pub fn new(config: MissionConfig) -> Self {
        Self {
            id: Uuid::new_v4(),
            config,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MissionProgress {
    pub step_index: usize,
    pub completed_steps: usize,
    pub total_steps: usize,
    pub detail: Option<String>,
}
