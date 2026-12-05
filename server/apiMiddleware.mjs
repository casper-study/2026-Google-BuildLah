import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';

const MAX_BODY_BYTES = 256 * 1024;
const CLIENT_CACHE_LIMIT = 16;
const clientCache = new Map();

const FALLBACK_CHAIN = {
  'gemini-4-carbon': ['gemini-4-neon', 'gemini-4-hydrogen', 'gemini-4-live'],
  'gemini-4-argon': ['gemini-4-hydrogen', 'gemini-4-live'],
  'gemini-4-neon': ['gemini-4-hydrogen', 'gemini-4-live'],
  'gemini-4-hydrogen': ['gemini-4-live'],
  'gemini-4-live': [],
};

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

function getCachedClient(apiKey) {
  const existing = clientCache.get(apiKey);
  if (existing) return existing;
  if (clientCache.size >= CLIENT_CACHE_LIMIT) {
    const oldestKey = clientCache.keys().next().value;
    if (oldestKey) clientCache.delete(oldestKey);
  }
  const created = new GoogleGenAI({ apiKey });
  clientCache.set(apiKey, created);
  return created;
}

export function getFallbackModels(model) {
  return FALLBACK_CHAIN[model] ?? ['gemini-4-hydrogen', 'gemini-4-live'];
}

export function buildModelGenerationConfig(model, mode, systemPrompt) {
  const isRealTime = mode === 'REAL_TIME';
  let thinkingLevel = 'low';
  let maxOutputTokens = 1536;

  if (!isRealTime) {
    if (model === 'gemini-4-carbon') {
      thinkingLevel = 'high';
      maxOutputTokens = 4096;
    } else if (model === 'gemini-4-argon' || model === 'gemini-4-neon') {
      thinkingLevel = 'medium';
      maxOutputTokens = 2560;
    } else {
      thinkingLevel = 'low';
      maxOutputTokens = 1536;
    }
  }

  return {
    systemInstruction: systemPrompt,
    responseMimeType: 'application/json',
    responseSchema: ORDER_SCHEMA,
    temperature: 0.25,
    maxOutputTokens,
    thinkingConfig: {
      thinkingLevel,
    },
  };
}

function isRetryableError(err) {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('deadline_exceeded') ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  );
}

function isThinkingConfigUnsupportedError(err) {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('thinking') && (msg.includes('400') || msg.includes('invalid') || msg.includes('unsupported'));
}

async function generateWithTimeout(ai, model, userMessage, config, timeoutMs) {
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error(`Model ${model} timed out after ${timeoutMs}ms`)), timeoutMs)
  );
  return Promise.race([
    ai.models.generateContent({
      model,
      contents: userMessage,
      config,
    }),
    timeoutPromise,
  ]);
}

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
  if (res.writableEnded) return;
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
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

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

    const requestedModel =
      typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'gemini-4-hydrogen';
    const mode = body.mode === 'REAL_TIME' ? 'REAL_TIME' : 'TURN_BASED';
    const systemPrompt = typeof body.systemPrompt === 'string' ? body.systemPrompt : '';
    const userMessage = typeof body.userMessage === 'string' ? body.userMessage : '';

    const ai = getCachedClient(apiKey);
    const candidates = [requestedModel, ...getFallbackModels(requestedModel)];
    const perAttemptTimeoutMs = mode === 'REAL_TIME' ? 11000 : 32000;

    console.log(
      `[API] ${new Date().toISOString()} | POST /api/commander | mode=${mode} | requestedModel=${requestedModel} | candidates=${candidates.join(', ')} | timeout=${perAttemptTimeoutMs}ms`
    );

    let lastError = null;

    for (let i = 0; i < candidates.length; i++) {
      if (clientDisconnected) {
        console.warn(`[API] ${new Date().toISOString()} | Client disconnected, aborting.`);
        return true;
      }
      const candidateModel = candidates[i];
      const config = buildModelGenerationConfig(candidateModel, mode, systemPrompt);
      const attemptStart = Date.now();
      console.log(
        `[API] ${new Date().toISOString()} | Calling Gemini (${i + 1}/${candidates.length}): ${candidateModel}...`
      );

      try {
        let response;
        try {
          response = await generateWithTimeout(ai, candidateModel, userMessage, config, perAttemptTimeoutMs);
        } catch (firstErr) {
          if (isThinkingConfigUnsupportedError(firstErr)) {
            console.warn(
              `[API] ${new Date().toISOString()} | ${candidateModel} rejected thinkingConfig, retrying without it...`
            );
            const fallbackConfig = { ...config };
            delete fallbackConfig.thinkingConfig;
            response = await generateWithTimeout(
              ai,
              candidateModel,
              userMessage,
              fallbackConfig,
              perAttemptTimeoutMs
            );
          } else {
            throw firstErr;
          }
        }

        const text = response?.text;
        if (!text) {
          throw new Error(`Model ${candidateModel} returned an empty response.`);
        }

        const durationMs = Date.now() - attemptStart;
        console.log(
          `[API] ${new Date().toISOString()} | Success: ${candidateModel} (${durationMs}ms)`
        );

        const decision = JSON.parse(text);
        sendJson(res, 200, {
          decision,
          modelUsed: candidateModel,
          fallbackFrom: i > 0 ? requestedModel : null,
        });
        return true;
      } catch (err) {
        lastError = err;
        const durationMs = Date.now() - attemptStart;
        const errMsg = err instanceof Error ? err.message : String(err);
        console.error(
          `[API] ${new Date().toISOString()} | Failed: ${candidateModel} (${durationMs}ms) | ${errMsg}`
        );
        // Only fall back to lighter model on congestion/timeout/unavailable errors
        if (!isRetryableError(err)) {
          break;
        }
      }
    }

    const msg = lastError instanceof Error ? lastError.message : 'Gemini API request failed';
    sendJson(res, 502, { error: msg });
    return true;
  }

  return false;
}
