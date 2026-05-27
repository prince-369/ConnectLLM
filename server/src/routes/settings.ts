import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  getUnifiedApiKey, regenerateUnifiedKey,
  listUnifiedKeys, createUnifiedKey, updateUnifiedKey, deleteUnifiedKey,
} from '../db/index.js';

export const settingsRouter = Router();

// ── Legacy single-key endpoints (back-compat for existing UI) ────────────────

settingsRouter.get('/api-key', (_req: Request, res: Response) => {
  res.json({ apiKey: getUnifiedApiKey() });
});

settingsRouter.post('/api-key/regenerate', (_req: Request, res: Response) => {
  const newKey = regenerateUnifiedKey();
  res.json({ apiKey: newKey });
});

// ── Multi-key management (V14) ──────────────────────────────────────────────

settingsRouter.get('/api-keys', (_req: Request, res: Response) => {
  const keys = listUnifiedKeys().map(k => ({
    id: k.id,
    key: k.key,
    label: k.label,
    enabled: !!k.enabled,
    monthlyTokenBudget: k.monthly_token_budget,
    monthlyRequestBudget: k.monthly_request_budget,
    createdAt: k.created_at,
    lastUsedAt: k.last_used_at,
    isPrimary: k.id === 1,
  }));
  res.json({ keys });
});

settingsRouter.post('/api-keys', (req: Request, res: Response) => {
  const { label, monthlyTokens, monthlyRequests } = req.body ?? {};
  if (typeof label !== 'string' || !label.trim()) {
    res.status(400).json({ error: { message: 'label is required', type: 'invalid_request_error' } });
    return;
  }
  const opts: { monthlyTokens?: number; monthlyRequests?: number } = {};
  if (typeof monthlyTokens === 'number' && monthlyTokens > 0)   opts.monthlyTokens = monthlyTokens;
  if (typeof monthlyRequests === 'number' && monthlyRequests > 0) opts.monthlyRequests = monthlyRequests;
  const row = createUnifiedKey(label.trim().slice(0, 60), opts);
  res.json({
    id: row.id, key: row.key, label: row.label, enabled: !!row.enabled,
    monthlyTokenBudget: row.monthly_token_budget,
    monthlyRequestBudget: row.monthly_request_budget,
    createdAt: row.created_at, lastUsedAt: row.last_used_at, isPrimary: false,
  });
});

settingsRouter.patch('/api-keys/:id', (req: Request, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: { message: 'Invalid id', type: 'invalid_request_error' } });
    return;
  }
  const patch: Parameters<typeof updateUnifiedKey>[1] = {};
  if (typeof req.body?.label === 'string')         patch.label = req.body.label.slice(0, 60);
  if (typeof req.body?.enabled === 'boolean')      patch.enabled = req.body.enabled;
  if (req.body?.monthlyTokens === null || typeof req.body?.monthlyTokens === 'number')   patch.monthlyTokens = req.body.monthlyTokens;
  if (req.body?.monthlyRequests === null || typeof req.body?.monthlyRequests === 'number') patch.monthlyRequests = req.body.monthlyRequests;
  updateUnifiedKey(id, patch);
  res.json({ ok: true });
});

settingsRouter.delete('/api-keys/:id', (req: Request, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: { message: 'Invalid id', type: 'invalid_request_error' } });
    return;
  }
  if (id === 1) {
    res.status(400).json({ error: { message: 'Cannot delete the primary key. Use regenerate instead.', type: 'invalid_request_error' } });
    return;
  }
  deleteUnifiedKey(id);
  res.json({ ok: true });
});
