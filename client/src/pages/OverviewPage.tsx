import { type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Activity, ArrowRight, Gauge, ShieldCheck, Sparkles, ArrowUpRight, Circle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { apiFetch } from '@/lib/api'

interface Summary {
  totalRequests: number
  successRate: number
  avgLatencyMs: number
  totalInputTokens: number
  totalOutputTokens: number
}

interface ProviderHealth {
  platform: string
  label: string
  enabledKeys: number
  healthyKeys: number
  totalModels: number
}

interface FallbackModel {
  modelDbId: number
  priority: number
  enabled: boolean
  displayName: string
  platform: string
  keyCount: number
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

const metricIconVariants = ['metric-icon-cyan', 'metric-icon-blue', 'metric-icon-violet', 'metric-icon-amber']

function MetricCard({
  label,
  value,
  icon,
  hint,
  index = 0,
}: {
  label: string
  value: string
  icon: ReactNode
  hint: string
  index?: number
}) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.07, ease: 'easeOut' }}
      className="glow-card rounded-2xl p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className={`rounded-xl p-2.5 ${metricIconVariants[index % 4]}`}>
          {icon}
        </div>
        <span className="text-[9px] uppercase tracking-[0.2em] text-slate-500 pt-1">{label}</span>
      </div>
      <p className="mt-4 text-3xl font-bold tabular-nums tracking-tight cyan-gradient-text">{value}</p>
      <p className="mt-1.5 text-xs text-slate-500">{hint}</p>
    </motion.article>
  )
}

export default function OverviewPage() {
  const navigate = useNavigate()

  const { data: summary } = useQuery<Summary>({
    queryKey: ['overview', 'summary'],
    queryFn: () => apiFetch('/api/analytics/summary?range=24h'),
    refetchInterval: 15000,
  })

  const { data: providersData } = useQuery<{ providers: ProviderHealth[] }>({
    queryKey: ['overview', 'providers'],
    queryFn: () => apiFetch('/api/providers'),
    refetchInterval: 30000,
  })

  const { data: fallback = [] } = useQuery<FallbackModel[]>({
    queryKey: ['overview', 'fallback'],
    queryFn: () => apiFetch('/api/fallback'),
  })

  const providers = providersData?.providers ?? []
  const activeProviders = providers.filter((p) => p.enabledKeys > 0).length
  const healthyProviders = providers.filter((p) => p.healthyKeys > 0).length
  const topFallback = fallback.filter((f) => f.enabled && f.keyCount > 0).slice(0, 5)

  return (
    <div className="space-y-7 pt-2">
      {/* Hero banner */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="hero-glow glass rounded-2xl p-6 md:p-8"
      >
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/8 px-3 py-1">
              <span className="size-1.5 rounded-full status-dot-healthy" />
              <span className="text-[10px] font-medium uppercase tracking-[0.22em] text-cyan-300">Control Plane Active</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight md:text-3xl">
              <span className="gradient-text">Unified AI routing</span>
              <br />
              <span className="text-slate-400 font-normal text-xl">for every model, every provider.</span>
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed max-w-lg">
              ConnectLLM exposes a single OpenAI-compatible gateway with smart fallback, per-key limits, and real-time health telemetry.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Button
              size="sm"
              onClick={() => navigate('/playground')}
              className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold"
            >
              <Sparkles className="size-3.5 mr-1.5" />
              Playground
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/keys')}
              className="border-white/15 hover:border-white/25"
            >
              Manage Keys
              <ArrowUpRight className="size-3.5 ml-1.5" />
            </Button>
          </div>
        </div>
      </motion.section>

      {/* Metric cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          index={0}
          label="Requests (24h)"
          value={String(summary?.totalRequests ?? 0)}
          icon={<Activity className="size-4" />}
          hint="All routed requests across providers"
        />
        <MetricCard
          index={1}
          label="Success Rate"
          value={`${summary?.successRate ?? 0}%`}
          icon={<ShieldCheck className="size-4" />}
          hint="Proxy completion success in the last day"
        />
        <MetricCard
          index={2}
          label="Avg Latency"
          value={`${summary?.avgLatencyMs ?? 0} ms`}
          icon={<Gauge className="size-4" />}
          hint="Mean end-to-end latency"
        />
        <MetricCard
          index={3}
          label="Tokens (24h)"
          value={formatTokens((summary?.totalInputTokens ?? 0) + (summary?.totalOutputTokens ?? 0))}
          icon={<Sparkles className="size-4" />}
          hint="Input + output tokens in the last day"
        />
      </section>

      {/* Provider readiness + fallback chain */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <motion.article
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.3 }}
          className="glow-card rounded-2xl p-5"
        >
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold">Provider readiness</h3>
              <p className="text-xs text-slate-500 mt-0.5">{activeProviders} active providers</p>
            </div>
            <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/4 px-2.5 py-1 text-[11px] tabular-nums">
              <span className="text-emerald-400 font-semibold">{healthyProviders}</span>
              <span className="text-slate-500">/ {providers.length} healthy</span>
            </div>
          </div>
          <div className="space-y-2">
            {providers.length === 0 && (
              <div className="rounded-xl border border-dashed border-white/10 py-8 text-center text-sm text-slate-500">
                No providers configured yet.
              </div>
            )}
            {providers.map((provider) => {
              const healthy = provider.healthyKeys > 0
              const partial = !healthy && provider.enabledKeys > 0
              return (
                <div
                  key={provider.platform}
                  className="flex items-center gap-3 rounded-xl border border-white/7 bg-white/3 px-3.5 py-2.5 hover:bg-white/5 transition-colors"
                >
                  <span className={`size-2 shrink-0 rounded-full ${
                    healthy ? 'status-dot-healthy' : partial ? 'status-dot-warn' : 'status-dot-error'
                  }`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{provider.label}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {provider.healthyKeys}/{provider.enabledKeys} keys · {provider.totalModels} models
                    </p>
                  </div>
                  <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                    healthy ? 'badge-success' : partial ? 'badge-warn' : 'badge-neutral'
                  }`}>
                    {healthy ? 'healthy' : partial ? 'partial' : 'offline'}
                  </span>
                </div>
              )
            })}
          </div>
        </motion.article>

        <motion.article
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.38 }}
          className="glow-card rounded-2xl p-5"
        >
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold">Fallback chain</h3>
              <p className="text-xs text-slate-500 mt-0.5">Top {topFallback.length} active models</p>
            </div>
            <Button variant="ghost" size="xs" onClick={() => navigate('/fallback')} className="text-slate-400 hover:text-slate-200">
              Edit chain
              <ArrowRight className="size-3 ml-1" />
            </Button>
          </div>
          <div className="space-y-2">
            {topFallback.map((item, idx) => (
              <div key={item.modelDbId} className="flex items-center gap-3 rounded-xl border border-white/7 bg-white/3 px-3.5 py-2.5">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-cyan-400/20 to-blue-500/10 border border-cyan-400/15 text-[10px] font-bold text-cyan-300">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{item.displayName}</p>
                  <p className="text-[11px] text-slate-500">{item.platform} · {item.keyCount} key{item.keyCount === 1 ? '' : 's'}</p>
                </div>
                <Circle className="size-2 fill-emerald-400 text-emerald-400 shrink-0" />
              </div>
            ))}
            {topFallback.length === 0 && (
              <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center">
                <p className="text-sm text-slate-500">No active fallback models.</p>
                <p className="text-xs text-slate-600 mt-1">Add provider keys to get started.</p>
              </div>
            )}
          </div>
        </motion.article>
      </section>
    </div>
  )
}
