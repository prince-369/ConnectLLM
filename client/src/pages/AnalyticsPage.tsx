import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, Legend,
} from 'recharts'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { PageHeader } from '@/components/page-header'

type TimeRange = '24h' | '7d' | '30d'

function formatTokens(n?: number): string {
  if (!n) return '0'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

const axisStyle = { fontSize: 11, fill: '#6e85ad' } as const
const gridColor = 'rgba(90,130,220,0.09)'

const tooltipStyle = {
  backgroundColor: '#070d1c',
  border: '1px solid rgba(90,130,220,0.22)',
  borderRadius: 10,
  fontSize: 12,
  color: '#dce8ff',
  boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
}

function StatCard({ label, value, accent }: { label: string; value: string | number; accent?: string }) {
  return (
    <div className="glow-card rounded-2xl px-4 py-4">
      <p className="text-[9px] uppercase tracking-[0.2em] text-slate-500">{label}</p>
      <p className={`text-2xl font-bold tabular-nums mt-2 ${accent ?? 'cyan-gradient-text'}`}>{value}</p>
    </div>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="glow-card rounded-2xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-white/7">
        <h3 className="text-sm font-semibold text-slate-300">{title}</h3>
      </div>
      <div className="p-5">{children}</div>
    </div>
  )
}

const emptyState = (
  <div className="flex items-center justify-center py-10">
    <p className="text-sm text-slate-500">No data yet</p>
  </div>
)

export default function AnalyticsPage() {
  const [range, setRange] = useState<TimeRange>('7d')

  const { data: summary } = useQuery({
    queryKey: ['analytics', 'summary', range],
    queryFn: () => apiFetch<any>(`/api/analytics/summary?range=${range}`),
  })
  const { data: byPlatform = [] } = useQuery({
    queryKey: ['analytics', 'by-platform', range],
    queryFn: () => apiFetch<any[]>(`/api/analytics/by-platform?range=${range}`),
  })
  const { data: timeline = [] } = useQuery({
    queryKey: ['analytics', 'timeline', range],
    queryFn: () => apiFetch<any[]>(`/api/analytics/timeline?range=${range}`),
  })
  const { data: byModel = [] } = useQuery({
    queryKey: ['analytics', 'by-model', range],
    queryFn: () => apiFetch<any[]>(`/api/analytics/by-model?range=${range}`),
  })
  const { data: errors = [] } = useQuery({
    queryKey: ['analytics', 'errors', range],
    queryFn: () => apiFetch<any[]>(`/api/analytics/errors?range=${range}`),
  })
  const { data: errorDist } = useQuery({
    queryKey: ['analytics', 'error-distribution', range],
    queryFn: () => apiFetch<{ byCategory: any[]; byPlatform: any[]; detailed: any[] }>(`/api/analytics/error-distribution?range=${range}`),
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Request volume, latency, token usage, and failures."
        actions={
          <div className="flex gap-1 rounded-xl border border-white/10 bg-white/4 p-1">
            {(['24h', '7d', '30d'] as TimeRange[]).map(r => (
              <Button
                key={r}
                variant={range === r ? 'secondary' : 'ghost'}
                size="xs"
                onClick={() => setRange(r)}
                className={range === r ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/20' : 'text-slate-400'}
              >
                {r}
              </Button>
            ))}
          </div>
        }
      />

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard label="Requests" value={summary?.totalRequests ?? 0} />
        <StatCard label="Success rate" value={`${summary?.successRate ?? 0}%`} accent="text-emerald-400" />
        <StatCard label="Input tokens" value={formatTokens(summary?.totalInputTokens)} />
        <StatCard label="Output tokens" value={formatTokens(summary?.totalOutputTokens)} />
        <StatCard label="Avg latency" value={`${summary?.avgLatencyMs ?? 0} ms`} accent="violet-gradient-text" />
        <StatCard label="Est. savings" value={`$${summary?.estimatedCostSavings ?? '0.00'}`} accent="text-amber-400" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel title="Requests by provider">
          {byPlatform.length === 0 ? emptyState : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={byPlatform} margin={{ top: 6, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 5" stroke={gridColor} vertical={false} />
                <XAxis dataKey="platform" tick={axisStyle} tickLine={false} axisLine={false} />
                <YAxis tick={axisStyle} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(51,214,190,0.05)' }} />
                <Bar dataKey="requests" fill="url(#cyanBar)" radius={[5, 5, 0, 0]} />
                <defs>
                  <linearGradient id="cyanBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#33d6be" stopOpacity={0.85} />
                    <stop offset="100%" stopColor="#33d6be" stopOpacity={0.30} />
                  </linearGradient>
                </defs>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title="Avg latency by provider">
          {byPlatform.length === 0 ? emptyState : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={byPlatform} margin={{ top: 6, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 5" stroke={gridColor} vertical={false} />
                <XAxis dataKey="platform" tick={axisStyle} tickLine={false} axisLine={false} />
                <YAxis unit="ms" tick={axisStyle} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(74,168,255,0.05)' }} />
                <Bar dataKey="avgLatencyMs" name="Latency (ms)" fill="url(#blueBar)" radius={[5, 5, 0, 0]} />
                <defs>
                  <linearGradient id="blueBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4aa8ff" stopOpacity={0.85} />
                    <stop offset="100%" stopColor="#4aa8ff" stopOpacity={0.30} />
                  </linearGradient>
                </defs>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <div className="lg:col-span-2">
          <Panel title="Requests over time">
            {timeline.length === 0 ? emptyState : (
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={timeline} margin={{ top: 6, right: 4, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 5" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="timestamp" tick={axisStyle} tickLine={false} axisLine={false} />
                  <YAxis tick={axisStyle} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#6e85ad' }} iconType="line" />
                  <Line type="monotone" dataKey="successCount" name="Success" stroke="#33d6be" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="failureCount" name="Failures" stroke="#ff4f6e" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </Panel>
        </div>

        <div className="lg:col-span-2">
          <Panel title="Per-model breakdown">
            {byModel.length === 0 ? emptyState : (
              <div className="max-h-[360px] overflow-y-auto -mx-5">
                <Table>
                  <TableHeader>
                    <TableRow className="border-white/7">
                      <TableHead className="pl-5 text-slate-400">Model</TableHead>
                      <TableHead className="text-slate-400">Provider</TableHead>
                      <TableHead className="text-right text-slate-400">Requests</TableHead>
                      <TableHead className="text-right text-slate-400">Success</TableHead>
                      <TableHead className="text-right text-slate-400">Latency</TableHead>
                      <TableHead className="text-right text-slate-400">In tokens</TableHead>
                      <TableHead className="text-right pr-5 text-slate-400">Out tokens</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {byModel.map((m: any, i: number) => (
                      <TableRow key={i} className="border-white/6 hover:bg-white/3">
                        <TableCell className="pl-5 text-sm font-medium">{m.displayName}</TableCell>
                        <TableCell className="text-xs text-slate-500">{m.platform}</TableCell>
                        <TableCell className="text-right tabular-nums text-slate-300">{m.requests}</TableCell>
                        <TableCell className="text-right tabular-nums text-emerald-400">{m.successRate}%</TableCell>
                        <TableCell className="text-right tabular-nums text-slate-400">{m.avgLatencyMs} ms</TableCell>
                        <TableCell className="text-right tabular-nums text-slate-400">{formatTokens(m.totalInputTokens)}</TableCell>
                        <TableCell className="text-right tabular-nums pr-5 text-slate-400">{formatTokens(m.totalOutputTokens)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>
        </div>

        <Panel title="Errors by provider">
          {!errorDist?.byPlatform?.length ? (
            <div className="flex items-center justify-center py-10">
              <p className="text-sm text-emerald-400/70">No errors — all clear</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={errorDist.byPlatform} margin={{ top: 6, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 5" stroke={gridColor} vertical={false} />
                <XAxis dataKey="platform" tick={axisStyle} tickLine={false} axisLine={false} />
                <YAxis tick={axisStyle} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(255,79,110,0.05)' }} />
                <Bar dataKey="count" fill="url(#redBar)" radius={[5, 5, 0, 0]} />
                <defs>
                  <linearGradient id="redBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ff4f6e" stopOpacity={0.85} />
                    <stop offset="100%" stopColor="#ff4f6e" stopOpacity={0.30} />
                  </linearGradient>
                </defs>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title="Recent errors">
          {errors.length === 0 ? (
            <div className="flex items-center justify-center py-10">
              <p className="text-sm text-emerald-400/70">No recent errors</p>
            </div>
          ) : (
            <div className="max-h-[240px] overflow-y-auto -mx-5">
              <Table>
                <TableHeader>
                  <TableRow className="border-white/7">
                    <TableHead className="pl-5 text-slate-400">Provider</TableHead>
                    <TableHead className="text-slate-400">Message</TableHead>
                    <TableHead className="text-right pr-5 text-slate-400">Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {errors.slice(0, 20).map((e: any) => (
                    <TableRow key={e.id} className="border-white/6 hover:bg-white/3">
                      <TableCell className="pl-5 text-xs text-slate-300">{e.platform}</TableCell>
                      <TableCell className="text-xs text-rose-300/80 max-w-[200px] truncate">{e.error}</TableCell>
                      <TableCell className="text-right text-xs text-slate-500 tabular-nums pr-5">
                        {new Date(e.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
