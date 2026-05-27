import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { getDb, isValidUnifiedKey, touchUnifiedKey } from '../db/index.js';
import { decrypt } from '../lib/crypto.js';

export const embeddingsRouter = Router();

const embeddingsSchema = z.object({
  input: z.union([z.string(), z.array(z.string()), z.array(z.number()), z.array(z.array(z.number()))]),
  model: z.string().optional(),
  encoding_format: z.enum(['float', 'base64']).optional(),
  dimensions: z.number().int().positive().optional(),
  user: z.string().optional(),
});

interface EmbeddingsProvider {
  platform: string;
  baseUrl: string;
  defaultModel: string;
  extraHeaders?: Record<string, string>;
}

// Each provider supports a different default embedding model. The router picks
// the first provider whose API key is configured and enabled.
const EMBEDDING_PROVIDERS: EmbeddingsProvider[] = [
  { platform: 'openai',     baseUrl: 'https://api.openai.com/v1',                     defaultModel: 'text-embedding-3-small' },
  { platform: 'cohere',     baseUrl: 'https://api.cohere.ai/compatibility/v1',        defaultModel: 'embed-multilingual-v3.0' },
  { platform: 'mistral',    baseUrl: 'https://api.mistral.ai/v1',                     defaultModel: 'mistral-embed' },
  { platform: 'google',     baseUrl: 'https://generativelanguage.googleapis.com/v1beta', defaultModel: 'text-embedding-004' },
  { platform: 'cloudflare', baseUrl: 'https://api.cloudflare.com/client/v4',          defaultModel: '@cf/baai/bge-large-en-v1.5' },
  { platform: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1',                  defaultModel: 'openai/text-embedding-3-small',
    extraHeaders: { 'HTTP-Referer': 'http://localhost:5000', 'X-Title': 'ConnectLLM' } },
];

interface KeyRow {
  id: number;
  encrypted_key: string;
  iv: string;
  auth_tag: string;
}

function getProviderKey(platform: string): string | null {
  const db = getDb();
  const row = db.prepare(
    `SELECT id, encrypted_key, iv, auth_tag FROM api_keys
      WHERE platform = ? AND enabled = 1 AND status != 'invalid'
      LIMIT 1`
  ).get(platform) as KeyRow | undefined;
  if (!row) return null;
  return decrypt(row.encrypted_key, row.iv, row.auth_tag);
}

embeddingsRouter.post('/embeddings', async (req: Request, res: Response) => {
  // Same auth model as /chat/completions
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  const keyRow = token ? isValidUnifiedKey(token) : null;
  if (!keyRow) {
    res.status(401).json({ error: { message: 'Invalid API key', type: 'authentication_error' } });
    return;
  }
  touchUnifiedKey(keyRow.id);

  const parsed = embeddingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        message: `Invalid request: ${parsed.error.errors.map(e => e.message).join(', ')}`,
        type: 'invalid_request_error',
      },
    });
    return;
  }

  const { input, model, dimensions, encoding_format } = parsed.data;

  // Try each provider in order until one succeeds.
  const errors: string[] = [];
  for (const provider of EMBEDDING_PROVIDERS) {
    const apiKey = getProviderKey(provider.platform);
    if (!apiKey) continue;

    // Cloudflare needs account_id:token format which we can't unify here yet —
    // skip it for now if the key isn't a plain bearer.
    if (provider.platform === 'cloudflare' && apiKey.includes(':')) continue;

    const useModel = model && !['auto', 'default'].includes(model) ? model : provider.defaultModel;

    try {
      const body: Record<string, unknown> = { input, model: useModel };
      if (dimensions) body.dimensions = dimensions;
      if (encoding_format) body.encoding_format = encoding_format;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      const upstream = await fetch(`${provider.baseUrl}/embeddings`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...(provider.extraHeaders ?? {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      }).finally(() => clearTimeout(timeout));

      if (!upstream.ok) {
        const text = await upstream.text();
        errors.push(`${provider.platform}: ${upstream.status} ${text.slice(0, 100)}`);
        continue;
      }

      const result = await upstream.json();
      res.setHeader('X-Routed-Via', `${provider.platform}/${useModel}`);
      res.json(result);
      return;
    } catch (err: any) {
      errors.push(`${provider.platform}: ${err.message?.slice(0, 100)}`);
      continue;
    }
  }

  res.status(503).json({
    error: {
      message: `No embeddings provider available. Tried: ${errors.join(' | ') || 'none configured'}`,
      type: 'routing_error',
    },
  });
});
