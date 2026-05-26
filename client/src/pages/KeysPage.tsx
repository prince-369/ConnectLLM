import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Copy, Check, Plus, KeyRound, RotateCw, ShieldCheck, Activity } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageHeader } from '@/components/page-header'
import type { ApiKey, Platform } from '../../../shared/types'

const PLATFORMS: { value: Platform; label: string }[] = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic (Claude)' },
  { value: 'xai', label: 'xAI (Grok)' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'moonshot', label: 'Moonshot (Kimi)' },
  { value: 'nvidia', label: 'NVIDIA NIM' },
  { value: 'google', label: 'Google AI Studio' },
  { value: 'groq', label: 'Groq' },
  { value: 'openrouter', label: 'OpenRouter' },
  { value: 'cloudflare', label: 'Cloudflare Workers AI' },
  { value: 'github', label: 'GitHub Models' },
  { value: 'cerebras', label: 'Cerebras' },
  { value: 'sambanova', label: 'SambaNova' },
  { value: 'mistral', label: 'Mistral' },
  { value: 'cohere', label: 'Cohere' },
  { value: 'zhipu', label: 'Z.ai' },
]

const statusConfig: Record<string, { dot: string; badge: string; label: string }> = {
  healthy:      { dot: 'bg-emerald-400', badge: 'badge-success', label: 'healthy' },
  rate_limited: { dot: 'bg-amber-400',   badge: 'badge-warn',    label: 'rate-limited' },
  invalid:      { dot: 'bg-rose-400',    badge: 'badge-error',   label: 'invalid' },
  error:        { dot: 'bg-rose-400',    badge: 'badge-error',   label: 'error' },
  unknown:      { dot: 'bg-slate-600',   badge: 'badge-neutral', label: 'unchecked' },
}

interface HealthPlatform {
  platform: string
  totalKeys: number
  healthyKeys: number
  rateLimitedKeys: number
  invalidKeys: number
  errorKeys: number
  unknownKeys: number
}

interface HealthData {
  platforms: HealthPlatform[]
  keys: { id: number; platform: string; status: string; lastCheckedAt: string | null }[]
}

function UnifiedKeySection() {
  const queryClient = useQueryClient()
  const [showKey, setShowKey] = useState(false)
  const [copied, setCopied] = useState(false)

  const { data } = useQuery<{ apiKey: string }>({
    queryKey: ['unified-key'],
    queryFn: () => apiFetch('/api/settings/api-key'),
  })

  const regenerate = useMutation({
    mutationFn: () => apiFetch('/api/settings/api-key/regenerate', { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['unified-key'] }),
  })

  const apiKey = data?.apiKey ?? ''
  const masked = apiKey ? `${apiKey.slice(0, 13)}${'•'.repeat(32)}` : ''
  const baseUrl = import.meta.env.DEV
    ? `http://${window.location.hostname}:${__SERVER_PORT__}/v1`
    : `${window.location.origin}/v1`

  function copy() {
    navigator.clipboard.writeText(apiKey)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <section className="glow-card rounded-2xl p-6">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div className="flex items-start gap-3">
          <div className="rounded-xl p-2.5 metric-icon-cyan shrink-0">
            <KeyRound className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold">Unified API Key</h3>
            <p className="mt-0.5 text-xs text-slate-500 max-w-md">
              Use this as your OpenAI <code className="font-mono text-cyan-400/80 bg-white/5 px-1 rounded">api_key</code>; it authenticates requests to this proxy.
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
        {apiKey ? (showKey ? apiKey : masked) : <span className="text-slate-600">Loading…</span>}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <Button size="sm" onClick={copy} disabled={!apiKey}
          className="bg-cyan-400/15 text-cyan-300 border border-cyan-400/20 hover:bg-cyan-400/25">
          {copied ? <Check className="size-3.5 mr-1.5" /> : <Copy className="size-3.5 mr-1.5" />}
          {copied ? 'Copied!' : 'Copy key'}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setShowKey(v => !v)}
          className="text-slate-400 hover:text-slate-200">
          {showKey ? 'Hide' : 'Reveal'}
        </Button>
        <span className="text-xs text-slate-600 font-mono ml-auto">Base URL: {baseUrl}</span>
      </div>
    </section>
  )
}

export default function KeysPage() {
  const queryClient = useQueryClient()
  const [platform, setPlatform] = useState<Platform | ''>('')
  const [apiKey, setApiKey] = useState('')
  const [accountId, setAccountId] = useState('')
  const [label, setLabel] = useState('')
  const [copiedKeyId, setCopiedKeyId] = useState<number | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)

  async function copyKey(id: number) {
    try {
      const { key } = await apiFetch<{ key: string }>(`/api/keys/${id}/reveal`)
      await navigator.clipboard.writeText(key)
      setCopiedKeyId(id)
      setTimeout(() => setCopiedKeyId(null), 1500)
    } catch {
      // silently ignore clipboard errors
    }
  }

  const { data: keys = [], isLoading } = useQuery<ApiKey[]>({
    queryKey: ['keys'],
    queryFn: () => apiFetch('/api/keys'),
  })

  const { data: healthData } = useQuery<HealthData>({
    queryKey: ['health'],
    queryFn: () => apiFetch('/api/health'),
    refetchInterval: 30000,
  })

  const addKey = useMutation({
    mutationFn: (body: { platform: string; key: string; label?: string }) =>
      apiFetch('/api/keys', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['keys'] })
      queryClient.invalidateQueries({ queryKey: ['health'] })
      queryClient.invalidateQueries({ queryKey: ['fallback'] })
      setPlatform('')
      setApiKey('')
      setAccountId('')
      setLabel('')
      setShowAddForm(false)
    },
  })

  const deleteKey = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/keys/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['keys'] })
      queryClient.invalidateQueries({ queryKey: ['health'] })
    },
  })

  const checkAll = useMutation({
    mutationFn: () => apiFetch('/api/health/check-all', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['health'] })
      queryClient.invalidateQueries({ queryKey: ['keys'] })
    },
  })

  const checkKey = useMutation({
    mutationFn: (keyId: number) => apiFetch(`/api/health/check/${keyId}`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['health'] })
      queryClient.invalidateQueries({ queryKey: ['keys'] })
    },
  })

  const needsAccountId = platform === 'cloudflare'

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!platform || !apiKey) return
    if (needsAccountId && !accountId) return
    const key = needsAccountId ? `${accountId}:${apiKey}` : apiKey
    addKey.mutate({ platform, key, label: label || undefined })
  }

  const healthKeyMap = new Map<number, { status: string; lastCheckedAt: string | null }>()
  for (const k of healthData?.keys ?? []) healthKeyMap.set(k.id, k)

  const grouped = PLATFORMS.map(p => ({
    ...p,
    keys: keys.filter(k => k.platform === p.value),
  })).filter(p => p.keys.length > 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Keys"
        description="Provider credentials and the unified gateway key your apps connect with."
        actions={
          <div className="flex items-center gap-2">
            {keys.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => checkAll.mutate()}
                disabled={checkAll.isPending}
                className="border-white/12 hover:border-cyan-400/30 hover:text-cyan-300"
              >
                <Activity className={`size-3.5 mr-1.5 ${checkAll.isPending ? 'animate-pulse' : ''}`} />
                {checkAll.isPending ? 'Checking…' : 'Check all'}
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => setShowAddForm(v => !v)}
              className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold"
            >
              <Plus size={14} className="mr-1.5" />
              Add key
            </Button>
          </div>
        }
      />

      <UnifiedKeySection />

      {/* Add key form */}
      <AnimatePresence>
        {showAddForm && (
          <motion.section
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.18 }}
            className="glow-card rounded-2xl p-5 border-cyan-400/18"
          >
            <div className="flex items-center gap-2.5 mb-4">
              <div className="rounded-xl p-2 metric-icon-blue shrink-0">
                <Plus className="size-3.5" />
              </div>
              <h3 className="text-sm font-semibold">Add provider key</h3>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label className="text-[10px] uppercase tracking-[0.15em] text-slate-500">
                    Platform <span className="text-rose-400">*</span>
                  </Label>
                  <Select value={platform} onValueChange={(v) => setPlatform(v as Platform)}>
                    <SelectTrigger className="border-white/12 bg-white/4 focus:border-cyan-400/30">
                      <SelectValue placeholder="Select provider" />
                    </SelectTrigger>
                    <SelectContent>
                      {PLATFORMS.map(p => (
                        <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {needsAccountId && (
                  <div className="space-y-1.5">
                    <Label className="text-[10px] uppercase tracking-[0.15em] text-slate-500">
                      Account ID <span className="text-rose-400">*</span>
                    </Label>
                    <Input
                      value={accountId}
                      onChange={e => setAccountId(e.target.value)}
                      placeholder="a1b2c3d4…"
                      className="font-mono text-xs border-white/12 bg-white/4 focus:border-cyan-400/30"
                    />
                  </div>
                )}

                <div className="space-y-1.5 lg:col-span-2">
                  <Label className="text-[10px] uppercase tracking-[0.15em] text-slate-500">
                    {needsAccountId ? 'API token' : 'API key'} <span className="text-rose-400">*</span>
                  </Label>
                  <Input
                    type="password"
                    value={apiKey}
                    onChange={e => setApiKey(e.target.value)}
                    placeholder={needsAccountId ? 'Bearer token' : 'Paste key here…'}
                    className="font-mono text-xs border-white/12 bg-white/4 focus:border-cyan-400/30"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[10px] uppercase tracking-[0.15em] text-slate-500">
                    Label <span className="text-slate-600">(optional)</span>
                  </Label>
                  <Input
                    value={label}
                    onChange={e => setLabel(e.target.value)}
                    placeholder="e.g. personal, work…"
                    className="border-white/12 bg-white/4 focus:border-cyan-400/30"
                  />
                </div>
              </div>

              {addKey.isError && (
                <p className="text-rose-400 text-xs mt-3">{(addKey.error as Error).message}</p>
              )}

              <div className="flex gap-2 mt-4">
                <Button
                  type="submit"
                  size="sm"
                  disabled={!platform || !apiKey || (needsAccountId && !accountId) || addKey.isPending}
                  className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold"
                >
                  {addKey.isPending ? 'Adding…' : 'Add key'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-slate-400 hover:text-slate-200"
                  onClick={() => { setShowAddForm(false); setPlatform(''); setApiKey(''); setAccountId(''); setLabel('') }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Configured keys */}
      <section>
        <div className="flex items-center justify-between mb-3 px-0.5">
          <h2 className="text-xs uppercase tracking-[0.2em] text-slate-500 font-medium">Configured providers</h2>
          <span className="text-xs text-slate-600 tabular-nums">{keys.length} key{keys.length !== 1 ? 's' : ''}</span>
        </div>

        {isLoading ? (
          <div className="glow-card rounded-2xl px-5 py-12 text-center text-sm text-slate-500">Loading…</div>
        ) : keys.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="glow-card rounded-2xl border-dashed p-12 text-center"
          >
            <div className="inline-flex rounded-2xl p-4 metric-icon-blue mb-4">
              <KeyRound className="size-7" />
            </div>
            <p className="text-sm font-semibold gradient-text mb-1.5">No provider keys yet</p>
            <p className="text-xs text-slate-500 mb-5 max-w-xs mx-auto">
              Add an API key from any supported provider to start routing requests.
            </p>
            <Button
              size="sm"
              onClick={() => setShowAddForm(true)}
              className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold"
            >
              <Plus size={14} className="mr-1.5" />
              Add your first key
            </Button>
          </motion.div>
        ) : (
          <div className="space-y-4">
            {grouped.map((group, gi) => (
              <motion.div
                key={group.value}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: gi * 0.04 }}
                className="glow-card rounded-2xl overflow-hidden"
              >
                <div className="flex items-center justify-between px-5 py-3 border-b border-white/7 bg-white/2">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg p-1.5 metric-icon-violet">
                      <ShieldCheck className="size-3" />
                    </div>
                    <span className="text-sm font-semibold text-slate-200">{group.label}</span>
                  </div>
                  <span className="text-[10px] uppercase tracking-[0.15em] text-slate-500 tabular-nums">
                    {group.keys.length} key{group.keys.length !== 1 ? 's' : ''}
                  </span>
                </div>

                <div className="divide-y divide-white/6">
                  {group.keys.map(k => {
                    const h = healthKeyMap.get(k.id)
                    const status = h?.status ?? k.status
                    const lastChecked = h?.lastCheckedAt
                    const cfg = statusConfig[status] ?? statusConfig.unknown

                    return (
                      <div key={k.id} className="flex items-center gap-3 px-5 py-3.5 hover:bg-white/3 transition-colors">
                        <span className={`size-2 rounded-full shrink-0 ${cfg.dot}`} />

                        <code className="text-xs font-mono text-slate-400 shrink-0">{k.maskedKey}</code>

                        {k.label && (
                          <span className="text-xs text-slate-600 border border-white/10 rounded px-1.5 py-0.5">{k.label}</span>
                        )}

                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${cfg.badge}`}>
                          {cfg.label}
                        </span>

                        <div className="flex-1" />

                        {lastChecked && (
                          <span className="text-[11px] text-slate-600 tabular-nums font-mono">
                            {new Date(lastChecked).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )}

                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => checkKey.mutate(k.id)}
                          disabled={checkKey.isPending}
                          className="text-slate-500 hover:text-slate-200 text-[11px]"
                        >
                          Check
                        </Button>

                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => copyKey(k.id)}
                          className="text-slate-500 hover:text-cyan-300 gap-1 text-[11px]"
                        >
                          {copiedKeyId === k.id
                            ? <><Check size={11} /> Copied</>
                            : <><Copy size={11} /> Copy</>
                          }
                        </Button>

                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => deleteKey.mutate(k.id)}
                          disabled={deleteKey.isPending}
                          className="text-slate-600 hover:text-rose-400 text-[11px]"
                        >
                          Remove
                        </Button>
                      </div>
                    )
                  })}
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
