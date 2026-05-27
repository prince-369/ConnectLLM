import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Book, Copy, Check, ChevronDown, Rocket, KeyRound, Network,
  Code2, Bot, BrainCircuit, GitCompareArrows, Server, Wrench,
  AlertTriangle, ExternalLink, Terminal as TerminalIcon, Sparkles,
} from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { apiFetch } from '@/lib/api'

interface CodeBlockProps {
  language?: string
  filename?: string
  children: string
}

function CodeBlock({ language = 'bash', filename, children }: CodeBlockProps) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(children)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="rounded-xl border border-white/8 bg-black/40 overflow-hidden my-3">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/7 bg-white/2">
        <div className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-rose-400/40" />
          <span className="size-2 rounded-full bg-amber-400/40" />
          <span className="size-2 rounded-full bg-emerald-400/40" />
          <span className="ml-2 text-[10px] font-mono text-slate-500">{filename ?? language}</span>
        </div>
        <button
          onClick={copy}
          className="text-slate-500 hover:text-cyan-300 transition-colors flex items-center gap-1 text-[11px]"
        >
          {copied ? <Check size={11} /> : <Copy size={11} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3 text-xs font-mono leading-relaxed text-slate-300 overflow-x-auto whitespace-pre">{children}</pre>
    </div>
  )
}

interface SectionProps {
  id: string
  title: string
  icon: React.ComponentType<{ className?: string }>
  defaultOpen?: boolean
  children: ReactNode
}

function Section({ id, title, icon: Icon, defaultOpen = false, children }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section id={id} className="glow-card rounded-2xl overflow-hidden scroll-mt-4">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-5 py-4 border-b border-white/7 hover:bg-white/3 transition-colors text-left"
      >
        <div className="rounded-xl p-2 metric-icon-cyan shrink-0">
          <Icon className="size-4" />
        </div>
        <h2 className="flex-1 text-sm font-semibold text-slate-200">{title}</h2>
        <ChevronDown className={`size-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
          >
            <div className="p-5 text-sm text-slate-400 leading-relaxed space-y-3">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

function Endpoint({ method, path, description }: { method: string; path: string; description: string }) {
  const colors: Record<string, string> = {
    GET:    'bg-emerald-400/15 text-emerald-300 border-emerald-400/20',
    POST:   'bg-cyan-400/15    text-cyan-300    border-cyan-400/20',
    PATCH:  'bg-amber-400/15   text-amber-300   border-amber-400/20',
    DELETE: 'bg-rose-400/15    text-rose-300    border-rose-400/20',
  }
  return (
    <div className="flex items-start gap-3 py-2 border-b border-white/6 last:border-0">
      <span className={`shrink-0 inline-flex items-center justify-center min-w-14 rounded-md px-2 py-0.5 text-[10px] font-bold font-mono border ${colors[method] ?? 'bg-slate-500/15 text-slate-300'}`}>
        {method}
      </span>
      <code className="text-xs font-mono text-cyan-300/80 shrink-0">{path}</code>
      <span className="text-xs text-slate-500 ml-auto text-right max-w-md">{description}</span>
    </div>
  )
}

function Callout({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'tip'; children: ReactNode }) {
  const tones: Record<string, string> = {
    info: 'border-cyan-400/20 bg-cyan-400/5 text-cyan-100/80',
    warn: 'border-amber-400/20 bg-amber-400/5 text-amber-100/80',
    tip:  'border-violet-400/20 bg-violet-400/5 text-violet-100/80',
  }
  return (
    <div className={`rounded-xl border px-4 py-3 text-xs ${tones[tone]}`}>
      {children}
    </div>
  )
}

const TOC = [
  { id: 'quick-start',  label: 'Quick Start',          icon: Rocket },
  { id: 'auth',         label: 'Auth & API Keys',      icon: KeyRound },
  { id: 'endpoints',    label: 'API Endpoints',        icon: Server },
  { id: 'sdk',          label: 'SDK Examples',         icon: Code2 },
  { id: 'cline',        label: 'Cline (VS Code)',      icon: Bot },
  { id: 'continue',     label: 'Continue (VS Code)',   icon: Bot },
  { id: 'cursor',       label: 'Cursor IDE',           icon: Bot },
  { id: 'zed',          label: 'Zed Editor',           icon: Bot },
  { id: 'jetbrains',    label: 'JetBrains IDEs',       icon: Bot },
  { id: 'providers',    label: 'Provider Setup',       icon: Network },
  { id: 'skills',       label: 'Using Skills',         icon: BrainCircuit },
  { id: 'compare',      label: 'Compare Models',       icon: GitCompareArrows },
  { id: 'troubleshoot', label: 'Troubleshooting',      icon: Wrench },
]

export default function DocsPage() {
  const { data: keyData } = useQuery<{ apiKey: string }>({
    queryKey: ['settings', 'api-key'],
    queryFn: () => apiFetch('/api/settings/api-key'),
  })
  const baseUrl = `${window.location.origin}/v1`
  const sampleKey = keyData?.apiKey ?? 'ConnectLLM-your-key-here'

  function scrollTo(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documentation"
        description="Complete setup guide, API reference, and IDE integration for ConnectLLM."
      />

      {/* Hero card */}
      <section className="glow-card rounded-2xl p-6 border-cyan-400/15">
        <div className="flex items-start gap-4">
          <div className="rounded-2xl p-3 metric-icon-cyan shrink-0">
            <Book className="size-5" />
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-semibold gradient-text mb-1">Welcome to ConnectLLM</h2>
            <p className="text-sm text-slate-400 leading-relaxed mb-3">
              A self-hosted, OpenAI-compatible AI routing gateway. Aggregate 16+ free LLM providers behind one API key,
              with smart fallback, rate-limit tracking, agent-aware routing, and IDE integration for Cline, Continue, Cursor, and more.
            </p>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="px-2 py-1 rounded-md bg-cyan-400/10 text-cyan-300 border border-cyan-400/15 font-mono">
                Base URL: {baseUrl}
              </span>
              <span className="px-2 py-1 rounded-md bg-violet-400/10 text-violet-300 border border-violet-400/15">
                OpenAI-compatible
              </span>
              <span className="px-2 py-1 rounded-md bg-emerald-400/10 text-emerald-300 border border-emerald-400/15">
                Streaming + Tool calls
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Table of contents */}
      <section className="glow-card rounded-2xl p-5">
        <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 font-medium mb-3">On this page</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {TOC.map(item => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                onClick={() => scrollTo(item.id)}
                className="flex items-center gap-2 rounded-lg border border-white/8 px-3 py-2 text-xs text-slate-400 hover:border-cyan-400/25 hover:text-cyan-300 transition-colors text-left"
              >
                <Icon className="size-3 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* ── Quick Start ─────────────────────────────────────────────────── */}
      <Section id="quick-start" title="Quick Start" icon={Rocket} defaultOpen>
        <p>Get ConnectLLM running locally in under 5 minutes.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">1. Prerequisites</h3>
        <ul className="list-disc list-inside text-xs space-y-0.5 pl-2">
          <li>Node.js 20 or later</li>
          <li>npm 10 or later</li>
        </ul>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">2. Clone & install</h3>
        <CodeBlock language="bash">{`git clone https://github.com/your-org/ConnectLLM.git
cd ConnectLLM
npm install`}</CodeBlock>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">3. Configure environment</h3>
        <p className="text-xs">Generate a 32-byte encryption key (needed to store provider API keys at rest):</p>
        <CodeBlock language="bash">{`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`}</CodeBlock>
        <p className="text-xs">Copy <code className="font-mono text-cyan-400/80">.env.example</code> to <code className="font-mono text-cyan-400/80">.env</code> and paste the key:</p>
        <CodeBlock language="bash" filename=".env">{`ENCRYPTION_KEY=<your-32-byte-hex-key>
PORT=5000`}</CodeBlock>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">4. Run</h3>
        <CodeBlock language="bash">{`npm run dev`}</CodeBlock>
        <p className="text-xs">Server: <code className="font-mono text-cyan-400/80">http://localhost:5000</code> · Dashboard: <code className="font-mono text-cyan-400/80">http://localhost:3000</code></p>

        <Callout tone="tip">
          <strong>Production build:</strong> <code className="font-mono">npm run build && npm run start</code> serves the dashboard from the same Express server as the API.
        </Callout>
      </Section>

      {/* ── Auth ────────────────────────────────────────────────────────── */}
      <Section id="auth" title="Authentication & API Keys" icon={KeyRound}>
        <p>ConnectLLM uses a two-layer key model:</p>
        <ul className="list-disc list-inside text-xs space-y-1 pl-2">
          <li><strong className="text-cyan-300">Unified Gateway Keys</strong> (format <code className="font-mono text-cyan-400/80">ConnectLLM-…</code>) authenticate <em>your apps</em> against ConnectLLM.</li>
          <li><strong className="text-violet-300">Provider Keys</strong> (OpenAI, Groq, Google, etc.) are stored encrypted at rest and used by ConnectLLM to call upstream APIs.</li>
        </ul>

        <Callout tone="info">
          <strong>Your unified key:</strong> Visit <a href="/settings" className="text-cyan-400 underline">Settings</a> to view/regenerate, or <a href="/keys" className="text-cyan-400 underline">API Keys</a> to manage multiple labeled keys for different projects.
        </Callout>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Using your unified key</h3>
        <CodeBlock language="bash">{`curl ${baseUrl}/chat/completions \\
  -H "Authorization: Bearer ${sampleKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "auto",
    "messages": [{"role": "user", "content": "Hello!"}]
  }'`}</CodeBlock>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Multi-key support</h3>
        <p className="text-xs">Create separate keys per project (e.g. "Cline IDE", "ProjectX backend") via <a href="/keys" className="text-cyan-400 underline">Keys page</a> or the management API. Each key can have its own monthly token/request budget.</p>
      </Section>

      {/* ── Endpoints ──────────────────────────────────────────────────── */}
      <Section id="endpoints" title="API Endpoints" icon={Server}>
        <h3 className="text-slate-200 font-semibold text-sm mb-2">OpenAI-Compatible Proxy <span className="text-[10px] font-normal text-slate-500">(authenticated with unified key)</span></h3>
        <div className="rounded-xl border border-white/8 bg-black/20 px-4 py-1 mb-4">
          <Endpoint method="POST" path="/v1/chat/completions"    description="Chat completion with auto-routing, streaming, tool calls" />
          <Endpoint method="GET"  path="/v1/models"              description="List available models (returns 'auto' + all enabled)" />
          <Endpoint method="POST" path="/v1/embeddings"          description="Generate embeddings (OpenAI/Cohere/Mistral/Google/OR fallback)" />
        </div>

        <h3 className="text-slate-200 font-semibold text-sm mb-2">Management API <span className="text-[10px] font-normal text-slate-500">(dashboard origin only)</span></h3>
        <div className="rounded-xl border border-white/8 bg-black/20 px-4 py-1 mb-4">
          <Endpoint method="GET"    path="/api/settings/api-key"          description="Get the primary unified key" />
          <Endpoint method="POST"   path="/api/settings/api-key/regenerate" description="Regenerate the primary key" />
          <Endpoint method="GET"    path="/api/settings/api-keys"         description="List all unified keys (multi-key)" />
          <Endpoint method="POST"   path="/api/settings/api-keys"         description="Create a new unified key with label and budgets" />
          <Endpoint method="PATCH"  path="/api/settings/api-keys/:id"     description="Update a unified key (label, enabled, budgets)" />
          <Endpoint method="DELETE" path="/api/settings/api-keys/:id"     description="Delete a non-primary unified key" />
          <Endpoint method="GET"    path="/api/keys"                      description="List provider API keys (encrypted at rest)" />
          <Endpoint method="POST"   path="/api/keys"                      description="Add a provider key (platform + token)" />
          <Endpoint method="DELETE" path="/api/keys/:id"                  description="Remove a provider key" />
          <Endpoint method="GET"    path="/api/keys/:id/reveal"           description="Reveal a provider key (admin only)" />
          <Endpoint method="POST"   path="/api/health/check-all"          description="Validate all configured provider keys" />
          <Endpoint method="POST"   path="/api/health/check/:id"          description="Validate one provider key" />
          <Endpoint method="GET"    path="/api/models"                    description="List models in the catalog with rate limits + capabilities" />
          <Endpoint method="GET"    path="/api/fallback"                  description="Get the fallback chain order + per-model state" />
          <Endpoint method="PUT"    path="/api/fallback"                  description="Save reordered fallback chain" />
          <Endpoint method="POST"   path="/api/fallback/sort/:preset"     description="Sort by 'intelligence', 'speed', or 'budget'" />
          <Endpoint method="GET"    path="/api/fallback/token-usage"      description="Monthly token budget remaining per model" />
          <Endpoint method="GET"    path="/api/analytics/summary"         description="Aggregate stats (range: 24h/7d/30d)" />
          <Endpoint method="GET"    path="/api/analytics/by-model"        description="Per-model breakdown" />
          <Endpoint method="GET"    path="/api/analytics/by-platform"     description="Per-platform breakdown" />
          <Endpoint method="GET"    path="/api/analytics/timeline"        description="Time-series request volume + success/error split" />
          <Endpoint method="GET"    path="/api/analytics/error-distribution" description="Errors grouped by category (429, auth, timeout, etc.)" />
          <Endpoint method="GET"    path="/api/analytics/errors"          description="Recent 50 errors with full message" />
          <Endpoint method="GET"    path="/api/logs"                      description="Paginated request log (filters: range, status, platform)" />
          <Endpoint method="GET"    path="/api/logs/stats"                description="Log summary stats" />
          <Endpoint method="GET"    path="/api/providers"                 description="List all supported provider platforms" />
          <Endpoint method="POST"   path="/api/fetch-url"                 description="Fetch and extract text from a URL (for chat context)" />
          <Endpoint method="GET"    path="/api/ping"                      description="Health check (returns timestamp)" />
        </div>

        <h3 className="text-slate-200 font-semibold text-sm mb-2">Special model IDs</h3>
        <ul className="list-disc list-inside text-xs space-y-0.5 pl-2">
          <li><code className="font-mono text-cyan-400/80">auto</code> — router picks the best model based on intelligence, rate limits, and request hints (code mode, vision, tools)</li>
          <li>Any model ID from <code className="font-mono">/v1/models</code> — pins routing to that specific model</li>
        </ul>
      </Section>

      {/* ── SDK Examples ──────────────────────────────────────────────── */}
      <Section id="sdk" title="SDK Examples" icon={Code2}>
        <h3 className="text-slate-200 font-semibold text-sm mb-1">Python (openai SDK)</h3>
        <CodeBlock language="python" filename="example.py">{`from openai import OpenAI

client = OpenAI(
    api_key="${sampleKey}",
    base_url="${baseUrl}",
)

response = client.chat.completions.create(
    model="auto",  # let ConnectLLM pick the best available model
    messages=[{"role": "user", "content": "Explain async/await in 2 lines"}],
)
print(response.choices[0].message.content)`}</CodeBlock>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Node.js (openai SDK)</h3>
        <CodeBlock language="javascript" filename="example.js">{`import OpenAI from 'openai'

const client = new OpenAI({
  apiKey: '${sampleKey}',
  baseURL: '${baseUrl}',
})

const stream = await client.chat.completions.create({
  model: 'auto',
  messages: [{ role: 'user', content: 'Hello' }],
  stream: true,
})

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content ?? '')
}`}</CodeBlock>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">cURL with streaming</h3>
        <CodeBlock language="bash">{`curl ${baseUrl}/chat/completions \\
  -H "Authorization: Bearer ${sampleKey}" \\
  -H "Content-Type: application/json" \\
  --no-buffer \\
  -d '{
    "model": "auto",
    "messages": [{"role": "user", "content": "Count to 5"}],
    "stream": true
  }'`}</CodeBlock>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Tool / function calling</h3>
        <CodeBlock language="python" filename="tools.py">{`response = client.chat.completions.create(
    model="auto",
    messages=[{"role": "user", "content": "What's the weather in Tokyo?"}],
    tools=[{
        "type": "function",
        "function": {
            "name": "get_weather",
            "description": "Get current weather for a location",
            "parameters": {
                "type": "object",
                "properties": {"location": {"type": "string"}},
                "required": ["location"],
            },
        },
    }],
)`}</CodeBlock>
        <p className="text-xs">ConnectLLM automatically routes tool-calling requests to <em>tool-capable</em> models only (you can see which models qualify on the <a href="/models" className="text-cyan-400 underline">Models page</a>).</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Embeddings</h3>
        <CodeBlock language="python" filename="embeddings.py">{`response = client.embeddings.create(
    model="auto",  # tries OpenAI → Cohere → Mistral → Google → OpenRouter
    input=["Hello world", "Another sentence to embed"],
)
print(response.data[0].embedding)`}</CodeBlock>
      </Section>

      {/* ── Cline ──────────────────────────────────────────────────────── */}
      <Section id="cline" title="Cline (VS Code Extension)" icon={Bot} defaultOpen>
        <p>Cline is a fully autonomous coding agent for VS Code. Configure it to use ConnectLLM as its LLM backend.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Setup</h3>
        <ol className="list-decimal list-inside text-xs space-y-2 pl-2">
          <li>Install Cline from the VS Code marketplace</li>
          <li>Open Cline's settings (click the gear icon in the Cline panel)</li>
          <li>Set the following fields:</li>
        </ol>

        <div className="rounded-xl border border-white/8 bg-black/30 p-4 my-3 space-y-2 text-xs">
          <div className="flex justify-between gap-3"><span className="text-slate-500 font-mono">API Provider</span><code className="text-cyan-300">OpenAI Compatible</code></div>
          <div className="flex justify-between gap-3"><span className="text-slate-500 font-mono">Base URL</span><code className="text-cyan-300">{baseUrl}</code></div>
          <div className="flex justify-between gap-3"><span className="text-slate-500 font-mono">API Key</span><code className="text-cyan-300 truncate max-w-xs">{sampleKey}</code></div>
          <div className="flex justify-between gap-3"><span className="text-slate-500 font-mono">Model ID</span><code className="text-cyan-300">auto</code></div>
        </div>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Settings JSON (optional)</h3>
        <p className="text-xs">If Cline lets you edit raw settings:</p>
        <CodeBlock language="json" filename="cline.settings.json">{`{
  "apiProvider": "openai",
  "openAiBaseUrl": "${baseUrl}",
  "openAiApiKey": "${sampleKey}",
  "openAiModelId": "auto"
}`}</CodeBlock>

        <Callout tone="tip">
          <strong>Routing behavior:</strong> ConnectLLM auto-detects Cline's agent system prompts and routes to your highest-capability tool-capable model. Coding tasks prefer coder models (Qwen3-Coder, Codestral, DeepSeek). If a model returns empty or errors, it silently falls back to the next.
        </Callout>

        <Callout tone="warn">
          <strong>Best results:</strong> Cline benefits from large-context, tool-capable models. Put Claude Sonnet, GPT-5, DeepSeek V3, or Qwen3-Coder near the top of your <a href="/fallback" className="underline">fallback chain</a>.
        </Callout>
      </Section>

      {/* ── Continue ──────────────────────────────────────────────────── */}
      <Section id="continue" title="Continue (VS Code / JetBrains)" icon={Bot}>
        <p>Continue is an open-source AI code assistant. Add ConnectLLM as a model provider.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Config file</h3>
        <p className="text-xs">Open Continue's config (<code className="font-mono text-cyan-400/80">Cmd/Ctrl + Shift + P</code> → "Continue: Open config.json") and add a model:</p>
        <CodeBlock language="json" filename="~/.continue/config.json">{`{
  "models": [
    {
      "title": "ConnectLLM",
      "provider": "openai",
      "model": "auto",
      "apiBase": "${baseUrl}",
      "apiKey": "${sampleKey}"
    }
  ],
  "tabAutocompleteModel": {
    "title": "ConnectLLM Autocomplete",
    "provider": "openai",
    "model": "auto",
    "apiBase": "${baseUrl}",
    "apiKey": "${sampleKey}"
  }
}`}</CodeBlock>

        <Callout tone="info">
          You can have multiple ConnectLLM entries with different <code className="font-mono">model</code> values (e.g. <code className="font-mono">"qwen/qwen3-coder:free"</code>) to pin specific models for chat vs. autocomplete.
        </Callout>
      </Section>

      {/* ── Cursor ────────────────────────────────────────────────────── */}
      <Section id="cursor" title="Cursor IDE" icon={Bot}>
        <p>Cursor lets you bring your own OpenAI-compatible endpoint.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Setup</h3>
        <ol className="list-decimal list-inside text-xs space-y-1 pl-2">
          <li>Open Cursor → <code className="font-mono">Settings</code> (<code className="font-mono">Cmd/Ctrl + ,</code>)</li>
          <li>Search for "OpenAI API Key" or open the <code className="font-mono">Models</code> tab</li>
          <li>Toggle "Override OpenAI Base URL" and enter your ConnectLLM URL</li>
          <li>Paste your unified key in the "OpenAI API Key" field</li>
          <li>Click "Verify" — Cursor will hit <code className="font-mono">/v1/models</code> to confirm</li>
        </ol>

        <div className="rounded-xl border border-white/8 bg-black/30 p-4 my-3 space-y-2 text-xs">
          <div className="flex justify-between gap-3"><span className="text-slate-500 font-mono">OpenAI Base URL</span><code className="text-cyan-300">{baseUrl}</code></div>
          <div className="flex justify-between gap-3"><span className="text-slate-500 font-mono">OpenAI API Key</span><code className="text-cyan-300 truncate max-w-xs">{sampleKey}</code></div>
          <div className="flex justify-between gap-3"><span className="text-slate-500 font-mono">Default Model</span><code className="text-cyan-300">auto</code></div>
        </div>

        <Callout tone="warn">
          <strong>Note:</strong> Cursor's Composer / Agent mode uses Anthropic's tool format. Make sure your fallback chain has at least one tool-capable model (most Claude, GPT-4/5, DeepSeek, Qwen3 models work).
        </Callout>
      </Section>

      {/* ── Zed ───────────────────────────────────────────────────────── */}
      <Section id="zed" title="Zed Editor" icon={Bot}>
        <p>Zed supports custom OpenAI-compatible endpoints via the <code className="font-mono">assistant.openai_api_url</code> setting.</p>
        <CodeBlock language="json" filename="~/.config/zed/settings.json">{`{
  "assistant": {
    "version": "2",
    "default_model": {
      "provider": "openai",
      "model": "auto"
    },
    "openai_api_url": "${baseUrl}"
  },
  "language_models": {
    "openai": {
      "api_url": "${baseUrl}",
      "available_models": [
        { "name": "auto", "max_tokens": 128000 }
      ]
    }
  }
}`}</CodeBlock>
        <p className="text-xs">Then set the API key via Zed's command palette: "assistant: provider configure" → paste your unified key.</p>
      </Section>

      {/* ── JetBrains ─────────────────────────────────────────────────── */}
      <Section id="jetbrains" title="JetBrains (IntelliJ, PyCharm, WebStorm)" icon={Bot}>
        <p>Most JetBrains AI plugins (Continue, CodeGPT, Codeium) accept an OpenAI-compatible base URL.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">CodeGPT plugin</h3>
        <ol className="list-decimal list-inside text-xs space-y-1 pl-2">
          <li>Install "CodeGPT" from JetBrains Marketplace</li>
          <li>Open <code className="font-mono">Settings → Tools → CodeGPT → Providers → OpenAI</code></li>
          <li>Enable "Custom OpenAI API Host"</li>
          <li>Set Host to <code className="font-mono text-cyan-400/80">{window.location.origin}</code></li>
          <li>API Key: your unified key</li>
          <li>Model: <code className="font-mono">auto</code></li>
        </ol>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Continue plugin</h3>
        <p className="text-xs">Same <code className="font-mono">~/.continue/config.json</code> as VS Code (see <a className="text-cyan-400 underline" onClick={() => scrollTo('continue')} role="button">Continue section</a>).</p>
      </Section>

      {/* ── Providers ─────────────────────────────────────────────────── */}
      <Section id="providers" title="Provider Setup" icon={Network}>
        <p>To start routing requests, you need at least one provider API key configured. Go to the <a href="/keys" className="text-cyan-400 underline">Keys page</a> and click "Add key".</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Recommended free providers</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
          {[
            { name: 'Groq',        url: 'https://console.groq.com/keys',                     note: 'Fastest inference, generous free tier' },
            { name: 'Google AI',   url: 'https://aistudio.google.com/apikey',                 note: 'Gemini Flash, 20 RPD free tier' },
            { name: 'Cerebras',    url: 'https://cloud.cerebras.ai/platform',                 note: 'Qwen3 235B at 1000+ tok/s' },
            { name: 'OpenRouter',  url: 'https://openrouter.ai/keys',                         note: ':free routes — no credit card' },
            { name: 'Cloudflare',  url: 'https://dash.cloudflare.com/profile/api-tokens',     note: 'Workers AI 10K Neurons/day free' },
            { name: 'GitHub Models', url: 'https://github.com/marketplace/models',            note: 'GPT-4o, GPT-OSS via GitHub PAT' },
            { name: 'Cohere',      url: 'https://dashboard.cohere.com/api-keys',              note: 'Command-R+, trial credit' },
            { name: 'Mistral',     url: 'https://console.mistral.ai/api-keys/',               note: 'Codestral, Devstral free experiment tier' },
            { name: 'SambaNova',   url: 'https://cloud.sambanova.ai/apis',                    note: 'Llama 3.3 70B at 200+ tok/s' },
            { name: 'Z.ai',        url: 'https://docs.z.ai/api-reference/get-api-key',        note: 'GLM-4.5 Flash, 1M TPD free' },
          ].map(p => (
            <a
              key={p.name}
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start gap-2 rounded-xl border border-white/8 px-3 py-2.5 hover:border-cyan-400/25 hover:bg-white/3 transition-colors group"
            >
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-200 mb-0.5">{p.name}</p>
                <p className="text-[11px] text-slate-500 truncate">{p.note}</p>
              </div>
              <ExternalLink className="size-3 text-slate-500 group-hover:text-cyan-300 shrink-0 mt-0.5" />
            </a>
          ))}
        </div>

        <Callout tone="info">
          Provider keys are encrypted with AES-256-GCM before being stored in SQLite. The encryption key lives in your local <code className="font-mono">.env</code> and never touches the network.
        </Callout>
      </Section>

      {/* ── Skills ────────────────────────────────────────────────────── */}
      <Section id="skills" title="Using Skills" icon={BrainCircuit}>
        <p>Skills are reusable AI agents with custom system instructions. Each Skill has its own chat history and can be tuned for a specific task.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Quick start</h3>
        <ol className="list-decimal list-inside text-xs space-y-1 pl-2">
          <li>Go to the <a href="/skills" className="text-cyan-400 underline">Skills page</a></li>
          <li>Click "Templates" — pick a pre-built skill (Code Reviewer, Bug Hunter, API Designer, etc.)</li>
          <li>Customize the instruction or use as-is</li>
          <li>Chat with the skill — it persists across sessions in your browser</li>
        </ol>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Built-in templates</h3>
        <div className="text-xs space-y-1">
          <p>• <strong className="text-cyan-300">Code Reviewer</strong> — Reviews diffs for bugs, security, style</p>
          <p>• <strong className="text-cyan-300">Bug Hunter</strong> — Reproduces and root-causes bugs</p>
          <p>• <strong className="text-cyan-300">API Designer</strong> — Designs clean REST/GraphQL APIs</p>
          <p>• <strong className="text-cyan-300">Doc Writer</strong> — Generates README, API docs, comments</p>
          <p>• <strong className="text-cyan-300">Refactor Coach</strong> — Step-by-step refactoring plans</p>
          <p>• <strong className="text-cyan-300">SQL Tutor</strong> — Explains, optimizes, writes SQL</p>
          <p>• <strong className="text-cyan-300">Vision Inspector</strong> — Analyzes screenshots/mockups</p>
          <p>• <strong className="text-cyan-300">Quick Answer</strong> — Terse, no-preamble responses</p>
        </div>

        <Callout tone="tip">
          Skills support image attachments, PDF uploads, URL browsing, and editable code blocks — same features as the Playground but scoped to one agent.
        </Callout>
      </Section>

      {/* ── Compare ───────────────────────────────────────────────────── */}
      <Section id="compare" title="Compare Models" icon={GitCompareArrows}>
        <p>Run the same prompt across 2–4 models side-by-side to compare quality, speed, and style.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Use cases</h3>
        <ul className="list-disc list-inside text-xs space-y-0.5 pl-2">
          <li>Pick the best model for your use case before pinning it in your fallback chain</li>
          <li>A/B test prompts across providers</li>
          <li>Compare latency: see which model returns first (winner gets a trophy 🏆)</li>
          <li>Cross-check accuracy by running the same factual question through multiple models</li>
        </ul>

        <p className="text-xs mt-3">Open the <a href="/compare" className="text-cyan-400 underline">Compare page</a> to try it.</p>
      </Section>

      {/* ── Troubleshooting ──────────────────────────────────────────── */}
      <Section id="troubleshoot" title="Troubleshooting" icon={Wrench}>
        <h3 className="text-slate-200 font-semibold text-sm mb-1">"All models exhausted"</h3>
        <p className="text-xs">Every model in your fallback chain is rate-limited or has no working key. Solutions:</p>
        <ul className="list-disc list-inside text-xs space-y-0.5 pl-2">
          <li>Add more provider keys on <a href="/keys" className="text-cyan-400 underline">Keys page</a></li>
          <li>Wait for rate limits to reset (varies by provider — usually 1 min for RPM, 1 day for RPD)</li>
          <li>Check the <a href="/fallback" className="text-cyan-400 underline">Fallback chain</a> for auto-disabled models</li>
        </ul>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">"Invalid API key"</h3>
        <p className="text-xs">Your client is sending the wrong key, or the key was regenerated. Check the current key on <a href="/settings" className="text-cyan-400 underline">Settings page</a> and update your client.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Cline / Continue agent writes to chat instead of files</h3>
        <p className="text-xs">The model returned text instead of structured tool calls. ConnectLLM detects this and tries the next model automatically — usually fixes itself on retry. If it persists, put a more capable tool-using model at the top of your fallback chain (Claude, GPT-4.1, Qwen3-Coder, DeepSeek).</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Streaming hangs / "No assistant message received"</h3>
        <p className="text-xs">ConnectLLM has a 20-second no-content watchdog. If you still see this, the request likely hit a network issue at the provider. Check the <a href="/logs" className="text-cyan-400 underline">Logs page</a> for the actual error.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">CORS errors in browser</h3>
        <p className="text-xs">The <code className="font-mono">/v1/*</code> proxy accepts any origin (auth is via Bearer token). The <code className="font-mono">/api/*</code> management routes only accept <code className="font-mono">localhost:3000</code> by default. Add other origins via <code className="font-mono">DASHBOARD_ORIGINS</code> in <code className="font-mono">.env</code>.</p>

        <h3 className="text-slate-200 font-semibold text-sm mt-4 mb-1">Provider returned a 404 / model unavailable</h3>
        <p className="text-xs">ConnectLLM auto-disables dead models in the fallback chain and logs a warning. The model row stays in the catalog — re-enable it on the <a href="/fallback" className="text-cyan-400 underline">Fallback page</a> if the situation changes.</p>

        <Callout tone="info">
          <strong>Detailed logs:</strong> Every request is logged with platform, model, latency, tokens, and error message on the <a href="/logs" className="underline">Logs page</a>.
        </Callout>
      </Section>

      {/* Footer / contact */}
      <section className="rounded-2xl border border-amber-400/15 bg-amber-400/5 p-5">
        <div className="flex items-start gap-3">
          <Sparkles className="size-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-amber-200 mb-1">Need help or want to contribute?</p>
            <p className="text-xs text-amber-300/70 leading-relaxed">
              ConnectLLM is open source. File issues, suggest features, or submit PRs on GitHub.
              For runtime issues, check the <a href="/logs" className="underline">Logs page</a> first — it usually shows the exact upstream error.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
