import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';

const MAX_BODY_BYTES = 256 * 1024;

const ORDER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    situation_assessment: {
      type: Type.STRING,
      description: 'Concise 1-2 sentence assessment of terrain, LoS, cover, and enemy positions.',
    },
    tactical_intent: {
      type: Type.STRING,
      description: 'Concise 1-2 sentence squad tactical plan coordinating unit roles.',
    },
    orders: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          unit_id: { type: Type.STRING },
          action: {
            type: Type.STRING,
            enum: ['MOVE_TO', 'TAKE_COVER', 'ENGAGE', 'SUPPRESS', 'FLANK', 'HOLD_AND_OVERWATCH'],
          },
          target_unit: {
            type: Type.STRING,
            description: 'Enemy unit ID (e.g., E1) or empty string if none.',
          },
          target_x: { type: Type.INTEGER },
          target_y: { type: Type.INTEGER },
          reason: { type: Type.STRING },
        },
        required: ['unit_id', 'action', 'target_x', 'target_y', 'reason'],
      },
    },
    replan_triggers: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ['situation_assessment', 'tactical_intent', 'orders', 'replan_triggers'],
};

/**
 * Loads local .env into process.env when variables are unset (for local dev only).
 */
export function loadDotEnvIfPresent(cwd = process.cwd()) {
  const envPath = path.join(cwd, '.env');
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function sendJson(res, statusCode, payload, isHead = false) {
  const body = isHead ? '' : JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON request body'));
      }
    });

    req.on('error', reject);
  });
}

/**
 * Stateless API & health handler shared by production server.mjs and Vite dev/preview.
 * Returns true if the request was handled.
 */
export async function handleApiRequest(req, res) {
  const method = (req.method || 'GET').toUpperCase();
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;

  if (pathname === '/healthz' && (method === 'GET' || method === 'HEAD')) {
    sendJson(res, 200, { status: 'ok' }, method === 'HEAD');
    return true;
  }

  if (pathname === '/api/config' && method === 'GET') {
    const serverKeyConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0
    );
    sendJson(res, 200, { serverKeyConfigured });
    return true;
  }

  if (pathname === '/api/tactical-decide' && method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid request body' });
      return true;
    }

    const headerKey = req.headers['x-gemini-api-key'];
    const overrideKey = Array.isArray(headerKey) ? headerKey[0] : headerKey;
    const apiKey = (overrideKey || process.env.GEMINI_API_KEY || '').toString().trim();

    if (!apiKey) {
      sendJson(res, 400, { error: 'GEMINI_API_KEY environment variable is not set.' });
      return true;
    }

    const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'gemini-4-hydrogen';
    const systemPrompt = typeof body.systemPrompt === 'string' ? body.systemPrompt : '';
    const userMessage = typeof body.userMessage === 'string' ? body.userMessage : '';

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model,
        contents: userMessage,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          responseSchema: ORDER_SCHEMA,
          temperature: 0.25,
        },
      });

      const text = response.text;
      if (!text) {
        sendJson(res, 502, { error: 'Gemini returned an empty response.' });
        return true;
      }

      const decision = JSON.parse(text);
      sendJson(res, 200, { decision });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini API request failed';
      sendJson(res, 502, { error: msg });
    }
    return true;
  }

  return false;
}
