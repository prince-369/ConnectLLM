# ConnectLLM

ConnectLLM is a self-hosted OpenAI-compatible AI routing platform that aggregates multiple free LLM providers behind one API key and one endpoint.

It is built as a production-ready TypeScript monorepo with:
- multi-provider adapter architecture
- smart request router with retries/fallback/cooldown/sticky sessions
- AES-256-GCM encrypted provider key storage
- SQLite-backed analytics and request logs
- modern responsive admin dashboard (React + Vite + Tailwind + shadcn + Framer Motion)

## What You Get

### Unified OpenAI-Compatible API
- POST /v1/chat/completions
- GET /v1/models
- SSE streaming support
- OpenAI-style tool calling support (`tools`, `tool_choice`, `tool_calls`)

### Supported Providers
- Google Gemini
- Groq
- OpenRouter
- Cloudflare Workers AI
- GitHub Models
- Cerebras
- SambaNova
- Mistral
- Cohere
- Z.ai
- OpenAI (for proxying or fallback)
- Claude
- DeepSeek
- Nvidia Nim
- Grok


### Router Intelligence
- auto provider/model selection
- fallback chain with priority ordering
- retry logic for retryable upstream failures
- cooldown tracking on rate-limited keys
- sticky session preference for multi-turn chats
- per-key balancing and skip-on-failure behavior

### Rate Limit Tracking
- RPM
- TPM
- RPD
- TPD

### Security
- unified gateway key format: `ConnectLLM-...`
- provider API keys encrypted at rest with AES-256-GCM

### Admin Dashboard Pages
- Overview
- Providers
- API Keys
- Models
- Fallback Chain
- Analytics
- Playground
- Logs
- Settings

## Monorepo Structure

```
ConnectLLM/
  client/      # React + Vite dashboard
  server/      # Express API/router backend
  shared/      # Shared TS types
  docs/        # Static docs assets
```

## Quick Start

## 1) Prerequisites
- Node.js 20+
- npm 10+

## 2) Environment Setup
Create `.env` from `.env.example`:

```bash
cp .env.example .env
```

Generate a 32-byte encryption key and put it into `ENCRYPTION_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 3) Install + Run
From the `ConnectLLM` directory:

```bash
npm install
npm run dev
```

This starts:
- server on `http://localhost:5000`
- client on `http://localhost:3000`

## 4) Production Build

```bash
npm run build
npm run start -w server
```

## API Usage

Use your unified key from the dashboard settings/API keys page:

```bash
curl http://localhost:5000/v1/chat/completions \
  -H "Authorization: Bearer ConnectLLM-your-key" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "auto",
    "messages": [{"role": "user", "content": "Hello from ConnectLLM"}]
  }'
```

## Scripts

From repository root:
- `npm run dev` - run client + server in development
- `npm run build` - build server + client
- `npm run test` - run test suites

Workspace-specific:
- `npm run dev -w server`
- `npm run dev -w client`
- `npm run build -w server`
- `npm run build -w client`

## Notes
- Dashboard and API share the same backend in production mode.
- The API is designed for local/self-hosted usage.
- Streaming and tool calls are normalized through provider adapters where needed.
