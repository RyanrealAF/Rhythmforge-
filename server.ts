import express, { Request, Response } from "express";
import multer from "multer";
import path from "path";
import axios from "axios";
import FormData from "form-data";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});

import { S3Client, PutObjectCommand, ListObjectsV2Command, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

type MidiInstrument = 'drum' | 'piano' | 'guitar';

const MIDI_ENGINE_ENDPOINTS: Record<MidiInstrument, string> = {
  drum: 'https://ryanrealaf-drumforge.hf.space/transcribe',
  piano: 'https://ryanrealaf-pianoforge.hf.space/transcribe',
  guitar: 'https://ryanrealaf-guitarforge.hf.space/transcribe',
};

const getMidiEndpoint = (instrument: MidiInstrument) => {
  const overrideKey = `${instrument.toUpperCase()}_MIDI_ENDPOINT`;
  return process.env[overrideKey] || MIDI_ENGINE_ENDPOINTS[instrument];
};

const parseMidiInstrument = (value?: string): MidiInstrument | null => {
  if (value === 'drum' || value === 'piano' || value === 'guitar') return value;
  return null;
};

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Initialize R2 client
  const r2Client = new S3Client({
    region: "auto",
    endpoint: `https://${process.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
    },
  });

  const BUCKET = process.env.R2_BUCKET_NAME;


const isAllowedStemUrl = (value: string) => {
  try {
    const target = new URL(value);
    const host = target.hostname.toLowerCase();
    return host.endsWith('.hf.space') || host === 'huggingface.co' || host.endsWith('.huggingface.co');
  } catch {
    return false;
  }
};

const pickStemUrls = (payload: any) => ({
  vocal: payload?.vocals || payload?.vocal || payload?.vocal_url || payload?.vocals_url,
  drum: payload?.drums || payload?.drum || payload?.drum_url || payload?.drums_url,
});

  app.use(express.json({ limit: '50mb' }));

  // Helper: Upload to R2
  const uploadToR2 = async (key: string, body: Buffer, contentType: string) => {
    if (!BUCKET || !process.env.CLOUDFLARE_ACCOUNT_ID) return;
    try {
      const command = new PutObjectCommand({
        Bucket: BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
      });
      await r2Client.send(command);
      console.log(`Stored in R2: ${key}`);
    } catch (err) {
      console.error("R2 Upload Failed:", err);
    }
  };

  // API Route: Intelligence Mapping (Gemini)
  app.post("/api/intelligence", async (req, res) => {
    try {
      const { rawData } = req.body;
      if (!rawData) return res.status(400).json({ error: "No raw evidence provided" });

      const { GoogleGenAI, Type } = await import("@google/genai");
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });
      
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Map this raw audio analysis data to the specified JSON schema. If data is missing, infer reasonable defaults based on the patterns. Generate a 'flow_pattern' description and 'midi_suitability' rating based on the metrics. 
        RAW DATA: ${JSON.stringify(rawData)}`,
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

      const text = response.text;
      const jsonMatch = text?.match(/\{[\s\S]*\}/);
      const cleanedJson = jsonMatch ? jsonMatch[0] : text;
      res.json(JSON.parse(cleanedJson || "{}"));
    } catch (error: any) {
      console.error("Intelligence Handoff Failure:", error.message);
      res.status(500).json({ error: "Intelligence engine failure" });
    }
  });

  // API Route: Store Analysis Metadata & Stems
  app.post("/api/storage/save", upload.fields([{ name: 'vocal' }, { name: 'drum' }]), async (req: any, res: Response) => {
    try {
      const { id, result, timestamp } = req.body;
      const files = req.files as any;
      
      if (!id || !result) return res.status(400).json({ error: "Missing identity/payload" });

      const parsedResult = JSON.parse(result);

      // 1. Upload Stems to R2
      if (files?.vocal?.[0]) {
        await uploadToR2(`stems/${id}/vocal.wav`, files.vocal[0].buffer, "audio/wav");
      }
      if (files?.drum?.[0]) {
        await uploadToR2(`stems/${id}/drum.wav`, files.drum[0].buffer, "audio/wav");
      }

      // 2. Upload Metadata to R2
      await uploadToR2(`analysis/${id}.json`, Buffer.from(JSON.stringify({ result: parsedResult, timestamp })), "application/json");

      // 3. Index in Cloudflare KV (Fast retrieval)
      if (process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_KV_NAMESPACE_ID) {
        const kvUrl = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/storage/kv/namespaces/${process.env.CLOUDFLARE_KV_NAMESPACE_ID}/values/index_${id}`;
        await axios.put(kvUrl, JSON.stringify({ id, result: parsedResult, timestamp }), {
          headers: {
            'Authorization': `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
            'Content-Type': 'application/json'
          }
        });
      }

      res.json({ status: "archived", id });
    } catch (error: any) {
      console.error("Storage Error:", error.message);
      res.status(500).json({ error: "Storage failure" });
    }
  });

  // API Route: Get History with Playback Links (Implementing Bolt Indexing)
  app.get("/api/storage/history", async (req, res) => {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;
      const skip = (page - 1) * limit;

      let items = [];

      // Prefer KV for speed and indexing
      if (process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_KV_NAMESPACE_ID) {
        const listUrl = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/storage/kv/namespaces/${process.env.CLOUDFLARE_KV_NAMESPACE_ID}/keys?prefix=index_&limit=${limit}&offset=${skip}`;
        const listResp = await axios.get(listUrl, {
          headers: { 'Authorization': `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` }
        });

        // Batch retrieval from KV
        items = await Promise.all((listResp.data.result || []).map(async (k: any) => {
          try {
            const valUrl = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/storage/kv/namespaces/${process.env.CLOUDFLARE_KV_NAMESPACE_ID}/values/${k.name}`;
            const valResp = await axios.get(valUrl, {
              headers: { 'Authorization': `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` }
            });
            return typeof valResp.data === 'string' ? JSON.parse(valResp.data) : valResp.data;
          } catch (e) { return null; }
        }));
        items = items.filter(i => i !== null);
      } else if (BUCKET) {
        // R2 Fallback - Single pass metadata fetch
        const command = new ListObjectsV2Command({ 
          Bucket: BUCKET, 
          Prefix: "analysis/",
          MaxKeys: limit
        });
        const data = await r2Client.send(command);
        items = await Promise.all((data.Contents || []).map(async (obj) => {
          try {
            const resp = await r2Client.send(new GetObjectCommand({ Bucket: BUCKET, Key: obj.Key! }));
            const body = await resp.Body?.transformToString();
            return JSON.parse(body || "{}");
          } catch (e) { return null; }
        }));
        items = items.filter(i => i !== null);
      }

      // Parallel generation of presigned URLs
      const historyWithUrls = await Promise.all(items.map(async (item: any) => {
        try {
          // Only generate if we have a bucket
          if (!BUCKET) return item;
          
          const [vocalUrl, drumUrl] = await Promise.all([
            getSignedUrl(r2Client, new GetObjectCommand({ Bucket: BUCKET, Key: `stems/${item.id}/vocal.wav` }), { expiresIn: 3600 }),
            getSignedUrl(r2Client, new GetObjectCommand({ Bucket: BUCKET, Key: `stems/${item.id}/drum.wav` }), { expiresIn: 3600 })
          ]);
          return { ...item, urls: { vocal: vocalUrl, drum: drumUrl } };
        } catch (e) {
          return item;
        }
      }));

      res.json(historyWithUrls.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)));
    } catch (error: any) {
      console.error("Bolt Indexing Error:", error.message);
      res.status(500).json({ error: "Catalog indexing failure" });
    }
  });

  // API Route: MCP (Model Context Protocol) Server Endpoint
  app.post("/api/mcp", async (req, res) => {
    const { method, params, id } = req.body;

    try {
      if (method === "list_tools") {
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            tools: [
              {
                name: "search_analysis",
                description: "Search rhythmic analysis history from Cloudflare R2/KV index",
                inputSchema: { type: "object", properties: { query: { type: "string" } } }
              },
              {
                name: "get_analysis_details",
                description: "Retrieve full rhythmic metrics for a specific track ID",
                inputSchema: { type: "object", properties: { track_id: { type: "string" } } }
              }
            ]
          }
        });
      }

      if (method === "call_tool") {
        const { name, arguments: args } = params || {};
        
        if (name === "search_analysis") {
          // Note: In real setup, we'd fetch from KV here
          return res.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "Cloudflare indexed search results would appear here." }] } });
        }
      }

      res.status(404).json({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
    } catch (e) {
      res.status(500).json({ jsonrpc: "2.0", id, error: { code: -32603, message: "Internal error" } });
    }
  });


  app.get("/api/stem-audio", async (req, res) => {
    try {
      const targetUrl = String(req.query.url || "");
      if (!targetUrl || !isAllowedStemUrl(targetUrl)) {
        return res.status(400).json({ error: "Invalid stem URL" });
      }

      const response = await axios.get<ArrayBuffer>(targetUrl, {
        responseType: "arraybuffer",
        timeout: 60000,
      });

      const contentType = String(response.headers["content-type"] || "audio/wav");
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(Buffer.from(response.data));
    } catch (error: any) {
      console.error("Stem audio proxy error:", error.response?.data || error.message);
      res.status(502).json({ error: "Unable to fetch stem audio" });
    }
  });

  // API Route: Separate (Proxy for StemForge)
  app.post("/api/separate", upload.single('file'), async (req: any, res: Response) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No signal provided" });

      const formData = new FormData();
      formData.append('file', req.file.buffer, {
        filename: req.file.originalname,
        contentType: req.file.mimetype,
      });

      console.log(`Forwarding separation request for: ${req.file.originalname}`);
      const response = await axios.post("https://ryanrealaf-stemforge.hf.space/separate", formData, {
        headers: { ...formData.getHeaders() }
      });

      const stemPayload = response.data || {};
      const { vocal, drum } = pickStemUrls(stemPayload);
      const host = `${req.protocol}://${req.get("host")}`;
      const withProxyUrls = {
        ...stemPayload,
        vocals: vocal && isAllowedStemUrl(vocal) ? `${host}/api/stem-audio?url=${encodeURIComponent(vocal)}` : vocal,
        drums: drum && isAllowedStemUrl(drum) ? `${host}/api/stem-audio?url=${encodeURIComponent(drum)}` : drum,
      };

      console.log("Separation successful, stems received.");
      res.json(withProxyUrls);
    } catch (error: any) {
      console.error("Separation Engine Error:", error.response?.data || error.message);
      res.status(500).json({ error: "Separation engine failure: " + (error.response?.data?.detail || error.message) });
    }
  });

  // API Route: Analyze Full (Proxy for RhythmForge)
  app.post("/api/analyze/full", upload.fields([
    { name: 'vocal_file', maxCount: 1 },
    { name: 'drum_file', maxCount: 1 }
  ]), async (req: any, res: Response) => {
    try {
      const files = req.files as any;
      if (!files || !files.vocal_file || !files.drum_file) {
        return res.status(400).json({ error: "Missing required files" });
      }

      const formData = new FormData();
      formData.append('vocal_file', files.vocal_file[0].buffer, {
        filename: files.vocal_file[0].originalname,
        contentType: files.vocal_file[0].mimetype,
      });
      formData.append('drum_file', files.drum_file[0].buffer, {
        filename: files.drum_file[0].originalname,
        contentType: files.drum_file[0].mimetype,
      });

      const response = await axios.post("https://ryanrealaf-rhythmforge.hf.space/analyze/full", formData, {
        headers: { ...formData.getHeaders() }
      });

      res.json(response.data);
    } catch (error: any) {
      console.error("Analysis Engine Error:", error.response?.data || error.message);
      res.status(500).json({ error: "Analysis engine failure" });
    }
  });

  // API Route: Analyze Vocal (Proxy for RhythmForge)
  app.post("/api/analyze/vocal", upload.single('file'), async (req: any, res: Response) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No signal provided" });

      const formData = new FormData();
      formData.append('file', req.file.buffer, {
        filename: req.file.originalname,
        contentType: req.file.mimetype,
      });

      const response = await axios.post("https://ryanrealaf-rhythmforge.hf.space/analyze/vocal", formData, {
        headers: { ...formData.getHeaders() }
      });

      res.json(response.data);
    } catch (error: any) {
      console.error("Vocal Analysis Error:", error.response?.data || error.message);
      res.status(500).json({ error: "Vocal analysis engine failure" });
    }
  });

  const handleMidiTranscription = (instrument: MidiInstrument) => async (req: any, res: Response) => {
    try {
      if (!req.file) return res.status(400).json({ error: `No ${instrument} signal provided` });

      const formData = new FormData();
      formData.append('file', req.file.buffer, {
        filename: req.file.originalname,
        contentType: req.file.mimetype,
      });
      formData.append('instrument', instrument);

      // Forward additional analysis metadata for MIDI priming
      if (req.body.bpm) formData.append('bpm', req.body.bpm);
      if (req.body.groove_type) formData.append('groove_type', req.body.groove_type);
      if (req.body.swing_ratio) formData.append('swing_ratio', req.body.swing_ratio);

      const endpoint = getMidiEndpoint(instrument);
      console.log(`Forwarding ${instrument} transcription request for: ${req.file.originalname} (Primed with RhythmForge metadata)`);
      const response = await axios.post(endpoint, formData, {
        headers: { ...formData.getHeaders() }
      });

      console.log(`${instrument} transcription successful, MIDI sequence generated.`);
      res.json(response.data);
    } catch (error: any) {
      console.error(`${instrument} MIDI engine error:`, error.response?.data || error.message);
      res.status(500).json({ error: `${instrument} MIDI engine failure: ` + (error.response?.data?.detail || error.message) });
    }
  };

  // API Route: Transcribe instrument stems to MIDI.
  app.post("/api/transcribe/:instrument", upload.single('file'), async (req: any, res: Response) => {
    const instrument = parseMidiInstrument(req.params.instrument);
    if (!instrument) return res.status(400).json({ error: "Unsupported MIDI instrument" });
    return handleMidiTranscription(instrument)(req, res);
  });

  // API Route: Legacy DrumForge alias.
  app.post("/api/transcribe", upload.single('file'), handleMidiTranscription('drum'));

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
