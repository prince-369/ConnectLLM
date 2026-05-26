import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor,
  useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates,
  useSortable, verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { motion } from 'framer-motion'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { PageHeader } from '@/components/page-header'

interface FallbackEntry {
  modelDbId: number
  priority: number
  effectivePriority: number
  penalty: number
  rateLimitHits: number
  enabled: boolean
  platform: string
  modelId: string
  displayName: string
  intelligenceRank: number
  speedRank: number
  sizeLabel: string
  rpmLimit: number | null
  rpdLimit: number | null
  monthlyTokenBudget: string
  keyCount: number
}

function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

interface TokenUsageData {
  totalBudget: number
  totalUsed: number
  models: { displayName: string; platform: string; budget: number }[]
}

const platformColors: Record<string, string> = {
  google: '#4285f4', groq: '#f55036', cerebras: '#8b5cf6',
  sambanova: '#14b8a6', nvidia: '#76b900', mistral: '#f59e0b',
  openrouter: '#ec4899', github: '#6e7b8b', cohere: '#d946ef',
  cloudflare: '#f38020', zhipu: '#06b6d4', ollama: '#94a3b8',
  kilo: '#7c3aed', pollinations: '#a855f7', llm7: '#0ea5e9',
  openai: '#10a37f', anthropic: '#d97757', xai: '#e2e8f0',
  deepseek: '#3b82f6', moonshot: '#8b5cf6',
}

function TokenUsageBar({ data }: { data: TokenUsageData }) {
  const { totalBudget, totalUsed, models } = data
  const remaining = Math.max(0, totalBudget - totalUsed)
  const remainingPct = totalBudget > 0 ? Math.round((remaining / totalBudget) * 100) : 0
  const modelsWithWidth = models.map(m => ({
    ...m,
    remainingTokens: totalBudget > 0 ? (m.budget / totalBudget) * remaining : 0,
    widthPct: totalBudget > 0 ? (m.budget / totalBudget) * (remaining / totalBudget) * 100 : 0,
  }))
  const usedPct = totalBudget > 0 ? (totalUsed / totalBudget) * 100 : 0

  return (
    <section className="glow-card rounded-2xl p-5">
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="text-sm font-semibold">Monthly token budget</h2>
        <span className="text-xs text-slate-500 tabular-nums">
          <span className="text-cyan-300 font-semibold">{formatTokens(remaining)}</span>
          {' '}remaining · {remainingPct}% of {formatTokens(totalBudget)}
        </span>
      </div>
      <div className="flex h-2.5 rounded-full overflow-hidden bg-white/6">
        {modelsWithWidth.map((m, i) => (
          <div
            key={i}
            title={`${m.displayName} (${m.platform}) — ${formatTokens(m.remainingTokens)} remaining`}
            style={{ width: `${m.widthPct}%`, backgroundColor: platformColors[m.platform] ?? '#94a3b8' }}
          />
        ))}
        {totalUsed > 0 && (
          <div title={`Used — ${formatTokens(totalUsed)}`}
            className="bg-white/15" style={{ width: `${usedPct}%` }} />
        )}
      </div>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-2 text-xs tabular-nums">
        {modelsWithWidth.map((m, i) => (
          <div key={i} className="flex items-center gap-2 min-w-0">
            <span className="size-2 rounded-sm shrink-0"
              style={{ backgroundColor: platformColors[m.platform] ?? '#94a3b8' }} />
            <span className="truncate text-slate-400">{m.displayName}</span>
            <span className="flex-1" />
            <span className="font-mono text-slate-500">{formatTokens(m.remainingTokens)}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function GrabHandle() {
  return (
    <svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor" className="text-slate-600 group-hover:text-slate-400 transition-colors">
      <circle cx="4" cy="4" r="1.4" /><circle cx="10" cy="4" r="1.4" />
      <circle cx="4" cy="9" r="1.4" /><circle cx="10" cy="9" r="1.4" />
      <circle cx="4" cy="14" r="1.4" /><circle cx="10" cy="14" r="1.4" />
    </svg>
  )
}

function SortableModelRow({
  entry, index, onToggle,
}: {
  entry: FallbackEntry
  index: number
  onToggle: (modelDbId: number, enabled: boolean) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: entry.modelDbId,
  })

  const style = { transform: CSS.Transform.toString(transform), transition }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex items-center gap-3 px-4 py-3.5 border-b border-white/6 last:border-0 transition-colors
        ${isDragging ? 'opacity-40 bg-cyan-400/5' : 'hover:bg-white/3'}
        ${!entry.enabled ? 'opacity-50' : ''}`}
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing shrink-0 p-1 -ml-1 rounded"
        aria-label="Drag to reorder"
      >
        <GrabHandle />
      </button>

      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-cyan-400/18 to-blue-500/10 border border-cyan-400/14 text-[11px] font-bold text-cyan-300 tabular-nums">
        {index + 1}
      </span>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm text-slate-200">{entry.displayName}</span>
          <span className="text-[10px] font-mono text-slate-500 border border-white/10 rounded px-1.5 py-0.5">
            {entry.platform}
          </span>
          {entry.penalty > 0 && (
            <span className="text-[10px] text-amber-400/80">−{entry.penalty} penalty</span>
          )}
        </div>
        <div className="flex flex-wrap gap-3 mt-1 text-[11px] text-slate-500 tabular-nums">
          <span>Intel #{entry.intelligenceRank}</span>
          <span>Speed #{entry.speedRank}</span>
          {entry.rpmLimit && <span>{entry.rpmLimit} rpm</span>}
          {entry.rpdLimit && <span>{entry.rpdLimit} rpd</span>}
          <span>{entry.monthlyTokenBudget} tok/mo</span>
          <span>{entry.keyCount} key{entry.keyCount === 1 ? '' : 's'}</span>
        </div>
      </div>

      <Switch
        checked={entry.enabled}
        onCheckedChange={(checked) => onToggle(entry.modelDbId, checked)}
      />
    </div>
  )
}

export default function FallbackPage() {
  const queryClient = useQueryClient()
  const [localEntries, setLocalEntries] = useState<FallbackEntry[] | null>(null)

  const { data: entries = [], isLoading } = useQuery<FallbackEntry[]>({
    queryKey: ['fallback'],
    queryFn: () => apiFetch('/api/fallback'),
  })

  const { data: tokenUsage } = useQuery<TokenUsageData>({
    queryKey: ['fallback', 'token-usage'],
    queryFn: () => apiFetch('/api/fallback/token-usage'),
  })

  const saveMutation = useMutation({
    mutationFn: (data: { modelDbId: number; priority: number; enabled: boolean }[]) =>
      apiFetch('/api/fallback', { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fallback'] })
      setLocalEntries(null)
    },
  })

  const sortMutation = useMutation({
    mutationFn: (preset: string) =>
      apiFetch(`/api/fallback/sort/${preset}`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fallback'] })
      setLocalEntries(null)
    },
  })

  const allEntries = localEntries ?? entries
  const displayEntries = allEntries.filter(e => e.keyCount > 0)
  const unconfiguredPlatforms = [...new Set(allEntries.filter(e => e.keyCount === 0).map(e => e.platform))]

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = displayEntries.findIndex(e => e.modelDbId === active.id)
    const newIndex = displayEntries.findIndex(e => e.modelDbId === over.id)
    const reorderedVisible = arrayMove(displayEntries, oldIndex, newIndex)
    const unconfigured = allEntries.filter(e => e.keyCount === 0)
    setLocalEntries([
      ...reorderedVisible.map((e, i) => ({ ...e, priority: i + 1 })),
      ...unconfigured.map((e, i) => ({ ...e, priority: reorderedVisible.length + i + 1 })),
    ])
  }

  function handleToggle(modelDbId: number, enabled: boolean) {
    setLocalEntries(allEntries.map(e => e.modelDbId === modelDbId ? { ...e, enabled } : e))
  }

  function handleSave() {
    if (!localEntries) return
    saveMutation.mutate(allEntries.map(e => ({
      modelDbId: e.modelDbId, priority: e.priority, enabled: e.enabled,
    })))
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fallback Chain"
        description="Drag to reorder. Requests try models top-to-bottom until one succeeds."
        actions={
          <div className="flex flex-wrap gap-2">
            {(['intelligence', 'speed', 'budget'] as const).map(preset => (
              <Button
                key={preset}
                variant="outline"
                size="sm"
                onClick={() => sortMutation.mutate(preset)}
                disabled={sortMutation.isPending}
                className="border-white/12 hover:border-cyan-400/30 hover:text-cyan-300 capitalize"
              >
                Sort by {preset}
              </Button>
            ))}
          </div>
        }
      />

      {tokenUsage && tokenUsage.totalBudget > 0 && <TokenUsageBar data={tokenUsage} />}

      {isLoading ? (
        <div className="glow-card rounded-2xl px-5 py-12 text-center text-sm text-slate-500">
          Loading…
        </div>
      ) : displayEntries.length === 0 ? (
        <div className="glow-card rounded-2xl border-dashed px-5 py-12 text-center">
          <p className="text-sm text-slate-500">
            No models available. Add API keys on the{' '}
            <a href="/keys" className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2">Keys page</a> first.
          </p>
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="space-y-4"
        >
          <div className="glow-card rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/7 bg-white/2">
              <span className="text-[10px] uppercase tracking-[0.2em] text-slate-500 font-medium">
                Priority order · {displayEntries.length} models
              </span>
              {localEntries !== null && (
                <span className="text-[10px] text-amber-400/80 flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-amber-400" />
                  Unsaved changes
                </span>
              )}
            </div>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={displayEntries.map(e => e.modelDbId)} strategy={verticalListSortingStrategy}>
                {displayEntries.map((entry, index) => (
                  <SortableModelRow
                    key={entry.modelDbId}
                    entry={entry}
                    index={index}
                    onToggle={handleToggle}
                  />
                ))}
              </SortableContext>
            </DndContext>
          </div>

          {localEntries !== null && (
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setLocalEntries(null)}
                className="border-white/12">
                Discard
              </Button>
              <Button size="sm" onClick={handleSave} disabled={saveMutation.isPending}
                className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold">
                {saveMutation.isPending ? 'Saving…' : 'Save order'}
              </Button>
            </div>
          )}

          {unconfiguredPlatforms.length > 0 && (
            <p className="text-xs text-slate-600 px-1">
              Hidden (no keys configured): {unconfiguredPlatforms.join(', ')}
            </p>
          )}
        </motion.div>
      )}
    </div>
  )
}
