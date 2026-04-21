export interface AnalysisResult {
  vocal: {
    flow_pattern: string;
    placement: string;
    syllable_density: { avg: number; peak: number };
    emphasis_hits: { bar: number; beat: number; strength: number }[];
    breath_points: { bar: number; beat: number }[];
    drum_bleed: boolean;
    dry_wet_ratio: number;
  };
  drum: {
    bpm: number;
    bpm_confidence: number;
    groove_type: string;
    swing_ratio: number;
    kit_scores: {
      kick: number;
      snare: number;
      hihat: number;
      open_hat: number;
      cymbal: number;
    };
    velocity_consistency: number;
    transient_sharpness: number;
    midi_suitability: "High" | "Medium" | "Low";
  };
  interplay: {
    pocket_score: number;
    kick_vocal_alignment: number;
    syncopation_events: { bar: number; beat: number }[];
    grid_tension: number;
  };
}
