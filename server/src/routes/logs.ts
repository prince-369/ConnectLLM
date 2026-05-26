import { Router } from 'express';
import type { Request, Response } from 'express';
import { getDb } from '../db/index.js';

export const logsRouter = Router();

function getSinceTimestamp(range: string): string {
  const now = Date.now();
  switch (range) {
    case '24h':
      return new Date(now - 24 * 60 * 60 * 1000).toISOString();
    case '30d':
      return new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    case '7d':
    default:
      return new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  }
}

logsRouter.get('/', (req: Request, res: Response) => {
  const db = getDb();

  const range = String(req.query.range ?? '7d');
  const since = getSinceTimestamp(range);
  const status = req.query.status ? String(req.query.status) : null;
  const platform = req.query.platform ? String(req.query.platform) : null;
  const model = req.query.model ? String(req.query.model) : null;

  const limitRaw = Number(req.query.limit ?? 100);
  const offsetRaw = Number(req.query.offset ?? 0);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 500) : 100;
  const offset = Number.isFinite(offsetRaw) ? Math.max(Math.trunc(offsetRaw), 0) : 0;

  const whereParts = ['created_at >= ?'];
  const params: Array<string | number> = [since];

  if (status && (status === 'success' || status === 'error')) {
    whereParts.push('status = ?');
    params.push(status);
  }

  if (platform) {
    whereParts.push('platform = ?');
    params.push(platform);
  }

  if (model) {
    whereParts.push('model_id = ?');
    params.push(model);
  }

  const whereSql = whereParts.join(' AND ');

  const rows = db.prepare(`
    SELECT id, platform, model_id, status, input_tokens, output_tokens, latency_ms, error, created_at
    FROM requests
    WHERE ${whereSql}
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as any[];

  const total = db.prepare(`
    SELECT COUNT(*) as count
    FROM requests
    WHERE ${whereSql}
  `).get(...params) as { count: number };

  res.json({
    total: total.count,
    limit,
    offset,
    items: rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      modelId: r.model_id,
      status: r.status,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      latencyMs: r.latency_ms,
      error: r.error,
      createdAt: r.created_at,
    })),
  });
});

logsRouter.get('/stats', (req: Request, res: Response) => {
  const db = getDb();
  const range = String(req.query.range ?? '7d');
  const since = getSinceTimestamp(range);

  const summary = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as success_count,
      SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as error_count,
      AVG(latency_ms) as avg_latency
    FROM requests
    WHERE created_at >= ?
  `).get(since) as any;

  const byStatus = db.prepare(`
    SELECT status, COUNT(*) as count
    FROM requests
    WHERE created_at >= ?
    GROUP BY status
    ORDER BY count DESC
  `).all(since) as Array<{ status: string; count: number }>;

  res.json({
    total: summary.total ?? 0,
    successCount: summary.success_count ?? 0,
    errorCount: summary.error_count ?? 0,
    avgLatencyMs: Math.round(summary.avg_latency ?? 0),
    byStatus,
  });
});
