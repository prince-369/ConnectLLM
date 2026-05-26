# ProjectOverview.md

## 1. Introduction

ConnectLLM is an open-source, self-hosted proxy and routing layer for Large Language Models (LLMs). It acts as an intelligent intermediary between your applications and various AI providers, abstracting away provider-specific complexities and offering a unified OpenAI-compatible API endpoint.

**Why ConnectLLM Exists:**
The LLM ecosystem is rapidly evolving, with a multitude of providers (OpenAI, Anthropic, Google, Groq, Mistral, etc.) each offering unique models, pricing, and capabilities. Managing direct integrations with each provider can be complex, leading to:
*   **Vendor Lock-in:** Applications become tied to specific provider APIs.
*   **Operational Overhead:** Managing multiple API keys, rate limits, and provider-specific SDKs.
*   **Lack of Redundancy:** No automatic failover if a provider experiences downtime or rate limits.
*   **Suboptimal Routing:** Inability to dynamically choose the best model/provider for a given request based on real-time health, cost, or performance.

**Problems ConnectLLM Solves:**
*   **Unified API Access:** Presents a single, OpenAI-compatible `/v1/chat/completions` endpoint, allowing applications to integrate once and switch providers seamlessly.
*   **Multi-Provider Routing:** Intelligently routes requests to the most suitable available LLM provider based on configured priorities, dynamic health checks, and rate limit awareness.
*   **Cost Optimization & Reliability:** Implements features like dynamic fallback, load balancing, and rate limit management to ensure requests succeed and optimize usage across multiple providers.
*   **Centralized Control Plane:** Provides a responsive web dashboard for managing API keys, models, fallback configurations, and viewing analytics/logs.
*   **Developer Experience:** Simplifies LLM integration for developers, enabling quick experimentation and robust production deployments without direct provider SDK interactions.
*   **Security:** Encrypts API keys at rest and provides a unified API key for proxy access.

## 2. Core Architecture

ConnectLLM is structured as a client-server application with a clear separation of concerns, designed for flexibility, resilience, and scalability.

```mermaid
graph TD
    A[User/AI Agent (VS Code, Cursor, Continue)] -->|HTTP(S) /v1/chat/completions| B(ConnectLLM Backend Gateway)
    B --> C{Authentication & Request Validation}
    C --> D(Multi-Provider Router Service)
    D --> E(Rate Limit & Cooldown Service)
    D --> F(Provider Adapters)
    F --> G(AI Providers: OpenAI, Anthropic, Google, Groq, etc.)
    G -- Streaming / Non-Streaming Response --> F
    F --> E
    E --> D
    D -- Streaming / Non-Streaming Response --> C
    C --> B
    B --> A

    SubGraph Frontend Dashboard
        H[Admin User] -->|HTTP(S) /api/*| I(ConnectLLM Frontend UI - React)
        I --> J(ConnectLLM Backend API Endpoints)
        J --> K(Database - SQLite)
        J --> D
    End
```

### Frontend Architecture

The frontend is a modern Single Page Application (SPA) built with:
*   **React**: For building the user interface components.
*   **Vite**: A fast build tool that also serves the development server.
*   **Tailwind CSS**: A utility-first CSS framework for styling.
*   **shadcn/ui**: A collection of reusable UI components built with Tailwind CSS.
*   **Framer Motion**: For declarative animations and transitions, enhancing user experience.
*   **`react-router-dom`**: For client-side routing, managing navigation between different dashboard pages.
*   **`@tanstack/react-query`**: For server state management, caching, and synchronizing data with the backend APIs.

The frontend serves as the administrative console, providing:
*   **Dashboard**: Overview of system health, usage.
*   **Provider Management**: Adding, enabling/disabling LLM providers.
*   **API Key Management**: Storing and managing API keys for providers.
*   **Model Management**: Viewing and configuring available models.
*   **Fallback Chain**: Visualizing and ordering the model fallback sequence.
*   **Analytics**: Tracking request usage, latency, and costs.
*   **Playground**: An interactive chat interface for testing models and routing.
*   **Logs**: Viewing detailed request and error logs.
*   **Settings**: Application-level configurations.

### Backend Architecture

The backend is built with **Node.js** and **Express.js**, providing a robust and performant API gateway and routing service.

*   **Express.js**: The core web framework for handling HTTP requests.
*   **`cors` & `helmet`**: Middleware for security, managing Cross-Origin Resource Sharing (CORS) and setting various HTTP headers.
*   **`better-sqlite3`**: A synchronous SQLite wrapper, used for local data persistence.
*   **Environment Variables (`dotenv`)**: For configurable settings like `PORT` and `DASHBOARD_ORIGINS`.

**Key Backend Directories:**
*   `server/src/`: Contains all backend source code.
    *   `app.ts`: Initializes the Express app, configures middleware, and defines all API and proxy routes.
    *   `index.ts`: The main entry point for the server, handling database initialization and starting the Express application.
    *   `db/`: Database initialization (`initDb`) and schema management.
    *   `lib/`: Utility functions, notably `crypto.ts` for encryption.
    *   `middleware/`: Custom Express middleware, such as `errorHandler.ts`.
    *   `providers/`: Contains abstract `BaseProvider` and concrete implementations for various LLM platforms.
    *   `routes/`: Defines API endpoints for dashboard management (`/api/*`) and the core proxy route (`/v1/chat/completions`).
    *   `services/`: Core business logic, including `router.ts` (multi-provider routing) and `ratelimit.ts` (token/request rate limiting).

### API Gateway Architecture

The ConnectLLM backend acts as an API gateway, exposing two primary sets of endpoints:

1.  **Management API (`/api/*`)**:
    *   Used by the ConnectLLM frontend dashboard.
    *   Includes routes for `keys`, `models`, `fallback`, `analytics`, `health`, `settings`, `providers`, `logs`, and `fetch-url`.
    *   **CORS Policy**: Restricted to explicitly allowed dashboard origins (default `localhost:3000`, configurable via `DASHBOARD_ORIGINS` env var) to mitigate CSRF attacks.
    *   **Authentication**: Assumed to be accessed from a trusted dashboard context; specific authentication middleware for these routes might be inferred or handled by implicit session management or if the UI is self-authenticated.

2.  **OpenAI-Compatible Proxy API (`/v1/*`)**:
    *   The primary interface for AI agents, VS Code extensions, and other client applications.
    *   The main endpoint is `/v1/chat/completions`.
    *   **CORS Policy**: Open (`origin: true`) to allow requests from any origin (desktop apps, VS Code extensions, scripts), as authorization is handled by a Bearer token.
    *   **Authentication**: Requires a `Bearer connectllm-*` API key for every request. This unified key acts as the security boundary.

### Provider Adapter Architecture

The provider adapter architecture is designed for extensibility and consistency:

*   **`BaseProvider` (server/src/providers/base.ts)**: An abstract class that defines the common interface for all LLM providers. It requires concrete implementations for:
    *   `platform`: The unique identifier for the provider (e.g., 'openai', 'anthropic').
    *   `name`: A human-readable name for the provider.
    *   `chatCompletion`: For non-streaming requests.
    *   `streamChatCompletion`: For streaming (SSE) requests.
    *   `validateKey`: To verify the validity of a provider API key.
    *   Includes utility methods like `fetchWithTimeout` and `makeId`.

*   **Concrete Provider Implementations (e.g., server/src/providers/openai-compat.ts, server/src/providers/anthropic.ts)**:
    *   Each file implements the `BaseProvider` interface for a specific LLM platform or a group of compatible platforms.
    *   The `OpenAICompatProvider` is a generic adapter designed to work with any service exposing an OpenAI-like API (e.g., Groq, Cerebras, Mistral, OpenRouter, etc.), demonstrating the flexibility of this design.
    *   These adapters handle the translation between ConnectLLM's internal request format and the specific provider's API.
    *   They manage HTTP calls, error handling, and response parsing.

## 3. How Multi-Provider AI Routing Works

ConnectLLM's multi-provider AI routing is a sophisticated system designed for resilience, performance, and cost optimization. It's primarily managed by `server/src/routes/proxy.ts` (handling the request lifecycle, authentication, and retry loop) and `server/src/services/router.ts` (making the intelligent routing decisions).

### How Requests Are Routed

1.  **Initial Request**: A client sends a `POST` request to `/v1/chat/completions`.
2.  **Authentication**: The request is authenticated using a `Bearer connectllm-*` unified API key.
3.  **Request Validation**: The payload is validated against `chatCompletionSchema` (using `zod`).
4.  **Model Selection & Sticky Sessions**:
    *   Clients can request a specific `model` ID or use `auto`.
    *   If `auto` or no model is specified, ConnectLLM checks for **sticky sessions**. A `stickySessionMap` (an in-memory Map) tracks `(hash of first user message) -> model_db_id`. This ensures that multi-turn conversations continue with the same model to prevent hallucinations. Sessions have a 30-minute TTL (`STICKY_TTL_MS`).
    *   **Agent Request Detection**: The `isAgentRequest` function inspects system messages for keywords (e.g., `tool_use_instructions`, `agent mode`) to identify complex agent prompts. For agent requests, sticky sessions are *bypassed* to ensure routing always goes to the best available (highest-priority) model that can handle tool use.
    *   If a specific model is requested, it's looked up in the database. If it's disabled or not found, a 400 error is returned.
5.  **Token Estimation**: Input messages are heuristically tokenized (approximately 4 chars/token, images ~1000 tokens) to estimate `estimatedInputTokens`. This is crucial for pre-flight rate limit checks and context window validation.
6.  **Retry Loop (server/src/routes/proxy.ts)**:
    *   ConnectLLM wraps the core routing logic in a `for` loop with `MAX_RETRIES` (20 attempts).
    *   On a failure, if the error is `retryable` (e.g., 429, timeout, 500/503, context too large), the current provider/key combination is added to a `skipKeys` set, and the loop continues to try another model.
    *   This ensures resilience against transient provider issues.

### How Providers Are Selected (`routeRequest` in `server/src/services/router.ts`)

Inside the retry loop, `routeRequest` is called to find the next best model/key:

1.  **Fallback Chain Retrieval**: The `fallback_config` table (from SQLite) provides a base ordered list of `model_db_id` and their `priority`.
2.  **Dynamic Priority & Penalties**:
    *   The `rateLimitPenalties` Map (`model_db_id -> { count, lastHit, penalty }`) tracks models that have recently returned 429 errors.
    *   `recordRateLimitHit(modelDbId)`: Increments a model's `penalty` by `PENALTY_PER_429` (default 3), up to `MAX_PENALTY` (10).
    *   `recordSuccess(modelDbId)`: Decrements a model's penalty by 1.
    *   `getPenalty(modelDbId)`: Applies time-based decay (`DECAY_AMOUNT` (1) every `DECAY_INTERVAL_MS` (2 minutes)) to penalties.
    *   The `fallbackChain` is then sorted by `(base_priority + current_penalty)`, effectively demoting models that are currently struggling.
3.  **Preferred Model Prioritization**: If a `preferredModelDbId` (from sticky sessions) exists, it's moved to the very front of the sorted chain.
4.  **Model & Key Iteration**:
    *   The `routeRequest` function iterates through the dynamically sorted `fallbackChain`.
    *   For each model:
        *   It checks if the model is enabled.
        *   It verifies if the `estimatedTokens` exceed the model's `context_window` (with an 85% safety margin).
        *   It retrieves the appropriate `BaseProvider` implementation using `getProvider(platform)`.
        *   It fetches all *healthy and enabled* API keys for that model's platform from the `api_keys` table.
        *   **Round-Robin Key Selection**: It uses `roundRobinIndex` (an in-memory Map for `platform:modelId -> index`) to distribute requests across multiple keys for the same model/platform.
        *   **Key Health Checks**: For each key candidate, it performs several checks:
            *   Is the key in the `skipKeys` set (already failed in this request's retry loop)?
            *   Is the key currently `isOnCooldown` (from recent 429s)?
            *   Can the key handle the request based on its configured `RPM` (Requests Per Minute), `TPM` (Tokens Per Minute), `RPD` (Requests Per Day), and `TPD` (Tokens Per Day) limits? (`canMakeRequest` and `canUseTokens` from `ratelimit.ts`).
5.  **Key Decryption**: Once a suitable key is found, its encrypted content is decrypted using `decrypt` from `server/src/lib/crypto.ts`.
6.  **`RouteResult`**: A `RouteResult` object containing the `provider` instance, `modelId`, `apiKey`, etc., is returned.
7.  **Exhaustion**: If no suitable model/key combination can be found after trying all options, a 429 "All models exhausted" error is thrown.

### Health Checks

*   **Explicit Key Validation**: The `BaseProvider.validateKey` method (e.g., `OpenAICompatProvider.validateKey`) is called periodically for each API key (by `server/src/services/health.ts`).
    *   A 401/403 response marks a key as `invalid` in the database.
    *   Other network/transport errors (`ECONNREFUSED`, timeout) are logged but do not immediately disable the key, to avoid transient network issues from permanently disabling healthy keys.
*   **Dynamic Rate Limit Penalties**: The `recordRateLimitHit` and `recordSuccess` functions (described above) act as real-time, request-driven health signals, dynamically adjusting model priority.
*   **Cooldown System**: When a key returns a retryable error (e.g., 429), it is put on a `cooldown` for a specified duration (e.g., 120 seconds in `proxy.ts`). The `isOnCooldown` function (`server/src/services/ratelimit.ts`) prevents using this key until the cooldown expires.

## 4. API Key Management

ConnectLLM provides secure and centralized management of API keys for all integrated LLM providers.

### How API Keys Are Stored

*   **Encryption at Rest**: Provider API keys are stored encrypted in the `api_keys` table within the SQLite database.
*   **AES-256-GCM**: The encryption uses the Advanced Encryption Standard (AES) with 256-bit keys in Galois/Counter Mode (GCM). This provides both confidentiality and authenticity.
*   **Components**: Each encrypted key is stored along with its `iv` (Initialization Vector) and `auth_tag` (Authentication Tag), which are necessary for decryption and verifying data integrity.
*   **Encryption Key**: A master encryption key is generated at runtime (or loaded from `CONNECTLLM_ENCRYPTION_KEY` environment variable) and stored in memory. This key is used to encrypt and decrypt all provider API keys.
*   **`server/src/lib/crypto.ts`**: Contains the `encrypt` and `decrypt` functions using Node.js's built-in `crypto` module.

### Provider Separation

*   Each stored API key is explicitly associated with a `platform` (e.g., 'openai', 'anthropic') in the `api_keys` table.
*   This allows ConnectLLM to manage keys independently for different providers and route requests to keys specific to the chosen LLM platform.

### Unified API Key Generation

*   ConnectLLM generates a single, unified API key (a `connectllm-` prefixed UUID) for