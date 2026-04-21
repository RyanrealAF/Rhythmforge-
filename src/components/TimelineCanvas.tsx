import { useEffect, useRef, useCallback } from "react";
import { AnalysisResult } from "../types";

interface TimelineCanvasProps {
  analysis: AnalysisResult;
}

export function TimelineCanvas({ analysis }: TimelineCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastDrawRef = useRef<number>(0);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false }); // Performance optimization
    if (!ctx) return;

    // Use requestAnimationFrame for smoother rendering
    cancelAnimationFrame(lastDrawRef.current);
    lastDrawRef.current = requestAnimationFrame(() => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      
      // Update dimensions if changed
      if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        ctx.scale(dpr, dpr);
      }

      const width = rect.width;
      const height = rect.height;

      // Background
      ctx.fillStyle = "#0A0A0A"; // Match theme bg
      ctx.fillRect(0, 0, width, height);

      // Draw Grid (4 bars)
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const x = Math.round((i / 4) * width);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      // Draw Tracks
      const tracks = ["Vocal", "Kick", "Snare", "Sync"];
      const rowHeight = height / tracks.length;

      tracks.forEach((track, idx) => {
        const y = idx * rowHeight;
        ctx.fillStyle = "rgba(255,255,255,0.02)";
        ctx.fillRect(0, y, width, rowHeight - 1);
        
        // Label
        ctx.fillStyle = "rgba(255,255,255,0.3)";
        ctx.font = "bold 9px 'IBM Plex Mono'";
        ctx.fillText(track.toUpperCase(), 8, y + 14);
      });

      // Plot Vocal Emphasis
      const barCount = 4;
      analysis.vocal.emphasis_hits.forEach(hit => {
        const x = ((hit.bar - 1 + (hit.beat - 1) / 4) / barCount) * width;
        const y = 0 * rowHeight + rowHeight / 2;
        const size = Math.min(hit.strength * 5, rowHeight / 2.2);

        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fillStyle = "#06B6D4"; 
        ctx.shadowBlur = 10;
        ctx.shadowColor = "rgba(6, 182, 212, 0.4)";
        ctx.fill();
        ctx.shadowBlur = 0;
      });

      // Plot Syncopation Events
      analysis.interplay.syncopation_events.forEach(event => {
        const x = ((event.bar - 1 + (event.beat - 1) / 4) / barCount) * width;
        const y = 3 * rowHeight + rowHeight / 2;

        ctx.fillStyle = "#A855F7"; 
        ctx.fillRect(x - 2, y - 8, 4, 16);
      });

      // Kick and Snare markers (simulated for visual)
      for (let bar = 1; bar <= 4; bar++) {
        [1, 3].forEach(beat => { 
          const x = ((bar - 1 + (beat - 1) / 4) / 4) * width;
          ctx.fillStyle = "#F59E0B"; 
          ctx.fillRect(x - 1, 1 * rowHeight + 8, 2, rowHeight - 16);
        });
        [2, 4].forEach(beat => { 
          const x = ((bar - 1 + (beat - 1) / 4) / 4) * width;
          ctx.fillStyle = "#FFFFFF"; 
          ctx.fillRect(x - 1, 2 * rowHeight + 8, 2, rowHeight - 16);
        });
      }
    });
  }, [analysis]);

  useEffect(() => {
    const canvas = containerRef.current;
    if (!canvas) return;

    const observer = new ResizeObserver(() => {
      draw();
    });
    observer.observe(canvas);
    
    // Initial draw
    draw();

    return () => observer.disconnect();
  }, [draw]);

  return (
    <div ref={containerRef} className="w-full h-full">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}
