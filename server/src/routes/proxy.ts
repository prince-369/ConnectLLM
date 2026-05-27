import crypto from 'crypto';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { ChatMessage } from '@ConnectLLM/shared/types.js';
import { routeRequest, recordRateLimitHit, recordSuccess, type RouteResult, type RoutingHints } from '../services/router.js';
import { recordRequest, recordTokens, setCooldown } from '../services/ratelimit.js';
import { getDb, isValidUnifiedKey, touchUnifiedKey } from '../db/index.js';

export const proxyRouter = Router();

// Virtual "auto" model. Clients like Hermes require a non-empty `model` field
// on every request, but ConnectLLM's whole point is to pick the model itself.
// Requesting this id means "let the router decide" — identical to omitting
// `model` entirely.
const AUTO_MODEL_ID = 'auto';

function isAutoModel(modelId: string | undefined): boolean {
  return modelId === AUTO_MODEL_ID;
}

// Constant-time string comparison for the unified API key. Plain `===` leaks
// length and per-character timing, which a network attacker could in principle
// use to recover the key one byte at a time.
function timingSafeStringEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  // Compare against a same-length buffer regardless of input length so the
  // comparison itself runs in constant time; the explicit length check at the
  // end is what actually decides equality when lengths differ.
  const compareA = a.length === b.length ? a : Buffer.alloc(b.length);
  return crypto.timingSafeEqual(compareA, b) && a.length === b.length;
}

// Sticky sessions: track which model served each "session"
// Key: hash of first user message → model_db_id
// This prevents model switching mid-conversation which causes hallucination
const stickySessionMap = new Map<string, { modelDbId: number; lastUsed: number }>();
const STICKY_TTL_MS = 30 * 60 * 1000; // 30 min session TTL

function getSessionKey(messages: ChatMessage[]): string {
  // Use the first user message as session identifier — clients like Hermes
  // re-send the full conversation each turn, so the first user message is
  // stable across turns. Hash the FULL message (not a 100-char slice) so
  // distinct conversations with identical openings don't collide.
  const firstUser = messages.find(m => m.role === 'user');
  if (!firstUser) return '';
  let textContent = '';
  if (typeof firstUser.content === 'string') {
    textContent = firstUser.content;
  } else if (Array.isArray(firstUser.content)) {
    textContent = firstUser.content
      .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
      .map(p => p.text)
      .join('');
  }
  if (!textContent) return '';
  const hash = crypto.createHash('sha1').update(textContent).digest('hex');
  return `${hash}:${messages.length > 2 ? 'multi' : 'single'}`;
}

function getStickyModel(messages: ChatMessage[]): number | undefined {
  // Only apply sticky for multi-turn (has assistant messages = continuation)
  const hasAssistant = messages.some(m => m.role === 'assistant');
  if (!hasAssistant) return undefined;

  const key = getSessionKey(messages);
  if (!key) return undefined;

  const entry = stickySessionMap.get(key);
  if (!entry) return undefined;

  if (Date.now() - entry.lastUsed > STICKY_TTL_MS) {
    stickySessionMap.delete(key);
    return undefined;
  }
  return entry.modelDbId;
}

function setStickyModel(messages: ChatMessage[], modelDbId: number) {
  const key = getSessionKey(messages);
  if (!key) return;
  stickySessionMap.set(key, { modelDbId, lastUsed: Date.now() });

  // Cleanup old entries
  if (stickySessionMap.size > 500) {
    const now = Date.now();
    for (const [k, v] of stickySessionMap) {
      if (now - v.lastUsed > STICKY_TTL_MS) stickySessionMap.delete(k);
    }
  }
}

// OpenAI-compatible /models endpoint (used by Hermes for metadata)
proxyRouter.get('/models', (_req: Request, res: Response) => {
  const db = getDb();
  const models = db.prepare('SELECT platform, model_id, display_name, context_window FROM models WHERE enabled = 1 ORDER BY intelligence_rank').all() as any[];
  res.json({
    object: 'list',
    data: [
      {
        id: AUTO_MODEL_ID,
        object: 'model',
        created: 0,
        owned_by: 'ConnectLLM',
        name: 'Auto (router picks the best available model)',
        context_window: null,
      },
      ...models.map(m => ({
        id: m.model_id,
        object: 'model',
        created: 0,
        owned_by: m.platform,
        name: m.display_name,
        context_window: m.context_window,
      })),
    ],
  });
});

const MAX_RETRIES = 20;

const toolCallSchema = z.object({
  id: z.string().min(1),
  type: z.literal('function'),
  function: z.object({
    name: z.string().min(1),
    arguments: z.string(),
  }),
  thought_signature: z.string().optional(),
});

const systemMessageSchema = z.object({
  role: z.literal('system'),
  content: z.string(),
  name: z.string().optional(),
});

const contentTextPartSchema = z.object({
  type: z.literal('text'),
  text: z.string(),
});

const contentImageUrlPartSchema = z.object({
  type: z.literal('image_url'),
  image_url: z.object({
    url: z.string(),
    detail: z.enum(['auto', 'low', 'high']).optional(),
  }),
});

const contentPartSchema = z.union([contentTextPartSchema, contentImageUrlPartSchema]);

const userMessageSchema = z.object({
  role: z.literal('user'),
  content: z.union([z.string(), z.array(contentPartSchema)]),
  name: z.string().optional(),
});

const assistantMessageSchema = z.object({
  role: z.literal('assistant'),
  content: z.string().nullable().optional(),
  name: z.string().optional(),
  tool_calls: z.array(toolCallSchema).optional(),
}).refine((msg) => {
  const hasContent = typeof msg.content === 'string' && msg.content.length > 0;
  const hasToolCalls = (msg.tool_calls?.length ?? 0) > 0;
  return hasContent || hasToolCalls;
}, {
  message: 'assistant messages must include non-empty content or tool_calls',
});

const toolMessageSchema = z.object({
  role: z.literal('tool'),
  content: z.string(),
  tool_call_id: z.string().min(1),
  name: z.string().optional(),
});

const toolDefinitionSchema = z.object({
  type: z.literal('function'),
  function: z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    parameters: z.record(z.string(), z.unknown()).optional(),
    strict: z.boolean().optional(),
  }),
});

const toolChoiceSchema = z.union([
  z.enum(['none', 'auto', 'required']),
  z.object({
    type: z.literal('function'),
    function: z.object({
      name: z.string().min(1),
    }),
  }),
]);

const chatCompletionSchema = z.object({
  messages: z.array(z.union([
    systemMessageSchema,
    userMessageSchema,
    assistantMessageSchema,
    toolMessageSchema,
  ])).min(1),
  model: z.string().optional(),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().positive().optional(),
  top_p: z.number().min(0).max(1).optional(),
  stream: z.boolean().optional(),
  tools: z.array(toolDefinitionSchema).optional(),
  tool_choice: toolChoiceSchema.optional(),
  parallel_tool_calls: z.boolean().optional(),
});

// Detect requests that carry agent/tool-use instructions in the system message.
// These requests need a high-capability model that reliably follows complex
// instruction formats — sticky sessions would pin them to whatever model served
// the last simple chat, which may be much weaker.
function isAgentRequest(messages: ChatMessage[]): boolean {
  const sys = messages.find(m => m.role === 'system');
  if (!sys || typeof sys.content !== 'string') return false;
  const c = sys.content;
  return c.includes('<tool_use_instructions>') || c.includes('TOOL_NAME:')
    || c.includes('BEGIN_ARG:') || c.includes('agent mode')
    || c.includes('<important_rules>') || c.includes('you are in agent');
}

// Detect coding intent across the conversation. Looks at system + last user
// message for code-related signals: keywords, language names, file extensions,
// fenced code blocks. This drives router preference toward coder-focused models.
const CODE_KEYWORDS = [
  'code', 'function', 'class ', 'refactor', 'debug', 'bug', 'compile',
  'typescript', 'javascript', 'python', 'rust', 'golang', 'java ',
  'react', 'next.js', 'express', 'django', 'flask', 'fastapi',
  'tsx', 'jsx', '.ts', '.js', '.py', '.rs', '.go', '.java', '.cpp', '.cs',
  '.html', '.css', '.sql', '.sh',
  'algorithm', 'data structure', 'unit test', 'pytest', 'jest', 'vitest',
  'docker', 'kubernetes', 'sql query', 'database schema',
  'implement', 'fix this', 'fix the', 'rewrite', 'optimize this',
];

function isCodeRequest(messages: ChatMessage[]): boolean {
  const lastUser = [...messages].reverse().find(m => m.role === 'user');
  const sys = messages.find(m => m.role === 'system');
  const collect = (m: ChatMessage | undefined): string => {
    if (!m) return '';
    if (typeof m.content === 'string') return m.content;
    if (Array.isArray(m.content)) {
      return m.content
        .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
        .map(p => p.text)
        .join(' ');
    }
    return '';
  };
  const text = (collect(sys) + ' ' + collect(lastUser)).toLowerCase();
  if (!text) return false;
  // Fenced code blocks are a strong signal.
  if (text.includes('```')) return true;
  let hits = 0;
  for (const kw of CODE_KEYWORDS) {
    if (text.includes(kw)) hits++;
    if (hits >= 2) return true;
  }
  return false;
}

function hasImageInputs(messages: ChatMessage[]): boolean {
  for (const m of messages) {
    if (m.role === 'user' && Array.isArray(m.content)) {
      if (m.content.some(p => p.type === 'image_url')) return true;
    }
  }
  return false;
}

function isContextTooLargeError(err: any): boolean {
  const msg = (err.message ?? '').toLowerCase();
  return msg.includes('413') || msg.includes('too large') || msg.includes('request body too large')
    || msg.includes('context_length_exceeded') || msg.includes('context length')
    || msg.includes('maximum context') || msg.includes('max tokens')
    || msg.includes('tokens exceed') || msg.includes('exceeds the limit')
    || msg.includes('input is too long') || msg.includes('reduce your prompt');
}

// Model is gone / no longer available at this provider — skip it and try the
// next one. Unlike rate limits, this isn't temporary so we use a long cooldown
// (1 hour) to avoid hammering a dead endpoint on every request.
function isModelUnavailableError(err: any): boolean {
  const msg = (err.message ?? '').toLowerCase();
  return msg.includes('404') || msg.includes('no longer available')
    || msg.includes('model not found') || msg.includes('does not exist')
    || msg.includes('deprecated') || msg.includes('has been removed')
    || msg.includes('no such model') || msg.includes('invalid model')
    || msg.includes('transitioned to a paid') || msg.includes('not supported');
}

function isEmptyResponseError(err: any): boolean {
  const msg = err.message ?? '';
  return msg.includes('empty response') || msg.includes('stalled');
}

function isRetryableError(err: any): boolean {
  const msg = (err.message ?? '').toLowerCase();
  return msg.includes('429') || msg.includes('rate limit') || msg.includes('too many requests')
    || msg.includes('quota') || msg.includes('resource_exhausted')
    || msg.includes('aborted') || msg.includes('timeout') || msg.includes('etimedout')
    || msg.includes('econnrefused') || msg.includes('econnreset')
    || msg.includes('503') || msg.includes('unavailable')
    || msg.includes('500') || msg.includes('internal server error')
    || isContextTooLargeError(err)
    || isModelUnavailableError(err)
    || isEmptyResponseError(err);
}

proxyRouter.post('/chat/completions', async (req: Request, res: Response) => {
  const start = Date.now();

  // Authenticate against the multi-key table. Any enabled key is accepted.
  // Loopback callers must authenticate too — browser pages on localhost are
  // not a reliable authorization boundary.
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  const keyRow = token ? isValidUnifiedKey(token) : null;
  if (!keyRow) {
    res.status(401).json({
      error: { message: 'Invalid API key', type: 'authentication_error' },
    });
    return;
  }
  // Record last-used so the dashboard can show per-key activity.
  touchUnifiedKey(keyRow.id);

  // Validate request
  const parsed = chatCompletionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        message: `Invalid request: ${parsed.error.errors.map(e => e.message).join(', ')}`,
        type: 'invalid_request_error',
      },
    });
    return;
  }

  const { model: requestedModel, temperature, max_tokens, top_p, stream, tools, tool_choice, parallel_tool_calls } = parsed.data;
  const messages: ChatMessage[] = parsed.data.messages.map((m): ChatMessage => {
    if (m.role === 'assistant') {
      return {
        role: 'assistant',
        content: m.content ?? null,
        ...(m.name ? { name: m.name } : {}),
        ...(m.tool_calls ? { tool_calls: m.tool_calls.map(tc => ({
          id: tc.id,
          type: tc.type,
          function: tc.function,
          thought_signature: tc.thought_signature,
        })) } : {}),
      };
    }

    if (m.role === 'tool') {
      return {
        role: 'tool',
        content: m.content,
        tool_call_id: m.tool_call_id,
        ...(m.name ? { name: m.name } : {}),
      };
    }

    return {
      role: m.role,
      content: m.content,
      ...(m.name ? { name: m.name } : {}),
    };
  });

  // Token estimation is intentionally a heuristic (~4 chars per token). Used
  // for routing decisions (skip a model whose budget is too small) and for
  // streaming bookkeeping where the provider doesn't echo a final usage count.
  // Non-streaming requests reconcile against the provider's real `usage` block
  // (see line ~340). Streaming will drift from real consumption — accepted
  // tradeoff because per-request usage isn't always returned mid-stream.
  // Image parts are estimated at ~1000 tokens each (OpenAI low-detail baseline).
  const estimatedInputTokens = messages.reduce((sum, m) => {
    if (typeof m.content === 'string') {
      return sum + Math.ceil(m.content.length / 4);
    }
    if (Array.isArray(m.content)) {
      const textTokens = m.content
        .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
        .reduce((s, p) => s + Math.ceil(p.text.length / 4), 0);
      const imageCount = m.content.filter(p => p.type === 'image_url').length;
      return sum + textTokens + imageCount * 1000;
    }
    return sum;
  }, 0);
  const estimatedTotal = estimatedInputTokens + (max_tokens ?? 1000);

  // Explicit `model` field pins routing. If the catalog has no enabled row
  // matching the requested id, return 400 — silently auto-routing to a
  // different model would be surprising to OpenAI-compatible clients.
  // Sticky-session is the fallback when no `model` field was sent at all,
  // but is skipped for agent requests so they always start from the best
  // available (highest-priority) model rather than whatever served the last
  // simple chat turn.
  const agentRequest = isAgentRequest(messages);
  let preferredModel: number | undefined;
  if (isAutoModel(requestedModel)) {
    // Explicit "auto" → behave exactly like an omitted model field.
    preferredModel = agentRequest ? undefined : getStickyModel(messages);
  } else if (requestedModel) {
    const db = getDb();
    const enabled = db.prepare('SELECT id FROM models WHERE model_id = ? AND enabled = 1').get(requestedModel) as { id: number } | undefined;
    if (enabled) {
      preferredModel = enabled.id;
    } else {
      const disabled = db.prepare('SELECT id FROM models WHERE model_id = ?').get(requestedModel) as { id: number } | undefined;
      const reason = disabled ? 'is disabled' : 'is not in the catalog';
      res.status(400).json({
        error: {
          message: `Model '${requestedModel}' ${reason}. Use 'auto' (or omit the 'model' field) to auto-route, or call /v1/models for the available list.`,
          type: 'invalid_request_error',
          code: 'model_not_found',
        },
      });
      return;
    }
  } else {
    preferredModel = agentRequest ? undefined : getStickyModel(messages);
  }

  // Build routing hints from request signals. The router uses these to bias
  // model selection toward coder-focused models for coding tasks, exclude
  // non-tool-capable models when the request needs tools, and exclude
  // non-vision models when images are attached.
  const hints: RoutingHints = {
    needsTools:  (tools && tools.length > 0) || agentRequest,
    preferCoder: isCodeRequest(messages),
    needsVision: hasImageInputs(messages),
  };

  if (agentRequest || hints.preferCoder || hints.needsVision) {
    const labels = [
      agentRequest && 'agent',
      hints.preferCoder && 'code-mode',
      hints.needsVision && 'vision',
      hints.needsTools && 'tools-required',
    ].filter(Boolean).join(', ');
    console.log(`[Proxy] Routing hints: ${labels} (~${estimatedTotal} tokens)`);
  }

  // Retry loop: on 429/rate limit, skip that model+key and try the next one
  const skipKeys = new Set<string>();
  let lastError: any = null;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    let route: RouteResult;
    try {
      route = routeRequest(estimatedTotal, skipKeys.size > 0 ? skipKeys : undefined, preferredModel, hints);
    } catch (err: any) {
      // No more models available
      if (lastError) {
        res.status(429).json({
          error: {
            message: `All models rate-limited. Last error: ${lastError.message}`,
            type: 'rate_limit_error',
          },
        });
      } else {
        res.status(err.status ?? 503).json({
          error: { message: err.message, type: 'routing_error' },
        });
      }
      return;
    }

    recordRequest(route.platform, route.modelId, route.keyId);

    try {
      if (stream) {
        // Headers are NOT sent until the first chunk with real content arrives.
        // This keeps the request retryable if the model returns nothing useful —
        // we can silently fall back to the next model before the client even knows
        // a request was made. Once real content starts flowing we flush the buffer
        // and stream the rest in real time as before.
        let totalOutputTokens = 0;
        let streamFlushed = false;
        let hasContent = false;
        const pendingLines: string[] = [];

        function flushHeaders() {
          if (!streamFlushed) {
            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            res.setHeader('X-Routed-Via', `${route.platform}/${route.modelId}`);
            if (attempt > 0) res.setHeader('X-Fallback-Attempts', String(attempt));
            streamFlushed = true;
            for (const line of pendingLines) res.write(line);
            pendingLines.length = 0;
          }
        }

        // Watchdog: if no meaningful chunk arrives within 20s while waiting for
        // the first content, abort and fall back to the next model. Once content
        // starts flowing, the watchdog is cleared and the stream runs to completion.
        const NO_CONTENT_TIMEOUT_MS = 20_000;
        let watchdog: NodeJS.Timeout | null = null;
        let timedOut = false;
        const abortController = new AbortController();
        watchdog = setTimeout(() => {
          if (!hasContent) {
            timedOut = true;
            abortController.abort();
          }
        }, NO_CONTENT_TIMEOUT_MS);

        try {
          const gen = route.provider.streamChatCompletion(
            route.apiKey, messages, route.modelId,
            { temperature, max_tokens, top_p, tools, tool_choice, parallel_tool_calls },
          );

          for await (const chunk of gen) {
            if (timedOut) break;
            const text = chunk.choices?.[0]?.delta?.content ?? '';
            const hasToolCalls = (chunk.choices?.[0]?.delta as any)?.tool_calls != null;

            if (text.length > 0 || hasToolCalls) {
              hasContent = true;
              if (watchdog) { clearTimeout(watchdog); watchdog = null; }
              flushHeaders();
            }

            totalOutputTokens += Math.ceil(text.length / 4);
            const line = `data: ${JSON.stringify(chunk)}\n\n`;
            if (streamFlushed) {
              res.write(line);
            } else {
              pendingLines.push(line);
            }
          }

          if (watchdog) { clearTimeout(watchdog); watchdog = null; }
          // Don't reference abortController directly — it's only here to keep
          // TypeScript from complaining if a provider adapter starts honoring it.
          void abortController;

          if (timedOut) {
            throw new Error(`Model stalled — no content within ${NO_CONTENT_TIMEOUT_MS / 1000}s`);
          }

          // If the model produced zero content and zero tool calls, treat this
          // as a soft failure and fall back to the next model. Headers have not
          // been sent yet so the client sees nothing — the fallback is seamless.
          if (!hasContent) {
            throw new Error(`Model returned an empty response (no content or tool calls)`);
          }

          if (!streamFlushed) flushHeaders();
          res.write('data: [DONE]\n\n');
          res.end();

          recordTokens(route.platform, route.modelId, route.keyId, estimatedInputTokens + totalOutputTokens);
          recordSuccess(route.modelDbId);
          setStickyModel(messages, route.modelDbId);
          logRequest(route.platform, route.modelId, 'success', estimatedInputTokens, totalOutputTokens, Date.now() - start, null);
          return;
        } catch (streamErr: any) {
          if (watchdog) { clearTimeout(watchdog); watchdog = null; }
          if (streamFlushed) {
            // Mid-stream error — finish the SSE response cleanly instead of leaving
            // the client hanging or letting Express's default handler take over.
            console.error(`[Proxy] Mid-stream error from ${route.displayName}:`, streamErr.message);
            const payload = { error: { message: `Provider error (${route.displayName}): stream interrupted`, type: 'stream_error' } };
            try { res.write(`data: ${JSON.stringify(payload)}\n\n`); } catch { /* socket gone */ }
            try { res.write('data: [DONE]\n\n'); res.end(); } catch { /* socket gone */ }
            logRequest(route.platform, route.modelId, 'error', estimatedInputTokens, totalOutputTokens, Date.now() - start, streamErr.message);
            return;
          }
          // Pre-stream or empty-response error — bubble to outer retry handler.
          throw streamErr;
        }
      } else {
        const result = await route.provider.chatCompletion(
          route.apiKey, messages, route.modelId,
          { temperature, max_tokens, top_p, tools, tool_choice, parallel_tool_calls },
        );

        // Non-streaming empty response — fall back just like an empty stream.
        const content = result.choices?.[0]?.message?.content;
        const toolCalls = result.choices?.[0]?.message?.tool_calls;
        if (!content && !toolCalls) {
          throw new Error(`Model returned an empty response (no content or tool calls)`);
        }

        const totalTokens = result.usage?.total_tokens ?? 0;
        recordTokens(route.platform, route.modelId, route.keyId, totalTokens);
        recordSuccess(route.modelDbId);
        setStickyModel(messages, route.modelDbId);

        res.setHeader('X-Routed-Via', `${route.platform}/${route.modelId}`);
        if (attempt > 0) res.setHeader('X-Fallback-Attempts', String(attempt));
        res.json(result);

        logRequest(
          route.platform, route.modelId, 'success',
          result.usage?.prompt_tokens ?? 0,
          result.usage?.completion_tokens ?? 0,
          Date.now() - start, null,
        );
        return;
      }
    } catch (err: any) {
      const latency = Date.now() - start;
      logRequest(route.platform, route.modelId, 'error', estimatedInputTokens, 0, latency, err.message);

      if (isRetryableError(err)) {
        const skipId = `${route.platform}:${route.modelId}:${route.keyId}`;
        skipKeys.add(skipId);
        if (isContextTooLargeError(err)) {
          // Model can't handle this request size but is otherwise healthy —
          // skip it for this request only, no cooldown, no rate-limit counter.
          console.log(`[Proxy] ${route.displayName} context too large, trying next model (attempt ${attempt + 1}/${MAX_RETRIES})`);
        } else if (isEmptyResponseError(err)) {
          // Model returned zero content — skip it for this request with a short
          // cooldown so it can recover, but don't count it as a rate-limit hit.
          setCooldown(route.platform, route.modelId, route.keyId, 30_000);
          console.log(`[Proxy] ${route.displayName} returned empty response, trying next model (attempt ${attempt + 1}/${MAX_RETRIES})`);
        } else if (isModelUnavailableError(err)) {
          // Model is gone / paywalled — auto-disable it in the fallback chain so
          // it is never selected again without needing a server restart or manual
          // intervention. The model row stays in the catalog so the operator can
          // re-enable it if the situation changes.
          try {
            getDb().prepare(
              'UPDATE fallback_config SET enabled = 0 WHERE model_db_id = ?'
            ).run(route.modelDbId);
          } catch { /* non-fatal — cooldown is the safety net */ }
          setCooldown(route.platform, route.modelId, route.keyId, 24 * 60 * 60_000);
          console.warn(`[Proxy] ⚠ Auto-disabled ${route.displayName} in fallback chain (model unavailable/paywalled): ${err.message.slice(0, 100)}`);
        } else {
          setCooldown(route.platform, route.modelId, route.keyId, 120_000);
          recordRateLimitHit(route.modelDbId);
          console.log(`[Proxy] ${err.message.slice(0, 60)} from ${route.displayName}, falling back (attempt ${attempt + 1}/${MAX_RETRIES})`);
        }
        lastError = err;
        continue;
      }

      // Non-retryable error (auth, 4xx, etc.): don't retry
      res.status(502).json({
        error: {
          message: `Provider error (${route.displayName}): ${err.message}`,
          type: 'provider_error',
        },
      });
      return;
    }
  }

  // Exhausted all retries
  const allContextErrors = lastError && isContextTooLargeError(lastError);
  res.status(429).json({
    error: {
      message: allContextErrors
        ? `No model could handle the request size after ${MAX_RETRIES} attempts. Last: ${lastError?.message}`
        : `All models rate-limited after ${MAX_RETRIES} attempts. Last: ${lastError?.message}`,
      type: allContextErrors ? 'context_length_error' : 'rate_limit_error',
    },
  });
});

function logRequest(
  platform: string,
  modelId: string,
  status: string,
  inputTokens: number,
  outputTokens: number,
  latencyMs: number,
  error: string | null,
) {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO requests (platform, model_id, status, input_tokens, output_tokens, latency_ms, error)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(platform, modelId, status, inputTokens, outputTokens, latencyMs, error);
  } catch (e) {
    console.error('Failed to log request:', e);
  }
}
