import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, Cpu } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Input } from '@/components/ui/input'
import { apiFetch } from '@/lib/api'

interface ModelRow {
  id: number
  platform: string
  modelId: string
  displayName: string
  intelligenceRank: number
  speedRank: number
  sizeLabel: string
  rpmLimit: number | null
  rpdLimit: number | null
  tpmLimit: number | null
  tpdLimit: number | null
  contextWindow: number | null
  enabled: boolean
  keyCount: number
}

function formatLimit(label: string, value: number | null): string {
  if (value == null) return `${label}: —`
  return `${label}: ${value.toLocaleString()}`
}

export default function ModelsPage() {
  const [query, setQuery] = useState('')

  const { data: models = [] } = useQuery<ModelRow[]>({
    queryKey: ['models'],
    queryFn: () => apiFetch('/api/models'),
  })

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return models
    return models.filter((m) =>
      m.displayName.toLowerCase().includes(q) ||
      m.modelId.toLowerCase().includes(q) ||
      m.platform.toLowerCase().includes(q),
    )
  }, [models, query])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Models"
        description="Model catalog, rank order, quota metadata, and active key coverage."
        actions={
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-500" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models, providers…"
              className="pl-9 border-white/12 bg-white/4 focus:border-cyan-400/30"
            />
          </div>
        }
      />

      <section className="glow-card rounded-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-2.5 border-b border-white/7 bg-white/2 px-5 py-3">
          <Cpu className="size-3.5 text-cyan-400/60" />
          <span className="text-[10px] uppercase tracking-[0.2em] text-slate-500 font-medium">
            {filtered.length} model{filtered.length !== 1 ? 's' : ''}
            {query ? ` matching "${query}"` : ''}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px] text-sm">
            <thead>
              <tr className="border-b border-white/7">
                {['Model', 'Provider', 'Rank', 'Rate Limits', 'Context', 'Status'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-[9px] uppercase tracking-[0.2em] text-slate-500 font-medium first:pl-5 last:pr-5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((model) => (
                <tr key={model.id} className="terminal-row align-top">
                  <td className="px-4 py-3.5 first:pl-5">
                    <p className="font-medium text-slate-200 leading-tight">{model.displayName}</p>
                    <p className="mt-1 font-mono text-[11px] text-slate-600">{model.modelId}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="text-slate-300 font-medium text-xs">{model.platform}</p>
                    {model.sizeLabel && (
                      <p className="mt-1 text-[11px] text-slate-600">{model.sizeLabel}</p>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-col gap-1">
                      <span className="inline-flex items-center gap-1.5 text-[10px]">
                        <span className="w-8 text-slate-500">Intel</span>
                        <span className="font-mono text-cyan-400/80 tabular-nums">#{model.intelligenceRank}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[10px]">
                        <span className="w-8 text-slate-500">Speed</span>
                        <span className="font-mono text-violet-400/80 tabular-nums">#{model.speedRank}</span>
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="space-y-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                      <p>{formatLimit('RPM', model.rpmLimit)}</p>
                      <p>{formatLimit('RPD', model.rpdLimit)}</p>
                      <p>{formatLimit('TPM', model.tpmLimit)}</p>
                      <p>{formatLimit('TPD', model.tpdLimit)}</p>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-slate-500">
                    {model.contextWindow ? model.contextWindow.toLocaleString() : '—'}
                  </td>
                  <td className="px-4 py-3.5 last:pr-5">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                      model.enabled ? 'badge-success' : 'badge-neutral'
                    }`}>
                      <span className={`size-1.5 rounded-full ${model.enabled ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                      {model.enabled ? 'enabled' : 'disabled'}
                    </span>
                    <p className="mt-1.5 text-[11px] text-slate-600">
                      {model.keyCount} key{model.keyCount === 1 ? '' : 's'}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <div className="border-t border-white/7 px-5 py-12 text-center">
            <p className="text-sm text-slate-500">
              {query ? `No models matching "${query}".` : 'No models configured.'}
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
