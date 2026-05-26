import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { CircleAlert, CircleCheck, KeyRound, Cpu, Zap } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { apiFetch } from '@/lib/api'

interface ProviderRow {
  platform: string
  label: string
  adapterEnabled: boolean
  totalModels: number
  enabledModels: number
  totalKeys: number
  enabledKeys: number
  healthyKeys: number
  errorKeys: number
  invalidKeys: number
  rateLimitedKeys: number
}

function healthTone(row: ProviderRow): 'good' | 'warn' | 'bad' {
  if (row.enabledKeys === 0) return 'warn'
  if (row.healthyKeys === 0 && (row.errorKeys > 0 || row.invalidKeys > 0)) return 'bad'
  return row.healthyKeys > 0 ? 'good' : 'warn'
}

export default function ProvidersPage() {
  const { data } = useQuery<{ providers: ProviderRow[] }>({
    queryKey: ['providers'],
    queryFn: () => apiFetch('/api/providers'),
    refetchInterval: 30000,
  })

  const providers = data?.providers ?? []

  const totals = useMemo(() => ({
    providers: providers.length,
    healthy: providers.filter((p) => p.healthyKeys > 0).length,
    configured: providers.filter((p) => p.enabledKeys > 0).length,
  }), [providers])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Providers"
        description="Adapter status, key health, and model availability per provider."
      />

      {/* Summary stats */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: 'Total Providers', value: totals.providers, icon: <Cpu className="size-4" />, cls: 'metric-icon-blue' },
          { label: 'Configured', value: totals.configured, icon: <KeyRound className="size-4" />, cls: 'metric-icon-cyan' },
          { label: 'Healthy', value: totals.healthy, icon: <Zap className="size-4" />, cls: 'metric-icon-violet' },
        ].map((s, i) => (
          <motion.article
            key={s.label}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: i * 0.06 }}
            className="glow-card rounded-2xl p-5"
          >
            <div className="flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">{s.label}</p>
              <span className={`rounded-xl p-2 ${s.cls}`}>{s.icon}</span>
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums cyan-gradient-text">{s.value}</p>
          </motion.article>
        ))}
      </section>

      {/* Provider cards */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        {providers.map((provider, i) => {
          const tone = healthTone(provider)
          return (
            <motion.article
              key={provider.platform}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: 0.15 + i * 0.04 }}
              className="glow-card rounded-2xl p-5 overflow-hidden relative"
            >
              {/* Health accent line at top */}
              <div className={`absolute inset-x-0 top-0 h-0.5 rounded-t-2xl ${
                tone === 'good' ? 'bg-linear-to-r from-emerald-400/60 via-emerald-400/30 to-transparent'
                : tone === 'bad' ? 'bg-linear-to-r from-rose-400/60 via-rose-400/30 to-transparent'
                : 'bg-linear-to-r from-amber-400/60 via-amber-400/30 to-transparent'
              }`} />

              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold">{provider.label}</p>
                  <p className="mt-0.5 text-[11px] font-mono text-slate-500">{provider.platform}</p>
                </div>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                  tone === 'good' ? 'badge-success'
                  : tone === 'bad' ? 'badge-error'
                  : 'badge-warn'
                }`}>
                  {tone === 'good'
                    ? <CircleCheck className="size-3" />
                    : <CircleAlert className="size-3" />
                  }
                  {tone === 'good' ? 'Healthy' : tone === 'bad' ? 'Error' : 'Partial'}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                {[
                  { label: 'Models', value: `${provider.enabledModels}/${provider.totalModels}` },
                  { label: 'Keys', value: `${provider.enabledKeys}/${provider.totalKeys}` },
                  { label: 'Healthy', value: String(provider.healthyKeys) },
                  { label: 'Rate Limited', value: String(provider.rateLimitedKeys) },
                ].map(stat => (
                  <div key={stat.label} className="rounded-xl border border-white/7 bg-white/3 px-3 py-2.5">
                    <p className="text-[10px] uppercase tracking-[0.15em] text-slate-500">{stat.label}</p>
                    <p className="mt-1.5 text-base font-bold tabular-nums text-slate-200">{stat.value}</p>
                  </div>
                ))}
              </div>

              <div className="mt-3.5 flex items-center justify-between text-[11px]">
                <span className={`${provider.adapterEnabled ? 'text-emerald-400' : 'text-rose-400'}`}>
                  Adapter {provider.adapterEnabled ? 'enabled' : 'missing'}
                </span>
                {provider.invalidKeys > 0 && (
                  <span className="flex items-center gap-1 text-rose-400/80">
                    <KeyRound className="size-3" />
                    {provider.invalidKeys} invalid
                  </span>
                )}
              </div>
            </motion.article>
          )
        })}
      </section>
    </div>
  )
}
