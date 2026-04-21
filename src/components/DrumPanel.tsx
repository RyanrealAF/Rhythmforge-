import { AnalysisResult } from "../types";
import { Drum, Zap, Gauge, Music } from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface DrumPanelProps {
  data: AnalysisResult["drum"];
  onHandoff?: () => void;
}

export function DrumPanel({ data, onHandoff }: DrumPanelProps) {
  const getTransientDescription = (score: number) => {
    if (score > 85) return "AGGRESSIVE";
    if (score > 70) return "SHARP";
    if (score > 50) return "SNAPPY";
    if (score > 30) return "SOFT";
    return "DULLED";
  };

  return (
    <div className="flex flex-col bg-bg h-full">
      <div className="flex items-baseline justify-between px-5 py-4 border-b border-line bg-panel-bg/50">
        <h2 className="text-sm font-bold uppercase tracking-widest text-drums mono">Drum DNA</h2>
        <span className="mono text-[10px] text-text-dim">BOOM_BAP</span>
      </div>

      <div className="p-5 flex flex-col gap-6 overflow-y-auto">
        <div>
          <div className="section-title">Groove Engine</div>
          <div className="metric-row">
            <span className="mono">BPM</span>
            <span className="metric-val">{data.bpm} (HIGH)</span>
          </div>
          <div className="metric-row">
            <span className="mono">SWING RATIO</span>
            <span className="metric-val">{data.swing_ratio} (MED)</span>
          </div>
          <div className="metric-row">
            <span className="mono">GROOVE TYPE</span>
            <span className="metric-val uppercase">{data.groove_type}</span>
          </div>
        </div>

        <div>
          <div className="section-title">Kit Piece Detection</div>
          <div className="metric-row">
            <span className="mono">TRANSIENT PROFILE</span>
            <span className="metric-val">{getTransientDescription(data.transient_sharpness)}</span>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 mt-2">
            <div className="metric-row !mb-0">
              <span className="mono text-[10px]">KICK</span>
              <span className="metric-val text-[10px]">{data.kit_scores.kick}%</span>
            </div>
            <div className="metric-row !mb-0">
              <span className="mono text-[10px]">SNARE</span>
              <span className="metric-val text-[10px]">{data.kit_scores.snare}%</span>
            </div>
            <div className="metric-row !mb-0">
              <span className="mono text-[10px]">HI-HAT</span>
              <span className="metric-val text-[10px]">{data.kit_scores.hihat}%</span>
            </div>
            <div className="metric-row !mb-0">
              <span className="mono text-[10px]">OPEN HAT</span>
              <span className="metric-val text-[10px]">{data.kit_scores.open_hat}%</span>
            </div>
            <div className="metric-row !mb-0 col-span-2">
              <span className="mono text-[10px]">CYMBAL/CRASH</span>
              <span className="metric-val text-[10px]">{data.kit_scores.cymbal}%</span>
            </div>
          </div>
        </div>

        <div>
          <div className="section-title">Velocity Consistency</div>
          <div className="bar-chart mt-1">
            <div 
              className="h-full bg-drums transition-all duration-1000 shadow-[0_0_8px_rgba(245,158,11,0.5)]" 
              style={{ width: `${data.velocity_consistency * 100}%` }}
            />
          </div>
        </div>

        <div className="mt-auto bg-drums/5 border border-drums/20 p-4 rounded flex flex-col gap-3">
          <div className="section-title !mb-0 after:bg-drums/20">DrumForge Readiness</div>
          <div className="metric-row !mb-0">
            <span className="mono">MIDI SCORE</span>
            <span className={cn(
              "metric-val uppercase font-bold",
              data.midi_suitability === "High" ? "text-success" : 
              data.midi_suitability === "Medium" ? "text-drums" : "text-red-500"
            )}>
              {data.midi_suitability}
            </span>
          </div>
          <div className="metric-row !mb-2">
            <span className="mono">BLEED RISK</span>
            <span className="metric-val">LOW</span>
          </div>
          <button 
            onClick={() => {
              console.log("Handoff sequence initiated for DrumForge engine...");
              onHandoff?.();
            }}
            className="w-full bg-drums text-bg border-none py-2 font-bold text-[10px] uppercase rounded cursor-pointer hover:bg-drums/90 active:scale-95 transition-all shadow-lg hover:shadow-drums/20 flex items-center justify-center gap-2"
          >
            <Zap size={12} className="fill-current" />
            Prime MIDI Export
          </button>
        </div>
      </div>
    </div>
  );
}
