import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRequestListener } from '../../../server.mjs';
import {
  buildModelGenerationConfig,
  getFallbackModels,
} from '../../../server/apiMiddleware.mjs';

interface MockResponse {
  status: number;
  headers: Record<string, string>;
  text: string;
}

async function invokeHandler(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  opts: { method?: string; url: string; headers?: Record<string, string>; body?: string }
): Promise<MockResponse> {
  const reqStream = new PassThrough();
  const req = Object.assign(reqStream, {
    method: opts.method ?? 'GET',
    url: opts.url,
    headers: opts.headers ?? {},
  }) as unknown as IncomingMessage;

  const resStream = new PassThrough();
  const chunks: Buffer[] = [];
  let statusCode = 200;
  let responseHeaders: Record<string, string> = {};

  resStream.on('data', (chunk: Buffer) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  });

  const done = new Promise<MockResponse>((resolve) => {
    resStream.on('finish', () => {
      resolve({
        status: statusCode,
        headers: responseHeaders,
        text: Buffer.concat(chunks).toString('utf8'),
      });
    });
  });

  const res = Object.assign(resStream, {
    headersSent: false,
    writeHead(code: number, headers?: Record<string, string>) {
      statusCode = code;
      if (headers) responseHeaders = headers;
      this.headersSent = true;
      return this;
    },
  }) as unknown as ServerResponse;

  const handlerPromise = handler(req, res);
  if (opts.body !== undefined) {
    reqStream.end(opts.body);
  } else {
    reqStream.end();
  }
  await handlerPromise;
  return done;
}

describe('Cloud Run Stateless HTTP Server', () => {
  let tempDistDir = '';
  let handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeAll(() => {
    tempDistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tactical-mind-dist-'));
    fs.writeFileSync(
      path.join(tempDistDir, 'index.html'),
      '<!doctype html><html><body><div id="root"></div></body></html>',
      'utf8'
    );
    handler = createRequestListener(tempDistDir);
  });

  afterAll(() => {
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    if (tempDistDir) {
      fs.rmSync(tempDistDir, { recursive: true, force: true });
    }
  });

  it('returns HTTP 200 on GET /healthz', async () => {
    const res = await invokeHandler(handler, { method: 'GET', url: '/healthz' });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.text)).toEqual({ status: 'ok' });
  });

  it('serves SPA index.html on GET /', async () => {
    const res = await invokeHandler(handler, { method: 'GET', url: '/' });
    expect(res.status).toBe(200);
    expect(res.text).toContain('<div id="root">');
  });

  it('reports serverKeyConfigured status without exposing GEMINI_API_KEY', async () => {
    delete process.env.GEMINI_API_KEY;
    const resUnset = await invokeHandler(handler, { method: 'GET', url: '/api/config' });
    expect(resUnset.status).toBe(200);
    expect(JSON.parse(resUnset.text)).toEqual({ serverKeyConfigured: false });

    process.env.GEMINI_API_KEY = 'dummy-test-value-not-exposed';
    const resSet = await invokeHandler(handler, { method: 'GET', url: '/api/config' });
    expect(resSet.status).toBe(200);
    expect(JSON.parse(resSet.text)).toEqual({ serverKeyConfigured: true });
    expect(resSet.text).not.toContain('dummy-test-value-not-exposed');
  });

  it('returns HTTP 400 on POST /api/tactical-decide when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await invokeHandler(handler, {
      method: 'POST',
      url: '/api/tactical-decide',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'gemini-4-hydrogen', systemPrompt: '', userMessage: 'test' }),
    });
    expect(res.status).toBe(400);
    const payload = JSON.parse(res.text) as { error?: string };
    expect(payload.error).toContain('GEMINI_API_KEY');
  });

  it('provides Gemini 4 fallback chain ending with gemini-4-live and no legacy 2.x models', () => {
    expect(getFallbackModels('gemini-4-carbon')).toEqual([
      'gemini-4-neon',
      'gemini-4-hydrogen',
      'gemini-4-live',
    ]);
    expect(getFallbackModels('gemini-4-hydrogen')).toEqual(['gemini-4-live']);
    expect(getFallbackModels('gemini-4-live')).toEqual([]);
  });

  it('uses low thinkingLevel in REAL_TIME and deeper thinkingLevel in TURN_BASED', () => {
    const rtCfg = buildModelGenerationConfig('gemini-4-carbon', 'REAL_TIME', 'sys');
    expect(rtCfg.thinkingConfig.thinkingLevel).toBe('low');
    expect(rtCfg.maxOutputTokens).toBe(1536);

    const tbCfg = buildModelGenerationConfig('gemini-4-carbon', 'TURN_BASED', 'sys');
    expect(tbCfg.thinkingConfig.thinkingLevel).toBe('high');
    expect(tbCfg.maxOutputTokens).toBe(4096);
  });
});
