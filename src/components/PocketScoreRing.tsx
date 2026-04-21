import { motion } from "motion/react";

interface PocketScoreRingProps {
  score: number;
}

export function PocketScoreRing({ score }: PocketScoreRingProps) {
  const radius = 60;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className="relative flex items-center justify-center w-40 h-40">
      <svg className="w-full h-full transform -rotate-90">
        {/* Background track */}
        <circle
          cx="80"
          cy="80"
          r={radius}
          stroke="rgba(255,255,255,0.05)"
          strokeWidth="8"
          fill="transparent"
        />
        {/* Progress ring */}
        <motion.circle
          cx="80"
          cy="80"
          r={radius}
          stroke="var(--color-accent)"
          strokeWidth="8"
          fill="transparent"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 1.5, ease: "easeOut" }}
          strokeLinecap="round"
          className="drop-shadow-[0_0_8px_rgba(168,85,247,0.5)]"
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-6xl font-light mono tracking-tighter">{score}</span>
        <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-accent mono">Pocket Score</span>
      </div>
    </div>
  );
}
