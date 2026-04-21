import { GoogleGenAI, Type } from "@google/genai";
import { AnalysisResult } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function mapAnalysisToIntelligence(rawData: any): Promise<AnalysisResult> {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      {
        parts: [
          { text: `Map this raw audio analysis data to the specified JSON schema. If data is missing, infer reasonable defaults based on the patterns. Generate a 'flow_pattern' description and 'midi_suitability' rating based on the metrics. 
          RAW DATA: ${JSON.stringify(rawData)}` }
        ]
      }
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        required: ["vocal", "drum", "interplay"],
        properties: {
          vocal: {
            type: Type.OBJECT,
            required: ["flow_pattern", "syllable_density", "placement", "emphasis_hits", "breath_points", "drum_bleed", "dry_wet_ratio"],
            properties: {
              flow_pattern: { type: Type.STRING },
              syllable_density: {
                type: Type.OBJECT,
                required: ["avg", "peak"],
                properties: { avg: { type: Type.NUMBER }, peak: { type: Type.NUMBER } }
              },
              placement: { type: Type.STRING },
              emphasis_hits: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { bar: { type: Type.NUMBER }, beat: { type: Type.NUMBER }, strength: { type: Type.NUMBER } }
                }
              },
              breath_points: {
                type: Type.ARRAY,
                items: { type: Type.OBJECT, properties: { bar: { type: Type.NUMBER }, beat: { type: Type.NUMBER } } }
              },
              drum_bleed: { type: Type.BOOLEAN },
              dry_wet_ratio: { type: Type.NUMBER }
            }
          },
          drum: {
            type: Type.OBJECT,
            required: ["bpm", "bpm_confidence", "kit_scores", "transient_sharpness", "groove_type", "swing_ratio", "velocity_consistency", "midi_suitability"],
            properties: {
              bpm: { type: Type.NUMBER },
              bpm_confidence: { type: Type.NUMBER },
              kit_scores: {
                type: Type.OBJECT,
                properties: { 
                  kick: { type: Type.NUMBER }, 
                  snare: { type: Type.NUMBER }, 
                  hihat: { type: Type.NUMBER },
                  open_hat: { type: Type.NUMBER },
                  cymbal: { type: Type.NUMBER }
                }
              },
              transient_sharpness: { type: Type.NUMBER },
              groove_type: { type: Type.STRING },
              swing_ratio: { type: Type.NUMBER },
              velocity_consistency: { type: Type.NUMBER },
              midi_suitability: { type: Type.STRING }
            }
          },
          interplay: {
            type: Type.OBJECT,
            required: ["pocket_score", "syncopation_events", "grid_tension", "kick_vocal_alignment"],
            properties: {
              pocket_score: { type: Type.NUMBER },
              syncopation_events: {
                type: Type.ARRAY,
                items: { type: Type.OBJECT, properties: { bar: { type: Type.NUMBER }, beat: { type: Type.NUMBER } } }
              },
              grid_tension: { type: Type.NUMBER },
              kick_vocal_alignment: { type: Type.NUMBER }
            }
          }
        }
      }
    }
  });

  const text = response.text?.trim() || "{}";
  try {
    // Robust JSON extraction to handle potential markdown wrappers
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const cleanedJson = jsonMatch ? jsonMatch[0] : text;
    return JSON.parse(cleanedJson);
  } catch (e) {
    console.error("Failed to parse Gemini intelligence response:", text);
    throw new Error("Intelligence engine returned an unreadable signal format.");
  }
}
