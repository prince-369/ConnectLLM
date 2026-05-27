import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, Edit2, Trash2, ArrowRight, BrainCircuit, Sparkles, LayoutTemplate } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/page-header'
import { formatRelativeTime } from '@/lib/chatStorage'
import {
  getAllSkills, saveSkills, newSkillId, deleteSkillChats,
  SKILL_TEMPLATES,
  type Skill, type SkillTemplate,
} from '@/lib/skillStorage'

export default function SkillsPage() {
  const navigate = useNavigate()
  const [skills, setSkills] = useState<Skill[]>(() => getAllSkills())

  const [showCreate, setShowCreate] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [createName, setCreateName] = useState('')
  const [createDesc, setCreateDesc] = useState('')

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editDesc, setEditDesc] = useState('')

  const [deleteId, setDeleteId] = useState<string | null>(null)

  function persist(updated: Skill[]) {
    setSkills(updated)
    saveSkills(updated)
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!createName.trim()) return
    const skill: Skill = {
      id: newSkillId(),
      name: createName.trim(),
      description: createDesc.trim(),
      instruction: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    persist([skill, ...skills])
    setShowCreate(false)
    setCreateName('')
    setCreateDesc('')
    navigate(`/skills/${skill.id}`)
  }

  function handleUpdate(e: React.FormEvent) {
    e.preventDefault()
    if (!editingId || !editName.trim()) return
    persist(skills.map(s =>
      s.id === editingId
        ? { ...s, name: editName.trim(), description: editDesc.trim(), updatedAt: new Date().toISOString() }
        : s
    ))
    setEditingId(null)
  }

  function startEdit(skill: Skill, e: React.MouseEvent) {
    e.stopPropagation()
    setEditingId(skill.id)
    setEditName(skill.name)
    setEditDesc(skill.description)
  }

  function handleDelete(id: string) {
    persist(skills.filter(s => s.id !== id))
    deleteSkillChats(id)
    setDeleteId(null)
  }

  function createFromTemplate(tpl: SkillTemplate) {
    const skill: Skill = {
      id: newSkillId(),
      name: tpl.name,
      description: tpl.description,
      instruction: tpl.instruction,
      tools: tpl.tools,
      routingMode: tpl.routingMode,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    persist([skill, ...skills])
    setShowTemplates(false)
    navigate(`/skills/${skill.id}`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Skills"
        description="Create custom AI agents with dedicated system instructions."
        actions={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => { setShowTemplates(true); setShowCreate(false); setEditingId(null) }}
              className="border-white/12 hover:border-cyan-400/30 hover:text-cyan-300"
            >
              <LayoutTemplate size={14} className="mr-1.5" />
              Templates
            </Button>
            <Button
              size="sm"
              onClick={() => { setShowCreate(true); setShowTemplates(false); setEditingId(null) }}
              className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold"
            >
              <Plus size={14} className="mr-1.5" />
              New Skill
            </Button>
          </div>
        }
      />

      {/* Templates picker */}
      <AnimatePresence>
        {showTemplates && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="glow-card rounded-2xl p-5 border-violet-400/18"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl p-2 metric-icon-violet">
                  <LayoutTemplate className="size-3.5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold">Skill templates</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Pre-built agents you can clone and customize.</p>
                </div>
              </div>
              <Button
                type="button" variant="ghost" size="sm"
                className="text-slate-400 hover:text-slate-200"
                onClick={() => setShowTemplates(false)}
              >
                Close
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {SKILL_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  onClick={() => createFromTemplate(tpl)}
                  className="text-left glow-card rounded-xl p-4 group hover:border-cyan-400/30 transition-colors"
                >
                  <div className="flex items-start gap-2.5 mb-2">
                    <div className="rounded-lg p-1.5 metric-icon-cyan shrink-0">
                      <BrainCircuit className="size-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-slate-200 truncate">{tpl.name}</p>
                      {tpl.routingMode && tpl.routingMode !== 'auto' && (
                        <span className="text-[10px] uppercase tracking-wider text-cyan-400/80 font-mono">
                          {tpl.routingMode}-mode
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-2">{tpl.description}</p>
                  <div className="mt-2.5 flex items-center gap-1 text-[11px] text-cyan-400 font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                    Use template <ArrowRight size={11} />
                  </div>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create form */}
      <AnimatePresence>
        {showCreate && (
          <motion.form
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.18 }}
            onSubmit={handleCreate}
            className="glow-card rounded-2xl p-5 space-y-4 border-cyan-400/18"
          >
            <div className="flex items-center gap-2.5">
              <div className="rounded-xl p-2 metric-icon-cyan">
                <Sparkles className="size-3.5" />
              </div>
              <h3 className="text-sm font-semibold">Create new skill</h3>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[10px] uppercase tracking-[0.15em] text-slate-500">
                  Skill name <span className="text-rose-400">*</span>
                </Label>
                <Input
                  autoFocus
                  value={createName}
                  onChange={e => setCreateName(e.target.value)}
                  placeholder="e.g. Code Reviewer, Legal Assistant…"
                  className="border-white/12 bg-white/4 focus:border-cyan-400/30"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[10px] uppercase tracking-[0.15em] text-slate-500">
                  Description <span className="text-slate-600">(optional)</span>
                </Label>
                <Input
                  value={createDesc}
                  onChange={e => setCreateDesc(e.target.value)}
                  placeholder="What does this skill do?"
                  className="border-white/12 bg-white/4 focus:border-cyan-400/30"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={!createName.trim()}
                className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold"
              >
                Create & Set Instruction
              </Button>
              <Button
                type="button" variant="ghost" size="sm"
                className="text-slate-400 hover:text-slate-200"
                onClick={() => { setShowCreate(false); setCreateName(''); setCreateDesc('') }}
              >
                Cancel
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Empty state */}
      {skills.length === 0 && !showCreate ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glow-card rounded-2xl p-16 text-center"
        >
          <div className="inline-flex rounded-2xl p-4 metric-icon-violet mb-5">
            <BrainCircuit className="size-8" />
          </div>
          <p className="text-lg font-semibold gradient-text mb-2">No skills yet</p>
          <p className="text-sm text-slate-500 mb-6 max-w-xs mx-auto">
            Create a skill to give AI a custom role with specific instructions it always follows.
          </p>
          <Button
            size="sm"
            onClick={() => setShowCreate(true)}
            className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold"
          >
            <Plus size={14} className="mr-1.5" />
            Create your first skill
          </Button>
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {skills.map((skill, i) => (
            <motion.div
              key={skill.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: i * 0.05 }}
              className="glow-card group relative rounded-2xl p-5 flex flex-col gap-3 cursor-pointer overflow-hidden"
              onClick={() => editingId !== skill.id && navigate(`/skills/${skill.id}`)}
            >
              {editingId === skill.id ? (
                <form onSubmit={handleUpdate} className="flex flex-col gap-2.5" onClick={e => e.stopPropagation()}>
                  <Input
                    autoFocus
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    className="text-sm h-8 border-white/12 bg-white/4"
                  />
                  <Input
                    value={editDesc}
                    onChange={e => setEditDesc(e.target.value)}
                    placeholder="Description (optional)"
                    className="text-sm h-8 border-white/12 bg-white/4"
                  />
                  <div className="flex gap-1.5">
                    <Button type="submit" size="xs" disabled={!editName.trim()}
                      className="bg-cyan-400 text-slate-950 hover:bg-cyan-300 font-semibold">
                      Save
                    </Button>
                    <Button type="button" variant="ghost" size="xs"
                      className="text-slate-400"
                      onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  {/* Top accent line based on instruction state */}
                  <div className={`absolute inset-x-0 top-0 h-0.5 rounded-t-2xl transition-opacity ${
                    skill.instruction
                      ? 'bg-linear-to-r from-cyan-400/50 via-blue-400/30 to-transparent'
                      : 'bg-linear-to-r from-amber-400/40 via-amber-400/20 to-transparent'
                  }`} />

                  <div className="flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`rounded-lg p-1.5 shrink-0 ${skill.instruction ? 'metric-icon-cyan' : 'metric-icon-amber'}`}>
                          <BrainCircuit className="size-3.5" />
                        </div>
                        <h3 className="font-semibold text-sm text-slate-200 truncate">{skill.name}</h3>
                      </div>
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          onClick={e => startEdit(skill, e)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-white/8 transition-colors"
                          title="Edit name/description"
                        >
                          <Edit2 size={12} />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); setDeleteId(skill.id) }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-white/8 transition-colors"
                          title="Delete skill"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {skill.description && (
                      <p className="text-xs text-slate-500 mt-2 line-clamp-2 ml-8">{skill.description}</p>
                    )}

                    {!skill.instruction && (
                      <p className="text-[11px] text-amber-400/70 mt-2 ml-8 flex items-center gap-1">
                        <span>⚠</span> Instruction not set
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between mt-1">
                    <span className="text-[10px] text-slate-600">{formatRelativeTime(skill.createdAt)}</span>
                    <div className="flex items-center gap-1 text-[11px] text-cyan-400 font-medium">
                      Open <ArrowRight size={11} />
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          ))}
        </div>
      )}

      {/* Delete dialog */}
      <AnimatePresence>
        {deleteId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
            onClick={() => setDeleteId(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 8 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 8 }}
              transition={{ duration: 0.18 }}
              className="glass rounded-2xl p-6 max-w-sm w-full mx-4 shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <h3 className="text-base font-semibold mb-1.5">Delete skill?</h3>
              <p className="text-sm text-slate-500 mb-5">
                "<span className="text-slate-300">{skills.find(s => s.id === deleteId)?.name}</span>" and all its chat history will be permanently deleted.
              </p>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={() => setDeleteId(null)}
                  className="border-white/12">
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="bg-rose-500/80 hover:bg-rose-500 text-white border-0"
                  onClick={() => handleDelete(deleteId)}
                >
                  Delete
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
