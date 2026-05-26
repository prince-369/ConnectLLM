import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Terminal, CheckCircle2, XCircle } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiFetch } from '@/lib/api'

interface LogRow {
  id: number
  platform: string
  modelId: string
  status: 'success' | 'error'
  inputTokens: number
  outputTokens: number
  latencyMs: number
  error: string | null
  createdAt: string
}

interface LogsResponse {
  total: number
  limit: number
  offset: number
  items: LogRow[]
}

interface LogsStats {
  total: number
  successCount: number
  errorCount: number
  avgLatencyMs: number
}

const PAGE_SIZE = 25

export default function LogsPage() {
  const [range, setRange] = useState<'24h' | '7d' | '30d'>('7d')
  const [status, setStatus] = useState<'all' | 'success' | 'error'>('all')
  const [platform, setPlatform] = useState<string>('all')
  const [page, setPage] = useState(0)

  const offset = page * PAGE_SIZE

  const queryString = useMemo(() => {
    const params = new URLSearchParams({ range, limit: String(PAGE_SIZE), offset: String(offset) })
    if (status !== 'all') params.set('status', status)
    if (platform !== 'all') params.set('platform', platform)
    return params.toString()
  }, [range, status, platform, offset])

  const { data: logs } = useQuery<LogsResponse>({
    queryKey: ['logs', queryString],
    queryFn: () => apiFetch(`/api/logs?${queryString}`),
  })

  const { data: stats } = useQuery<LogsStats>({
    queryKey: ['logs', 'stats', range],
    queryFn: () => apiFetch(`/api/logs/stats?range=${range}`),
  })

  const { data: providerData } = useQuery<{ providers: Array<{ platform: string; label: string }> }>({
    queryKey: ['logs', 'providers'],
    queryFn: () => apiFetch('/api/providers'),
  })

  const maxPage = logs ? Math.max(Math.ceil(logs.total / PAGE_SIZE) - 1, 0) : 0

  function movePage(next: number) {
    setPage(Math.min(Math.max(next, 0), maxPage))
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Logs"
        description="Request-level audit trail with status, latency, token usage, and provider traces."
      />

      {/* Stats */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total', value: stats?.total ?? 0, cls: 'cyan-gradient-text' },
          { label: 'Success', value: stats?.successCount ?? 0, cls: 'text-emerald-400' },
          { label: 'Errors', value: stats?.errorCount ?? 0, cls: 'text-rose-400' },
          { label: 'Avg Latency', value: `${stats?.avgLatencyMs ?? 0} ms`, cls: 'violet-gradient-text' },
        ].map(s => (
          <article key={s.label} className="glow-card rounded-2xl px-4 py-4">
            <p className="text-[9px] uppercase tracking-[0.2em] text-slate-500">{s.label}</p>
            <p className={`mt-2 text-2xl font-bold tabular-nums ${s.cls}`}>{s.value}</p>
          </article>
        ))}
      </section>

      {/* Filters */}
      <section className="glow-card rounded-2xl p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Select value={range} onValueChange={(v) => { setRange(v as '24h' | '7d' | '30d'); setPage(0) }}>
            <SelectTrigger className="border-white/10 bg-white/4">
              <SelectValue placeholder="Range" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="24h">Last 24h</SelectItem>
              <SelectItem value="7d">Last 7 days</SelectItem>
              <SelectItem value="30d">Last 30 days</SelectItem>
            </SelectContent>
          </Select>

          <Select value={status} onValueChange={(v) => { setStatus(v as 'all' | 'success' | 'error'); setPage(0) }}>
            <SelectTrigger className="border-white/10 bg-white/4">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="success">Success</SelectItem>
              <SelectItem value="error">Error</SelectItem>
            </SelectContent>
          </Select>

          <Select value={platform} onValueChange={(v) => { setPlatform(v ?? 'all'); setPage(0) }}>
            <SelectTrigger className="border-white/10 bg-white/4">
              <SelectValue placeholder="Provider" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All providers</SelectItem>
              {(providerData?.providers ?? []).map((p) => (
                <SelectItem key={p.platform} value={p.platform}>{p.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => movePage(page - 1)} disabled={page === 0}
              className="border-white/12 hover:border-white/22">
              <ChevronLeft className="size-4" />
            </Button>
            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {page + 1} / {maxPage + 1}
            </span>
            <Button variant="outline" size="sm" onClick={() => movePage(page + 1)} disabled={page >= maxPage}
              className="border-white/12 hover:border-white/22">
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      </section>

      {/* Log table */}
      <section className="glow-card rounded-2xl overflow-hidden">
        {/* Terminal header bar */}
        <div className="flex items-center gap-2.5 border-b border-white/7 bg-white/3 px-4 py-2.5">
          <Terminal className="size-3.5 text-cyan-400/70" />
          <span className="text-[11px] font-mono text-slate-500 tracking-wide">request_log</span>
          <span className="ml-auto text-[10px] text-slate-600 tabular-nums">
            {logs?.total ?? 0} entries
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead>
              <tr className="border-b border-white/7">
                {['Timestamp', 'Provider', 'Model', 'Status', 'Latency', 'Tokens In', 'Tokens Out', 'Error'].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-[9px] uppercase tracking-[0.2em] text-slate-500 font-medium first:pl-5 last:pr-5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(logs?.items ?? []).map((log) => (
                <tr key={log.id} className="terminal-row align-top">
                  <td className="px-4 py-3 text-[11px] font-mono text-slate-500 whitespace-nowrap first:pl-5">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-300 text-xs">{log.platform}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500 max-w-44 truncate">{log.modelId}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      log.status === 'success' ? 'badge-success' : 'badge-error'
                    }`}>
                      {log.status === 'success'
                        ? <CheckCircle2 className="size-2.5" />
                        : <XCircle className="size-2.5" />
                      }
                      {log.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-400">
                    {log.latencyMs} ms
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-500">
                    {log.inputTokens.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-xs text-slate-500">
                    {log.outputTokens.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-xs text-rose-400/70 max-w-48 truncate last:pr-5">
                    {log.error ?? <span className="text-slate-700">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!logs?.items?.length && (
          <div className="border-t border-white/7 px-5 py-12 text-center">
            <p className="text-sm text-slate-500">No logs for the selected filters.</p>
          </div>
        )}
      </section>
    </div>
  )
}
