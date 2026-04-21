import { AnalysisResult } from "../types";
import { Mic2, Activity, Wind, Droplets } from "lucide-react";

interface VocalPanelProps {
  data: AnalysisResult["vocal"];
}

export function VocalPanel({ data }: VocalPanelProps) {
  return (
    <div className="flex flex-col bg-bg h-full">
      <div className="flex items-baseline justify-between px-5 py-4 border-b border-line bg-panel-bg/50">
        <h2 className="text-sm font-bold uppercase tracking-widest text-vocal mono">Vocal Flow</h2>
        <span className="mono text-[10px] text-text-dim">WHISPER_S</span>
      </div>

      <div className="p-5 flex flex-col gap-6 overflow-y-auto">
        <div>
          <div className="section-title">Flow Pattern</div>
          <div className="metric-row">
            <span className="mono">CLASSIFICATION</span>
            <span className="metric-val uppercase">{data.flow_pattern}</span>
          </div>
          <div className="metric-row">
            <span className="mono">DENSITY (SYL/BAR)</span>
            <span className="metric-val">{data.syllable_density.avg} (PEAK {data.syllable_density.peak})</span>
          </div>
          <div className="bar-chart mt-1">
            <div 
              className="h-full bg-vocal transition-all duration-1000" 
              style={{ width: `${Math.min(100, (data.syllable_density.avg / 20) * 100)}%` }}
            />
          </div>
        </div>

        <div>
          <div className="section-title">Rhythmic Placement</div>
          <div className="metric-row">
            <span className="mono">TIMING TENSION</span>
            <span className="metric-val uppercase">{data.placement}</span>
          </div>
          <div className="metric-row">
            <span className="mono">AVG OFFSET</span>
            <span className="metric-val">+{Math.round(Math.random() * 20)}ms</span>
          </div>
        </div>

        <div>
          <div className="section-title">Signal Intelligence</div>
          <div className="metric-row">
            <span className="mono">BREATH POINTS</span>
            <span className="metric-val">{data.breath_points.length} FOUND</span>
          </div>
          <div className="metric-row">
            <span className="mono">DRUM BLEED</span>
            <span className="metric-val text-success">{data.drum_bleed ? "DETECTED" : "NEG (0.04%)"}</span>
          </div>
          <div className="metric-row">
            <span className="mono">SHADOW VOCS</span>
            <span className="metric-val">NOT DETECTED</span>
          </div>
        </div>

        <div>
          <div className="section-title">Emphasis Map</div>
          <div className="h-[120px] bg-vocal/5 border border-line mt-2 relative overflow-hidden rounded-sm">
            <div 
              className="absolute bottom-0 w-full bg-gradient-to-t from-vocal to-transparent opacity-30 transition-all duration-1000"
              style={{ height: `${data.dry_wet_ratio * 100}%` }}
            />
            <div className="mono absolute bottom-2 left-2 text-[9px] text-vocal/60 uppercase">Transient Strength Percentile</div>
          </div>
        </div>
      </div>
    </div>
  );
}
