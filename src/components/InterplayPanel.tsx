import { AnalysisResult } from "../types";
import { PocketScoreRing } from "./PocketScoreRing";
import { TimelineCanvas } from "./TimelineCanvas";
import { Share2, Zap, Target, Layers } from "lucide-react";
import { motion } from "motion/react";

interface InterplayPanelProps {
  data: AnalysisResult["interplay"];
  analysis: AnalysisResult;
}

export function InterplayPanel({ data, analysis }: InterplayPanelProps) {
  return (
    <div className="flex flex-col bg-panel-bg h-full">
      <div className="flex items-baseline justify-between px-5 py-4 border-b border-line">
        <h2 className="text-sm font-bold uppercase tracking-widest text-accent mono">Interplay Analysis</h2>
        <span className="mono text-[10px] text-text-dim">POCKET_V2</span>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center py-8">
        <div className="mb-6">
          <PocketScoreRing score={data.pocket_score} />
        </div>

        <div className="w-full max-w-lg px-10 space-y-8">
          <div>
            <div className="section-title">Syncopation Events (Bar.Beat)</div>
            <div className="flex flex-wrap gap-2">
              {data.syncopation_events.map((ev, i) => (
                <span key={i} className="px-2 py-0.5 bg-line border border-white/10 text-[10px] mono text-text-main rounded-sm uppercase">
                  {ev.bar.toString().padStart(2, "0")}.{ev.beat.toString().padStart(2, "0")}
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="timeline-canvas h-32 border border-line bg-black/30 relative rounded overflow-hidden">
                <TimelineCanvas analysis={analysis} />
                <div className="mono absolute bottom-2 right-3 text-[9px] text-text-dim uppercase">16-BAR QUANTIZED GRID VIEW</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8">
            <div className="flex-1">
              <div className="section-title">Grid Tension</div>
              <div className="bar-chart">
                 <div 
                   className="h-full bg-accent transition-all duration-1000" 
                   style={{ width: `${data.grid_tension * 100}%` }}
                 />
              </div>
            </div>
            <div className="flex-1">
              <div className="section-title">Kick Alignment</div>
              <div className="bar-chart">
                 <div 
                   className="h-full bg-accent transition-all duration-1000" 
                   style={{ width: `${data.kick_vocal_alignment * 100}%` }}
                 />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
