import { Router } from 'express';
import type { Request, Response } from 'express';
import { getDb } from '../db/index.js';
import { hasProvider } from '../providers/index.js';

export const providersRouter = Router();

const providerCatalog = [
  { platform: 'google', label: 'Google Gemini' },
  { platform: 'groq', label: 'Groq' },
  { platform: 'openrouter', label: 'OpenRouter' },
  { platform: 'cloudflare', label: 'Cloudflare Workers AI' },
  { platform: 'github', label: 'GitHub Models' },
  { platform: 'cerebras', label: 'Cerebras' },
  { platform: 'sambanova', label: 'SambaNova' },
  { platform: 'mistral', label: 'Mistral' },
  { platform: 'cohere', label: 'Cohere' },
  { platform: 'zhipu', label: 'Z.ai' },
  { platform: 'openai', label: 'OpenAI' },
  { platform: 'anthropic', label: 'Anthropic' },
  { platform: 'xai', label: 'xAI (Grok)' },
  { platform: 'deepseek', label: 'DeepSeek' },
  { platform: 'moonshot', label: 'Moonshot (Kimi)' },
] as const;

providersRouter.get('/', (_req: Request, res: Response) => {
  const db = getDb();

  const modelStats = db.prepare(`
    SELECT platform, COUNT(*) as total_models,
      SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) as enabled_models
    FROM models
    GROUP BY platform
  `).all() as Array<{ platform: string; total_models: number; enabled_models: number }>;

  const keyStats = db.prepare(`
    SELECT platform,
      COUNT(*) as total_keys,
      SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) as enabled_keys,
      SUM(CASE WHEN status = 'healthy' THEN 1 ELSE 0 END) as healthy_keys,
      SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as error_keys,
      SUM(CASE WHEN status = 'invalid' THEN 1 ELSE 0 END) as invalid_keys,
      SUM(CASE WHEN status = 'rate_limited' THEN 1 ELSE 0 END) as rate_limited_keys
    FROM api_keys
    GROUP BY platform
  `).all() as Array<{
    platform: string;
    total_keys: number;
    enabled_keys: number;
    healthy_keys: number;
    error_keys: number;
    invalid_keys: number;
    rate_limited_keys: number;
  }>;

  const modelMap = new Map(modelStats.map((s) => [s.platform, s]));
  const keyMap = new Map(keyStats.map((s) => [s.platform, s]));

  const providers = providerCatalog.map((p) => {
    const models = modelMap.get(p.platform);
    const keys = keyMap.get(p.platform);
    return {
      platform: p.platform,
      label: p.label,
      adapterEnabled: hasProvider(p.platform as any),
      totalModels: models?.total_models ?? 0,
      enabledModels: models?.enabled_models ?? 0,
      totalKeys: keys?.total_keys ?? 0,
      enabledKeys: keys?.enabled_keys ?? 0,
      healthyKeys: keys?.healthy_keys ?? 0,
      errorKeys: keys?.error_keys ?? 0,
      invalidKeys: keys?.invalid_keys ?? 0,
      rateLimitedKeys: keys?.rate_limited_keys ?? 0,
    };
  });

  res.json({ providers });
});
