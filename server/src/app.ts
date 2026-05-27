import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';
import { keysRouter } from './routes/keys.js';
import { modelsRouter } from './routes/models.js';
import { proxyRouter } from './routes/proxy.js';
import { embeddingsRouter } from './routes/embeddings.js';
import { fallbackRouter } from './routes/fallback.js';
import { analyticsRouter } from './routes/analytics.js';
import { healthRouter } from './routes/health.js';
import { settingsRouter } from './routes/settings.js';
import { providersRouter } from './routes/providers.js';
import { logsRouter } from './routes/logs.js';
import { fetchUrlRouter } from './routes/fetchUrl.js';
import { errorHandler } from './middleware/errorHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_DASHBOARD_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://[::1]:3000',
];

function getAllowedCorsOrigins() {
  const configuredOrigins = (process.env.DASHBOARD_ORIGINS ?? '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);

  return new Set([...DEFAULT_DASHBOARD_ORIGINS, ...configuredOrigins]);
}

export function createApp() {
  const app = express();
  const allowedCorsOrigins = getAllowedCorsOrigins();

  // CSP intentionally disabled — the SPA bundles inline styles and the OG
  // image is loaded from the same origin; enabling helmet's default CSP
  // breaks the React build's hashed-asset loader. HSTS off because this is
  // a single-user local proxy, served over HTTP on localhost. Both should
  // stay disabled unless someone serves the proxy over HTTPS publicly
  // (which is also not a supported deployment — see README).
  app.use(helmet({ contentSecurityPolicy: false, hsts: false }));

  // The OpenAI-compatible proxy (/v1/*) is authenticated via Bearer token and
  // must accept requests from any origin (VS Code extensions, desktop apps,
  // scripts, etc.). Management API routes (/api/*) restrict to the dashboard
  // origins to reduce the CSRF attack surface.
  const proxyCors = cors({ origin: true });
  const dashboardCors = cors({
    origin(origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) {
      callback(null, !origin || allowedCorsOrigins.has(origin));
    },
  });

  app.use(express.json({ limit: '20mb' }));

  // API routes
  app.use('/api/keys', dashboardCors, keysRouter);
  app.use('/api/models', dashboardCors, modelsRouter);
  app.use('/api/fallback', dashboardCors, fallbackRouter);
  app.use('/api/analytics', dashboardCors, analyticsRouter);
  app.use('/api/health', dashboardCors, healthRouter);
  app.use('/api/settings', dashboardCors, settingsRouter);
  app.use('/api/providers', dashboardCors, providersRouter);
  app.use('/api/logs', dashboardCors, logsRouter);
  app.use('/api/fetch-url', dashboardCors, fetchUrlRouter);

  // OpenAI-compatible proxy — open CORS since Bearer-token auth is the boundary.
  // The explicit OPTIONS handler is required for cross-origin preflight (e.g.
  // VS Code webview, desktop apps, or third-party clients sending Authorization).
  app.options('/v1/*path', proxyCors);
  app.use('/v1', proxyCors, embeddingsRouter);  // /v1/embeddings
  app.use('/v1', proxyCors, proxyRouter);       // /v1/chat/completions, /v1/models

  // Health check (dashboard-only — same origin restriction as other /api routes)
  app.get('/api/ping', dashboardCors, (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Error handler (for API routes)
  app.use(errorHandler);

  // Serve client static files (after API error handler)
  const clientDist = path.resolve(__dirname, '../../client/dist');
  app.use(express.static(clientDist));
  // SPA fallback — serve index.html for non-API routes
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/v1/')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });

  return app;
}
