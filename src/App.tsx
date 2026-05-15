import React, { useState, useEffect, useCallback } from "react";
import { VocalPanel } from "./components/VocalPanel";
import { DrumPanel } from "./components/DrumPanel";
import { InterplayPanel } from "./components/InterplayPanel";
import { AnalysisResult } from "./types";
import { Loader2, AlertCircle, Terminal, Share2, Disc, Music, Library, Zap, History, Mic2, Drum, Piano, Guitar } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function App() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [sessionStems, setSessionStems] = useState<{ vocal: Blob | null, drum: Blob | null, piano: Blob | null, guitar: Blob | null }>({ vocal: null, drum: null, piano: null, guitar: null });
  const [midiStatus, setMidiStatus] = useState<{ instrument: "drum" | "piano" | "guitar"; state: "idle" | "converting" | "done" | "error"; message?: string } | null>(null);
  const [uploadMode, setUploadMode] = useState<'stems' | 'full'>('stems');
  const [history, setHistory] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);

  const fetchHistory = useCallback(async (page: number = 1) => {
    try {
      const resp = await fetch(`/api/storage/history?page=${page}&limit=50`);
      const data = await resp.json();
      setHistory(data);
      setHistoryPage(page);
    } catch (e) {
      console.error("Failed to fetch history:", e);
    }
  }, []);

  useEffect(() => {
    if (showHistory) fetchHistory(historyPage);
  }, [showHistory, fetchHistory, historyPage]);

  const handleAnalysis = useCallback(async (
    vocalBlob: Blob,
    drumBlob: Blob,
    melodicStems: { piano?: Blob | null; guitar?: Blob | null } = {}
  ) => {
    setLoading(true);
    setError(null);
    setSessionStems({ vocal: vocalBlob, drum: drumBlob, piano: melodicStems.piano || null, guitar: melodicStems.guitar || null });
    try {
      console.log("Initiating analysis pipeline with stems...");
      const formData = new FormData();
      formData.append("vocal_file", vocalBlob, "vocal.wav");
      formData.append("drum_file", drumBlob, "drum.wav");

      const response = await fetch("/api/analyze/full", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "Analysis engine failed to process signal transients.");
      }

      const rawData = await response.json();
      console.log("Raw analysis data received, mapping to intelligence layer...");

      const intelRes = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawData })
      });

      if (!intelRes.ok) throw new Error("Intelligence engine mapping failed.");

      const finalResult = await intelRes.json();
      setResult(finalResult);

      // Deep Archive Protocol
      try {
        const archiveKey = `track_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
        const storageData = new FormData();
        storageData.append("id", archiveKey);
        storageData.append("result", JSON.stringify(finalResult));
        storageData.append("timestamp", Date.now().toString());
        storageData.append("vocal", vocalBlob, "vocal.wav");
        storageData.append("drum", drumBlob, "drum.wav");

        await fetch("/api/storage/save", { method: "POST", body: storageData });
        console.log("Session archived successfully in Cloudflare.");
      } catch (e) {
        console.error("Archive persistence failure:", e);
      }

    } catch (err: any) {
      console.error("Pipeline Failure:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const downloadMidiAsset = (midiData: any, instrument: "drum" | "piano" | "guitar") => {
    const midiUrl = midiData.midi_url || midiData.url || midiData.download_url;
    if (!midiUrl) return false;

    const link = document.createElement('a');
    link.href = midiUrl;
    link.download = `rhythmforge_${instrument}_${Date.now()}.mid`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  };

  const convertStemToMidi = useCallback(async (instrument: "drum" | "piano" | "guitar", stem: Blob | null) => {
    if (!stem) {
      setError(`${instrument.toUpperCase()} MIDI conversion requires an uploaded stem.`);
      return;
    }

    setMidiStatus({ instrument, state: "converting", message: `Routing ${instrument} stem to MIDI engine...` });
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", stem, `${instrument}_stem.wav`);
      formData.append("instrument", instrument);

      if (result?.drum) {
        formData.append("bpm", result.drum.bpm.toString());
        formData.append("groove_type", result.drum.groove_type);
        formData.append("swing_ratio", result.drum.swing_ratio.toString());
      }

      const response = await fetch(`/api/transcribe/${instrument}`, {
        method: "POST",
        body: formData,
      });

      const midiData = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(midiData.error || `${instrument} MIDI conversion failed.`);
      }

      console.log(`${instrument} MIDI conversion successful:`, midiData);
      const downloaded = downloadMidiAsset(midiData, instrument);
      setMidiStatus({
        instrument,
        state: "done",
        message: downloaded ? `${instrument.toUpperCase()} MIDI downloaded.` : `${instrument.toUpperCase()} MIDI rendered by engine.`,
      });
      return midiData;
    } catch (err: any) {
      setMidiStatus({ instrument, state: "error", message: err.message });
      setError(`${instrument.toUpperCase()} MIDI Conversion Failed: ${err.message}`);
    }
  }, [result]);

  const handleDrumForgeHandoff = useCallback(async () => {
    await convertStemToMidi("drum", sessionStems.drum);
    window.open("https://ryanrealaf-drumforge.hf.space", "_blank");
  }, [convertStemToMidi, sessionStems.drum]);

  // Listen for signal handoff from StemForge
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      // Origin whitelist
      const allowedOrigins = [
        "https://ryanrealaf-stemforge.hf.space",
        "https://huggingface.co",
        window.location.origin,
      ];

      if (!allowedOrigins.some(origin => event.origin.startsWith(origin))) return;

      if (event.data?.type === "STEM_FORGE_HANDOFF") {
        await handleAnalysis(event.data.vocalBlob, event.data.drumBlob, {
          piano: event.data.pianoBlob,
          guitar: event.data.guitarBlob,
        });
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [handleAnalysis]);

  const handleManualUpload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);

    try {
      let vocalBlob: Blob;
      let drumBlob: Blob;

      if (uploadMode === 'full') {
        const fullTrack = formData.get('file') as File;
        if (!fullTrack) throw new Error("Full track signal missing.");

        const sepFormData = new FormData();
        sepFormData.append('file', fullTrack);

        const sepRes = await fetch("/api/separate", {
          method: 'POST',
          body: sepFormData
        });

        if (!sepRes.ok) throw new Error("Separation engine offline.");
        const stems = await sepRes.json();

        // Use proxy to get blobs if needed, but assuming direct URLs work for fetch
        vocalBlob = await fetch(stems.vocals).then(r => r.blob());
        drumBlob = await fetch(stems.drums).then(r => r.blob());
      } else {
        const vocal = formData.get("vocal") as File;
        const drum = formData.get("drum") as File;
        if (!vocal || !drum) throw new Error("Both stems required for interplay analysis.");
        vocalBlob = vocal;
        drumBlob = drum;
      }

      const pianoFile = formData.get("piano") as File;
      const guitarFile = formData.get("guitar") as File;

      await handleAnalysis(vocalBlob, drumBlob, {
        piano: pianoFile?.size ? pianoFile : null,
        guitar: guitarFile?.size ? guitarFile : null,
      });
    } catch (err: any) {
      setError(err.message || "Manual signal processing failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col selection:bg-accent/30 selection:text-accent">
      {/* Header */}
      <header className="h-[54px] border-b border-line flex items-center justify-between px-6 bg-bg sticky top-0 z-50">
        <div className="flex items-center gap-4">
          <span className="mono text-sm font-bold uppercase text-white">RHYTHM<span className="text-accent">FORGE</span> <span className="text-[10px] text-text-dim ml-1">v1.0.4</span></span>
          <span className="bg-accent/10 border border-accent text-accent px-2 py-0.5 rounded text-[10px] font-bold uppercase mono tracking-widest">
            {result ? "Signal Online" : "Crystal Clear Engine"}
          </span>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3">
             <button
                onClick={() => setShowHistory(!showHistory)}
                className={cn(
                  "px-3 py-1.5 border border-line rounded flex items-center gap-2 mono text-[9px] uppercase font-bold transition-all",
                  showHistory ? "bg-accent text-white border-accent" : "text-text-dim hover:text-white"
                )}
             >
                <Library size={12} />
                Library
             </button>
             <div className="w-[1px] h-4 bg-line hidden md:block"></div>
             <div className="mono text-[10px] text-text-dim uppercase tracking-wider hidden lg:block">
                PROJECT: <span className="text-text-main">SIGNAL_STREAM_{new Date().getTime().toString().slice(-4)}.WAV</span> | ORIGIN: <span className="text-success font-bold">VERIFIED</span>
             </div>
          </div>
          <button
            onClick={() => { setResult(null); setError(null); }}
            className="p-1.5 hover:bg-white/5 rounded text-text-dim transition-colors"
          >
            <Terminal className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* History Slide-over */}
      <AnimatePresence>
        {showHistory && (
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed right-0 top-[54px] bottom-0 w-80 bg-panel-bg border-l border-line z-[60] p-6 flex flex-col gap-6 shadow-[0_0_50px_rgba(0,0,0,0.5)]"
          >
            <div className="flex justify-between items-center mb-2">
              <div className="flex items-center gap-2">
                 <History size={14} className="text-accent" />
                 <h3 className="mono text-xs font-bold uppercase tracking-widest text-accent">Analysis History</h3>
              </div>
              <button onClick={() => setShowHistory(false)} className="text-text-dim hover:text-white">
                <Zap size={14} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-3 pr-2 scrollbar-hide">
              {history.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 opacity-20 mono text-[10px] uppercase text-center gap-4">
                  <Library className="w-8 h-8" />
                  <span>R2 BUCKET EMPTY</span>
                </div>
              ) : (
                history.map((record, i) => (
                  <button
                    key={i}
                    onClick={() => { setResult(record.result); setShowHistory(false); }}
                    className="w-full text-left p-3 border border-line bg-bg/50 hover:bg-accent/5 hover:border-accent/40 transition-all group relative overflow-hidden"
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className="mono text-[9px] text-accent/60 group-hover:text-accent transition-colors">#{record.id.split('_').slice(1, -1).join('_') || record.id}</span>
                      <span className="mono text-[9px] text-text-dim">{new Date(record.timestamp).toLocaleDateString()}</span>
                    </div>
                    <div className="text-xs font-bold uppercase truncate text-text-main group-hover:text-white transition-colors">{record.result.vocal.flow_pattern}</div>
                    <div className="flex gap-2 mt-3 p-1.5 bg-black/30 rounded border border-white/5">
                      <span className="text-[8px] mono px-1.5 py-0.5 border border-vocal/30 text-vocal bg-vocal/5">{record.result.drum.bpm} BPM</span>
                      <span className="text-[8px] mono px-1.5 py-0.5 border border-accent/20 text-accent bg-accent/5">PKT {record.result.interplay.pocket_score}</span>
                    </div>

                    {/* Quick Playback Controls */}
                    {record.urls && (
                      <div className="flex gap-2 mt-3 pt-3 border-t border-white/5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const audio = new Audio(record.urls.vocal);
                            audio.play();
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-vocal/10 hover:bg-vocal/20 text-vocal border border-vocal/20 rounded text-[9px] mono uppercase font-bold transition-all"
                        >
                          <Mic2 size={10} /> Vocal
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const audio = new Audio(record.urls.drum);
                            audio.play();
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-drums/10 hover:bg-drums/20 text-drums border border-drums/20 rounded text-[9px] mono uppercase font-bold transition-all"
                        >
                          <Drum size={10} /> Drum
                        </button>
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>

            {/* Pagination HUD (Bolt Style) */}
            {history.length > 0 && (
              <div className="pt-4 border-t border-line flex justify-between items-center bg-panel-bg/80 backdrop-blur sticky bottom-0">
                <button
                  disabled={historyPage === 1}
                  onClick={() => setHistoryPage(p => Math.max(1, p - 1))}
                  className="px-3 py-1 border border-line mono text-[9px] uppercase hover:bg-accent/10 disabled:opacity-20 transition-all font-bold"
                >
                  Prev
                </button>
                <span className="mono text-[9px] text-accent font-bold uppercase tracking-widest">Index Page {historyPage}</span>
                <button
                  onClick={() => setHistoryPage(p => p + 1)}
                  className="px-3 py-1 border border-line mono text-[9px] uppercase hover:bg-accent/10 transition-all font-bold"
                >
                  Next
                </button>
              </div>
            )}

            <div className="pt-2">
               <div className="text-[8px] mono text-accent/40 uppercase tracking-tighter">Status: Connected to Cloudflare R2/KV Archive</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="flex-1 flex flex-col">
        {!result ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 bg-bg">
            <AnimatePresence mode="wait">
              {loading ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.05 }}
                  className="flex flex-col items-center gap-6 max-w-sm text-center"
                >
                  <div className="relative">
                    <Loader2 className="w-12 h-12 text-accent animate-spin" />
                    <motion.div
                      animate={{ scale: [1, 1.2, 1], opacity: [0.1, 0.2, 0.1] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className="absolute inset-0 bg-accent blur-3xl rounded-full"
                    />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold mono uppercase tracking-tight mb-2">Analyzing Signal...</h3>
                    <p className="text-text-dim text-sm leading-relaxed">
                      Deconstructing flow patterns and extracting rhythmic transients from vocal and drum stems.
                    </p>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="w-full max-w-xl flex flex-col gap-8"
                >
                   <div className="text-center space-y-2">
                     <h2 className="text-4xl font-bold tracking-tighter">Signal Input Required</h2>
                     <p className="text-text-dim">Upload stems manually or send from <span className="text-accent font-medium">StemForge</span>.</p>
                   </div>

                   <div className="flex justify-center mb-2">
                     <div className="bg-panel-bg border border-line rounded-lg p-1 flex gap-1">
                        <button
                          onClick={() => setUploadMode('stems')}
                          className={cn(
                            "px-4 py-1.5 rounded text-[10px] mono uppercase font-bold transition-all",
                            uploadMode === 'stems' ? "bg-accent text-white" : "text-text-dim hover:text-text-main"
                          )}
                        >
                          Stem Pair
                        </button>
                        <button
                          onClick={() => setUploadMode('full')}
                          className={cn(
                            "px-4 py-1.5 rounded text-[10px] mono uppercase font-bold transition-all",
                            uploadMode === 'full' ? "bg-accent text-white" : "text-text-dim hover:text-text-main"
                          )}
                        >
                          Full Mix
                        </button>
                     </div>
                   </div>

                   <form onSubmit={handleManualUpload} className="grid gap-6 p-8 bg-panel-bg border border-line rounded-2xl shadow-2xl relative overflow-hidden">
                      {uploadMode === 'stems' ? (
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <label className="text-[10px] mono uppercase tracking-widest text-text-dim">Vocal Stem</label>
                            <input
                              name="vocal"
                              type="file"
                              accept="audio/*"
                              className="w-full text-xs mono file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-[10px] file:mono file:uppercase file:font-semibold file:bg-vocal/10 file:text-vocal hover:file:bg-vocal/20 transition-colors cursor-pointer"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-[10px] mono uppercase tracking-widest text-text-dim">Drum Stem</label>
                            <input
                              name="drum"
                              type="file"
                              accept="audio/*"
                              className="w-full text-xs mono file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-[10px] file:mono file:uppercase file:font-semibold file:bg-drums/10 file:text-drums hover:file:bg-drums/20 transition-colors cursor-pointer"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-[10px] mono uppercase tracking-widest text-text-dim">Piano Stem <span className="text-text-dim/60">(Optional MIDI)</span></label>
                            <input
                              name="piano"
                              type="file"
                              accept="audio/*"
                              className="w-full text-xs mono file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-[10px] file:mono file:uppercase file:font-semibold file:bg-accent/10 file:text-accent hover:file:bg-accent/20 transition-colors cursor-pointer"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-[10px] mono uppercase tracking-widest text-text-dim">Guitar Stem <span className="text-text-dim/60">(Optional MIDI)</span></label>
                            <input
                              name="guitar"
                              type="file"
                              accept="audio/*"
                              className="w-full text-xs mono file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-[10px] file:mono file:uppercase file:font-semibold file:bg-success/10 file:text-success hover:file:bg-success/20 transition-colors cursor-pointer"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                           <label className="text-[10px] mono uppercase tracking-widest text-text-dim">Full Mixed Track</label>
                           <div className="relative group">
                              <input
                                name="file"
                                type="file"
                                accept="audio/*"
                                className="hidden"
                                id="full-mix-upload"
                              />
                              <label
                                htmlFor="full-mix-upload"
                                className="w-full border-2 border-dashed border-line rounded-xl p-10 flex flex-col items-center justify-center gap-4 hover:border-accent hover:bg-accent/5 transition-all cursor-pointer"
                              >
                                <Disc className="w-10 h-10 text-text-dim group-hover:text-accent group-hover:animate-spin-slow" />
                                <div className="text-center">
                                  <p className="text-sm font-bold uppercase tracking-tight">Signal Input</p>
                                  <p className="text-[10px] text-text-dim mono">Drop .wav or .mp3 here</p>
                                </div>
                              </label>
                           </div>
                        </div>
                      )}

                      <button
                        type="submit"
                        className="w-full py-3 bg-white text-black font-bold mono uppercase text-xs tracking-widest rounded-xl hover:bg-accent hover:text-white transition-all duration-300"
                      >
                        {uploadMode === 'full' ? 'Separate & Analyze' : 'Initiate Full Analysis'}
                      </button>

                      {error && (
                        <div className="flex items-center gap-3 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-500 text-xs mono">
                           <AlertCircle className="w-4 h-4 shrink-0" />
                           {error}
                        </div>
                      )}

                      <div className="flex items-center gap-4 py-4 px-6 bg-white/[0.02] border border-white/5 rounded-xl">
                        <Share2 className="w-5 h-5 text-accent" />
                        <div>
                          <p className="text-xs font-bold text-white uppercase tracking-tight">Signal Listener Active</p>
                          <p className="text-[10px] text-text-dim mono">Waiting for postMessage from trusted origins.</p>
                        </div>
                      </div>
                   </form>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-[260px_1fr_260px] h-full overflow-hidden">
             <motion.div
               initial={{ x: -20, opacity: 0 }}
               animate={{ x: 0, opacity: 1 }}
               transition={{ duration: 0.5, delay: 0.1 }}
               className="border-r border-line"
             >
               <VocalPanel data={result.vocal} />
             </motion.div>

             <motion.div
               initial={{ y: 20, opacity: 0 }}
               animate={{ y: 0, opacity: 1 }}
               transition={{ duration: 0.5, delay: 0 }}
               className="min-h-0 overflow-y-auto"
             >
               <InterplayPanel data={result.interplay} analysis={result} />
               <div className="border-t border-line bg-bg/60 p-5">
                 <div className="mb-4 flex items-center justify-between gap-3">
                   <div>
                     <h3 className="mono text-xs font-bold uppercase tracking-widest text-accent">Melodic MIDI Conversion</h3>
                     <p className="text-[10px] text-text-dim mono mt-1">Convert piano or guitar stems using the session tempo map.</p>
                   </div>
                   <Music className="w-4 h-4 text-accent" />
                 </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                   {([
                     { key: "piano" as const, label: "Piano", icon: Piano, color: "accent" },
                     { key: "guitar" as const, label: "Guitar", icon: Guitar, color: "success" },
                   ]).map(({ key, label, icon: Icon, color }) => {
                     const hasStem = Boolean(sessionStems[key]);
                     const isActive = midiStatus?.instrument === key && midiStatus.state === "converting";
                     return (
                       <div key={key} className="border border-line bg-panel-bg rounded-xl p-4 space-y-3">
                         <div className="flex items-center justify-between">
                           <div className="flex items-center gap-2">
                             <Icon className={cn("w-4 h-4", color === "accent" ? "text-accent" : "text-success")} />
                             <span className="mono text-[10px] uppercase font-bold">{label} to MIDI</span>
                           </div>
                           <span className={cn("mono text-[8px] uppercase", hasStem ? "text-success" : "text-text-dim")}>{hasStem ? "Stem Ready" : "Needs Stem"}</span>
                         </div>
                         {!hasStem && (
                           <input
                             type="file"
                             accept="audio/*"
                             onChange={(event) => {
                               const file = event.currentTarget.files?.[0] || null;
                               setSessionStems(prev => ({ ...prev, [key]: file }));
                             }}
                             className="w-full text-[10px] mono file:mr-3 file:py-1.5 file:px-3 file:rounded-full file:border-0 file:text-[9px] file:mono file:uppercase file:font-semibold file:bg-white/10 file:text-text-main hover:file:bg-white/20 transition-colors cursor-pointer"
                           />
                         )}
                         <button
                           disabled={!hasStem || isActive}
                           onClick={() => convertStemToMidi(key, sessionStems[key])}
                           className={cn(
                             "w-full py-2 rounded text-[10px] mono uppercase font-bold transition-all flex items-center justify-center gap-2",
                             hasStem ? (color === "accent" ? "bg-accent text-white hover:bg-accent/90" : "bg-success text-bg hover:bg-success/90") : "bg-line text-text-dim cursor-not-allowed"
                           )}
                         >
                           {isActive ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />}
                           {isActive ? "Converting" : "Export MIDI"}
                         </button>
                       </div>
                     );
                   })}
                 </div>
                 {midiStatus && midiStatus.instrument !== "drum" && (
                   <div className={cn(
                     "mt-3 p-3 border rounded-lg text-[10px] mono uppercase",
                     midiStatus.state === "error" ? "border-red-500/20 bg-red-500/10 text-red-500" : "border-accent/20 bg-accent/10 text-accent"
                   )}>
                     {midiStatus.message}
                   </div>
                 )}
               </div>
             </motion.div>

             <motion.div
               initial={{ x: 20, opacity: 0 }}
               animate={{ x: 0, opacity: 1 }}
               transition={{ duration: 0.5, delay: 0.1 }}
               className="border-l border-line"
             >
               <DrumPanel data={result.drum} onHandoff={handleDrumForgeHandoff} />
             </motion.div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="h-10 border-t border-white/5 flex items-center justify-between px-6 bg-s1/50 backdrop-blur-sm text-[9px] mono uppercase tracking-[0.2em] text-text-dim">
        <div className="flex gap-4">
          <span>Processing Engine: FASTAPI/WHISPER-S</span>
          <span className="text-white/10">|</span>
          <span>BWB.2024</span>
        </div>
        <div className="flex gap-6">
          <a href="#" className="hover:text-white transition-colors">Documentation</a>
          <a href="#" className="hover:text-white transition-colors">Signal Logic</a>
          <a href="#" className="hover:text-white transition-colors">DrumForge MIDI</a>
        </div>
      </footer>
    </div>
  );
}
