import { Hono } from 'hono';
import { handle } from 'hono/cloudflare-pages';
import { S3Client, PutObjectCommand, ListObjectsV2Command, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

type Bindings = {
  R2_BUCKET_NAME: string;
  CLOUDFLARE_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  CLOUDFLARE_KV_NAMESPACE_ID: any; // KV Namespace binding
  GEMINI_API_KEY: string;
  DRUM_MIDI_ENDPOINT?: string;
  PIANO_MIDI_ENDPOINT?: string;
  GUITAR_MIDI_ENDPOINT?: string;
};

const app = new Hono<{ Bindings: Bindings }>().basePath('/api');

type MidiInstrument = 'drum' | 'piano' | 'guitar';

const MIDI_ENGINE_ENDPOINTS: Record<MidiInstrument, string> = {
  drum: 'https://ryanrealaf-drumforge.hf.space/transcribe',
  piano: 'https://ryanrealaf-pianoforge.hf.space/transcribe',
  guitar: 'https://ryanrealaf-guitarforge.hf.space/transcribe',
};

const getMidiEndpoint = (env: Bindings, instrument: MidiInstrument) => {
  const overrideKey = `${instrument.toUpperCase()}_MIDI_ENDPOINT` as keyof Bindings;
  return (env[overrideKey] as string | undefined) || MIDI_ENGINE_ENDPOINTS[instrument];
};

const parseMidiInstrument = (value?: string): MidiInstrument | null => {
  if (value === 'drum' || value === 'piano' || value === 'guitar') return value;
  return null;
};

// Setup R2 Client (Standard AWS SDK works in Workers)
const getR2Client = (env: Bindings) => new S3Client({
  region: "auto",
  endpoint: `https://${env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  },
});

const isAllowedStemUrl = (value?: string | null) => {
  if (!value) return false;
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

// Storage: Save
app.post('/storage/save', async (c) => {
  const env = c.env;
  try {
    const formData = await c.req.formData();
    const id = formData.get('id') as string;
    const result = formData.get('result') as string;
    const timestamp = formData.get('timestamp') as string;
    const vocalFile = formData.get('vocal') as File;
    const drumFile = formData.get('drum') as File;

    if (!id || !result) return c.json({ error: "Missing payload" }, 400);

    const r2 = getR2Client(env);
    const bucket = env.R2_BUCKET_NAME;

    // 1. Upload Stems
    if (vocalFile) {
      await r2.send(new PutObjectCommand({
        Bucket: bucket,
        Key: `stems/${id}/vocal.wav`,
        Body: new Uint8Array(await vocalFile.arrayBuffer()),
        ContentType: "audio/wav"
      }));
    }
    if (drumFile) {
      await r2.send(new PutObjectCommand({
        Bucket: bucket,
        Key: `stems/${id}/drum.wav`,
        Body: new Uint8Array(await drumFile.arrayBuffer()),
        ContentType: "audio/wav"
      }));
    }

    // 2. Metadata
    await r2.send(new PutObjectCommand({
      Bucket: bucket,
      Key: `analysis/${id}.json`,
      Body: JSON.stringify({ result: JSON.parse(result), timestamp }),
      ContentType: "application/json"
    }));

    // 3. KV Indexing
    if (env.CLOUDFLARE_KV_NAMESPACE_ID) {
      await env.CLOUDFLARE_KV_NAMESPACE_ID.put(`index_${id}`, JSON.stringify({ id, result: JSON.parse(result), timestamp }));
    }

    return c.json({ status: "archived", id });
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// Storage: History
app.get('/storage/history', async (c) => {
  const env = c.env;
  const page = parseInt(c.req.query('page') || '1');
  const limit = parseInt(c.req.query('limit') || '50');
  
  try {
    const r2 = getR2Client(env);
    const bucket = env.R2_BUCKET_NAME;
    let items = [];

    if (env.CLOUDFLARE_KV_NAMESPACE_ID) {
      // KV Retrieval
      const list = await env.CLOUDFLARE_KV_NAMESPACE_ID.list({ prefix: 'index_', limit });
      items = await Promise.all(list.keys.map((k: any) => env.CLOUDFLARE_KV_NAMESPACE_ID.get(k.name, { type: 'json' })));
    } else {
      // R2 Fallback
      const list = await r2.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: "analysis/", MaxKeys: limit }));
      items = await Promise.all((list.Contents || []).map(async (obj) => {
        const resp = await r2.send(new GetObjectCommand({ Bucket: bucket, Key: obj.Key }));
        return JSON.parse(await resp.Body?.transformToString() || "{}");
      }));
    }

    const historyWithUrls = await Promise.all(items.filter(Boolean).map(async (item: any) => {
      try {
        const vocalUrl = await getSignedUrl(r2, new GetObjectCommand({ Bucket: bucket, Key: `stems/${item.id}/vocal.wav` }), { expiresIn: 3600 });
        const drumUrl = await getSignedUrl(r2, new GetObjectCommand({ Bucket: bucket, Key: `stems/${item.id}/drum.wav` }), { expiresIn: 3600 });
        return { ...item, urls: { vocal: vocalUrl, drum: drumUrl } };
      } catch { return item; }
    }));

    return c.json(historyWithUrls.sort((a, b) => Number(b.timestamp) - Number(a.timestamp)));
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});


app.get('/stem-audio', async (c) => {
  const targetUrl = c.req.query('url');
  if (!isAllowedStemUrl(targetUrl)) {
    return c.json({ error: 'Invalid stem URL' }, 400);
  }

  try {
    const stemResponse = await fetch(targetUrl);
    if (!stemResponse.ok || !stemResponse.body) {
      return c.json({ error: 'Unable to fetch stem audio' }, 502);
    }

    return new Response(stemResponse.body, {
      status: 200,
      headers: {
        'Content-Type': stemResponse.headers.get('content-type') || 'audio/wav',
        'Cache-Control': 'public, max-age=3600',
      }
    });
  } catch (error: any) {
    return c.json({ error: error.message || 'Unable to fetch stem audio' }, 502);
  }
});

// Proxies for Engine Hubs (using native fetch)
const forwardToHub = async (url: string, formData: FormData) => {
  const resp = await fetch(url, {
    method: 'POST',
    body: formData
  });
  return resp;
};

app.post('/separate', async (c) => {
  const formData = await c.req.formData();
  const resp = await forwardToHub("https://ryanrealaf-stemforge.hf.space/separate", formData);
  const payload = await resp.json();

  const { vocal, drum } = pickStemUrls(payload);
  const baseUrl = new URL(c.req.url).origin;
  const withProxyUrls = {
    ...payload,
    vocals: isAllowedStemUrl(vocal) ? `${baseUrl}/api/stem-audio?url=${encodeURIComponent(vocal!)}` : vocal,
    drums: isAllowedStemUrl(drum) ? `${baseUrl}/api/stem-audio?url=${encodeURIComponent(drum!)}` : drum,
  };

  return c.json(withProxyUrls, resp.status as any);
});

app.post('/analyze/full', async (c) => {
  const formData = await c.req.formData();
  const resp = await forwardToHub("https://ryanrealaf-rhythmforge.hf.space/analyze/full", formData);
  return c.json(await resp.json(), resp.status as any);
});

app.post('/analyze/vocal', async (c) => {
  const formData = await c.req.formData();
  const resp = await forwardToHub("https://ryanrealaf-rhythmforge.hf.space/analyze/vocal", formData);
  return c.json(await resp.json(), resp.status as any);
});

app.post('/transcribe/:instrument', async (c) => {
  const instrument = parseMidiInstrument(c.req.param('instrument'));
  if (!instrument) return c.json({ error: 'Unsupported MIDI instrument' }, 400);

  const formData = await c.req.formData();
  formData.set('instrument', instrument);
  const resp = await forwardToHub(getMidiEndpoint(c.env, instrument), formData);
  return c.json(await resp.json(), resp.status as any);
});

app.post('/transcribe', async (c) => {
  const formData = await c.req.formData();
  formData.set('instrument', 'drum');
  const resp = await forwardToHub(getMidiEndpoint(c.env, 'drum'), formData);
  return c.json(await resp.json(), resp.status as any);
});

app.post('/intelligence', async (c) => {
  const env = c.env;
  try {
    const { rawData } = await c.req.json();
    if (!rawData) return c.json({ error: "Missing raw data" }, 400);

    const { GoogleGenAI, Type } = await import("@google/genai");
    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    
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
    return c.json(JSON.parse(cleanedJson || "{}"));
  } catch (e: any) {
    console.error("Intelligence Mapping Failure:", e);
    return c.json({ error: e.message }, 500);
  }
});

// MCP
app.post('/mcp', async (c) => {
  const { method, params, id } = await c.req.json();
  if (method === "list_tools") {
    return c.json({
      jsonrpc: "2.0", id,
      result: {
        tools: [
          { name: "search_analysis", description: "Search rhythmic metrics", inputSchema: { type: "object" } },
          { name: "get_analysis_details", description: "Retrieve track details", inputSchema: { type: "object" } }
        ]
      }
    });
  }
  return c.json({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } }, 404);
});

export const onRequest = handle(app);
