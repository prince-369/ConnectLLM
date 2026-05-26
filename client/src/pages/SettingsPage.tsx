import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, RotateCw, Copy, Check, Server, Code2, Shield } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { apiFetch } from '@/lib/api'

export default function SettingsPage() {
  const queryClient = useQueryClient()
  const [copied, setCopied] = useState(false)
  const [showKey, setShowKey] = useState(false)

  const { data } = useQuery<{ apiKey: string }>({
    queryKey: ['settings', 'api-key'],
    queryFn: () => apiFetch('/api/settings/api-key'),
  })

  const regenerate = useMutation({
    mutationFn: () => apiFetch<{ apiKey: string }>('/api/settings/api-key/regenerate', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings', 'api-key'] })
      queryClient.invalidateQueries({ queryKey: ['unified-key'] })
      queryClient.invalidateQueries({ queryKey: ['keys'] })
    },
  })

  const key = data?.apiKey ?? ''
  const masked = key ? `${key.slice(0, 16)}${'•'.repeat(28)}` : ''
  const baseUrl = `${window.location.origin}/v1`

  async function copyKey() {
    if (!key) return
    await navigator.clipboard.writeText(key)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Global ConnectLLM gateway configuration and security controls."
      />

      {/* Unified API key */}
      <section className="glow-card rounded-2xl p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div className="flex items-start gap-3">
            <div className="rounded-xl p-2.5 metric-icon-cyan shrink-0">
              <KeyRound className="size-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold">Unified API Key</h3>
              <p className="mt-0.5 text-xs text-slate-500 max-w-md">
                Use this key in OpenAI SDK clients as the <code className="font-mono text-cyan-400/80 bg-white/5 px-1 rounded">api_key</code>. Provider credentials remain encrypted in the server database.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => regenerate.mutate()}
            disabled={regenerate.isPending}
            className="border-white/12 hover:border-rose-400/30 hover:text-rose-300 shrink-0"
          >
            <RotateCw className={`size-3.5 mr-1.5 ${regenerate.isPending ? 'animate-spin' : ''}`} />
            Regenerate
          </Button>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/30 px-4 py-3 font-mono text-sm text-cyan-300/90 select-all tracking-wide">
          {key ? (showKey ? key : masked) : <span className="text-slate-600">Loading…</span>}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <Button size="sm" onClick={copyKey} disabled={!key}
            className="bg-cyan-400/15 text-cyan-300 border border-cyan-400/20 hover:bg-cyan-400/25">
            {copied ? <Check className="size-3.5 mr-1.5" /> : <Copy className="size-3.5 mr-1.5" />}
            {copied ? 'Copied!' : 'Copy key'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowKey(v => !v)}
            className="text-slate-400 hover:text-slate-200">
            {showKey ? 'Hide' : 'Reveal'}
          </Button>
          <span className="text-xs text-slate-600 font-mono">Base URL: {baseUrl}</span>
        </div>
      </section>

      {/* Quick start snippet */}
      <section className="glow-card rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="rounded-xl p-2.5 metric-icon-blue shrink-0">
            <Code2 className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold">Quick start</h3>
            <p className="mt-0.5 text-xs text-slate-500">Drop-in replacement for OpenAI SDK</p>
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-black/30 overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2 border-b border-white/7 bg-white/3">
            <span className="size-2 rounded-full bg-rose-400/50" />
            <span className="size-2 rounded-full bg-amber-400/50" />
            <span className="size-2 rounded-full bg-emerald-400/50" />
            <span className="ml-2 text-[10px] font-mono text-slate-500">example.py</span>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed text-slate-300 overflow-x-auto">
            <span className="text-violet-400">from</span>{' '}
            <span className="text-cyan-400">openai</span>{' '}
            <span className="text-violet-400">import</span> OpenAI{'\n\n'}
            client = OpenAI({'\n'}
            {'    '}api_key=<span className="text-amber-300">"{masked || 'connectllm-...'}"</span>,{'\n'}
            {'    '}base_url=<span className="text-amber-300">"{baseUrl}"</span>,{'\n'}
            ){'\n\n'}
            response = client.chat.completions.create({'\n'}
            {'    '}model=<span className="text-amber-300">"auto"</span>,{'\n'}
            {'    '}messages=[{'{'}
            <span className="text-emerald-400">"role"</span>: <span className="text-amber-300">"user"</span>,{' '}
            <span className="text-emerald-400">"content"</span>: <span className="text-amber-300">"Hello!"</span>
            {'}'}]{'\n'}
            )
          </pre>
        </div>
      </section>

      {/* Runtime info */}
      <section className="glow-card rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="rounded-xl p-2.5 metric-icon-violet shrink-0">
            <Server className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold">Runtime</h3>
            <p className="mt-0.5 text-xs text-slate-500">Current server environment</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { label: 'Server Port', value: String(__SERVER_PORT__) },
            { label: 'Client Mode', value: import.meta.env.DEV ? 'development' : 'production' },
            { label: 'API Endpoint', value: `${baseUrl}/chat/completions` },
            { label: 'Models Endpoint', value: `${baseUrl}/models` },
          ].map(item => (
            <div key={item.label} className="rounded-xl border border-white/8 bg-white/3 px-4 py-3">
              <p className="text-[9px] uppercase tracking-[0.2em] text-slate-500">{item.label}</p>
              <p className="mt-1.5 font-mono text-xs text-slate-300 truncate">{item.value}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Security notice */}
      <section className="rounded-2xl border border-amber-400/15 bg-amber-400/5 p-4">
        <div className="flex items-start gap-3">
          <Shield className="size-4 text-amber-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-medium text-amber-200">Security note</p>
            <p className="mt-1 text-xs text-amber-300/60 leading-relaxed">
              Provider API keys are encrypted at rest using AES-256-GCM. The unified gateway key authenticates requests to this proxy. Keep both secure and rotate them if compromised.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
