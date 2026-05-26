import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Plus, Trash2, Copy, Check, Paperclip, X, MessageSquare, ImageIcon,
  Globe, FileText, Edit2, Eye, ArrowLeft, Upload,
} from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import {
  newChatId, newMsgId, deriveChatTitle,
  formatRelativeTime, compressImage, formatFileSize,
  type StoredImage, type StoredDocument, type StoredMessage, type ChatSession,
} from '@/lib/chatStorage'
import { modelSupportsVision } from '@/lib/visionModels'
import { readDocument, canReadDocument } from '@/lib/documentReader'
import {
  getAllSkills, saveSkills, getSkillChats, saveSkillChats,
  type Skill,
} from '@/lib/skillStorage'

// ── Types ─────────────────────────────────────────────────────────────────────

interface FallbackEntry {
  modelDbId: number
  platform: string
  modelId: string
  displayName: string
  enabled: boolean
  keyCount: number
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function toApiMessages(msgs: StoredMessage[], systemInstruction: string) {
  const result: unknown[] = []
  if (systemInstruction.trim()) {
    result.push({ role: 'system', content: systemInstruction.trim() })
  }
  for (const m of msgs) {
    if (m.role === 'user') {
      const hasImages = m.images && m.images.length > 0
      const hasDocs = m.documents && m.documents.length > 0

      if (hasImages) {
        const parts: unknown[] = []
        let textContent = m.content || ''
        if (hasDocs) {
          const docBlock = m.documents!.map(d => `[File: ${d.name}]\n${d.text}`).join('\n\n---\n\n')
          textContent = textContent ? `${textContent}\n\n${docBlock}` : docBlock
        }
        if (textContent) parts.push({ type: 'text', text: textContent })
        for (const img of m.images!) {
          parts.push({ type: 'image_url', image_url: { url: img.dataUrl } })
        }
        result.push({ role: 'user', content: parts })
        continue
      }

      if (hasDocs) {
        const docBlock = m.documents!.map(d => `[File: ${d.name}]\n${d.text}`).join('\n\n---\n\n')
        const fullText = m.content ? `${m.content}\n\n${docBlock}` : docBlock
        result.push({ role: 'user', content: fullText })
        continue
      }
    }
    result.push({ role: m.role, content: m.content })
  }
  return result
}

function parseMeta(
  routedVia: string | null,
  fallbackAttempts: string | null,
  latency: number,
): StoredMessage['meta'] {
  const meta: StoredMessage['meta'] = { latency }
  if (routedVia) {
    const [platform, ...rest] = routedVia.split('/')
    meta.platform = platform
    meta.model = rest.join('/')
  }
  if (fallbackAttempts) meta.fallbackAttempts = parseInt(fallbackAttempts)
  return meta
}

// ── Sub-components ────────────────────────────────────────────────────────────

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editVal, setEditVal] = useState(code)
  const taRef = useRef<HTMLTextAreaElement>(null)

  function copyCode() {
    navigator.clipboard.writeText(editing ? editVal : code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  function toggleEdit() {
    if (!editing) {
      setEditVal(code)
      setTimeout(() => {
        if (taRef.current) {
          taRef.current.style.height = 'auto'
          taRef.current.style.height = taRef.current.scrollHeight + 'px'
          taRef.current.focus()
        }
      }, 0)
    }
    setEditing(e => !e)
  }

  return (
    <div className="my-2 rounded-xl overflow-hidden border border-white/10">
      <div className="flex items-center justify-between bg-black/40 px-3 py-1.5">
        <span className="text-xs font-mono text-slate-500">{lang || 'code'}</span>
        <div className="flex items-center gap-2">
          <button onClick={toggleEdit} title={editing ? 'View' : 'Edit'} className="text-slate-500 hover:text-slate-200 transition-colors">
            {editing ? <Eye size={12} /> : <Edit2 size={12} />}
          </button>
          <button onClick={copyCode} className="text-slate-500 hover:text-slate-200 transition-colors">
            {copied ? <Check size={12} /> : <Copy size={12} />}
          </button>
        </div>
      </div>
      {editing ? (
        <textarea
          ref={taRef}
          value={editVal}
          onChange={e => setEditVal(e.target.value)}
          onInput={e => {
            const el = e.target as HTMLTextAreaElement
            el.style.height = 'auto'
            el.style.height = el.scrollHeight + 'px'
          }}
          spellCheck={false}
          className="w-full bg-black/25 p-3 text-xs font-mono leading-relaxed resize-none focus:outline-none focus:ring-1 focus:ring-cyan-300/30 border-0 min-h-12"
        />
      ) : (
        <pre className="bg-black/30 p-3 overflow-x-auto text-xs font-mono leading-relaxed">
          <code>{code}</code>
        </pre>
      )}
    </div>
  )
}

function MessageContent({ content }: { content: string }) {
  const parts = content.split(/(```[\s\S]*?```)/g)
  return (
    <div>
      {parts.map((part, i) => {
        if (part.startsWith('```')) {
          const newline = part.indexOf('\n')
          const lang = newline > 3 ? part.slice(3, newline).trim() : ''
          const code = newline > 0 ? part.slice(newline + 1).replace(/```$/, '') : part.slice(3).replace(/```$/, '')
          return <CodeBlock key={i} lang={lang} code={code} />
        }
        const inlineParts = part.split(/(`[^`\n]+`)/g)
        return (
          <span key={i}>
            {inlineParts.map((ip, j) => {
              if (ip.startsWith('`') && ip.endsWith('`') && ip.length > 2) {
                return (
                  <code key={j} className="bg-black/30 px-1 py-0.5 rounded text-[0.82em] font-mono border border-white/10">
                    {ip.slice(1, -1)}
                  </code>
                )
              }
              return <span key={j} className="whitespace-pre-wrap">{ip}</span>
            })}
          </span>
        )
      })}
    </div>
  )
}

function MessageBubble({
  message,
  isCopied,
  onCopy,
}: {
  message: StoredMessage
  isCopied: boolean
  onCopy: () => void
}) {
  const isUser = message.role === 'user'
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} group/msg`}>
      <div className={`max-w-[80%] flex flex-col gap-1 ${isUser ? 'items-end' : 'items-start'}`}>
        {isUser && message.documents && message.documents.length > 0 && (
          <div className="flex gap-1.5 flex-wrap justify-end mb-1">
            {message.documents.map(doc => (
              <div key={doc.id} className="flex items-center gap-1.5 bg-white/8 border border-white/15 rounded-lg px-2.5 py-1 text-xs max-w-52">
                {doc.type === 'web'
                  ? <Globe size={11} className="shrink-0 text-cyan-400" />
                  : <FileText size={11} className="shrink-0 text-cyan-400" />
                }
                <span className="truncate font-medium">{doc.name}</span>
                <span className="text-slate-500 shrink-0">· {formatFileSize(doc.size)}</span>
              </div>
            ))}
          </div>
        )}
        {isUser && message.images && message.images.length > 0 && (
          <div className="flex gap-1.5 flex-wrap justify-end mb-1">
            {message.images.map(img => (
              <img key={img.id} src={img.dataUrl} alt={img.name} className="max-h-52 max-w-52 rounded-xl object-cover border border-white/20" />
            ))}
          </div>
        )}
        {(message.content || !isUser) && (
          <div className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${isUser ? 'bg-cyan-300/85 text-cyan-950' : 'border border-white/10 bg-white/6 text-slate-200'}`}>
            {isUser
              ? <div className="whitespace-pre-wrap">{message.content}</div>
              : <MessageContent content={message.content} />
            }
            {!isUser && message.meta && (
              <div className="flex items-center gap-2 mt-2 flex-wrap text-[11px] opacity-60 tabular-nums">
                {message.meta.platform && <span>{message.meta.platform}</span>}
                {message.meta.model && <span className="font-mono truncate max-w-40">{message.meta.model}</span>}
                {message.meta.latency != null && <span>· {message.meta.latency} ms</span>}
                {!!message.meta.fallbackAttempts && (
                  <span>· {message.meta.fallbackAttempts} fallback{message.meta.fallbackAttempts > 1 ? 's' : ''}</span>
                )}
              </div>
            )}
          </div>
        )}
        <button
          onClick={onCopy}
          title="Copy"
          className="opacity-0 group-hover/msg:opacity-100 transition-opacity flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-200 px-1 py-0.5 rounded"
        >
          {isCopied ? <Check size={11} /> : <Copy size={11} />}
          {isCopied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

function ChatListItem({
  chat,
  isActive,
  onSelect,
  onDelete,
}: {
  chat: ChatSession
  isActive: boolean
  onSelect: () => void
  onDelete: () => void
}) {
  return (
    <div
      className={`group/chat flex items-center gap-2 rounded-xl px-3 py-2 cursor-pointer transition-all select-none ${
        isActive
          ? 'border border-cyan-300/30 bg-cyan-300/8 text-cyan-100'
          : 'border border-transparent text-slate-300/90 hover:bg-white/5 hover:text-slate-100'
      }`}
      onClick={onSelect}
    >
      <MessageSquare size={13} className="shrink-0 opacity-60" />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] truncate leading-tight">{chat.title}</p>
        <p className="text-[11px] text-slate-500 mt-0.5">{formatRelativeTime(chat.updatedAt)}</p>
      </div>
      <button
        title="Delete chat"
        onClick={e => { e.stopPropagation(); onDelete() }}
        className="shrink-0 opacity-0 group-hover/chat:opacity-100 text-slate-500 hover:text-rose-400 transition-all p-1 rounded"
      >
        <Trash2 size={13} />
      </button>
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="flex justify-start">
      <div className="rounded-2xl border border-white/10 bg-white/6 px-4 py-3">
        <div className="flex gap-1">
          {[0, 150, 300].map(delay => (
            <span
              key={delay}
              className="size-1.5 rounded-full bg-slate-500/60 animate-bounce"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

function ConfirmDialog({
  message,
  onConfirm,
  onCancel,
}: {
  message: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onCancel}>
      <div className="glass rounded-2xl p-6 max-w-sm w-full mx-4 shadow-2xl" onClick={e => e.stopPropagation()}>
        <h3 className="text-base font-semibold mb-1">Delete chat?</h3>
        <p className="text-sm text-slate-500 mb-5">{message}</p>
        <div className="flex gap-2 justify-end">
          <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
          <Button size="sm" className="bg-red-500/80 hover:bg-red-500 text-white border-0" onClick={onConfirm}>Delete</Button>
        </div>
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function SkillDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [skillsList, setSkillsList] = useState(() => getAllSkills())
  const skill: Skill | null = skillsList.find(s => s.id === id) ?? null

  useEffect(() => {
    if (skillsList.length > 0 && !skill) navigate('/skills', { replace: true })
  }, [skill, skillsList.length, navigate])

  // ── Instruction ─────────────────────────────────────────────────────────────

  const [instructionDraft, setInstructionDraft] = useState(() => skill?.instruction ?? '')
  const [editingInstruction, setEditingInstruction] = useState(() => !skill?.instruction)
  const instructionFileRef = useRef<HTMLInputElement>(null)

  function saveInstruction() {
    if (!skill || !instructionDraft.trim()) return
    const updated = skillsList.map(s =>
      s.id === skill.id
        ? { ...s, instruction: instructionDraft.trim(), updatedAt: new Date().toISOString() }
        : s
    )
    setSkillsList(updated)
    saveSkills(updated)
    setEditingInstruction(false)
  }

  async function importInstructionFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsText(file)
    })
    setInstructionDraft(text.slice(0, 500_000))
  }

  // ── Chat ────────────────────────────────────────────────────────────────────

  const [chats, setChats] = useState<ChatSession[]>(() => id ? getSkillChats(id) : [])
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    if (!id) return null
    return getSkillChats(id)[0]?.id ?? null
  })

  const [input, setInput] = useState('')
  const [attachedImages, setAttachedImages] = useState<StoredImage[]>([])
  const [attachedDocuments, setAttachedDocuments] = useState<StoredDocument[]>([])
  const [loading, setLoading] = useState(false)
  const [fetchingUrls, setFetchingUrls] = useState(false)
  const [streamMode, setStreamMode] = useState(true)
  const [selectedModel, setSelectedModel] = useState('auto')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [visionNotice, setVisionNotice] = useState<string | null>(null)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const detectedUrls = useMemo(() => {
    const matches = input.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/g) ?? []
    return [...new Set(matches)].slice(0, 5)
  }, [input])

  const { data: keyData } = useQuery<{ apiKey: string }>({
    queryKey: ['unified-key'],
    queryFn: () => apiFetch('/api/settings/api-key'),
  })

  const { data: fallbackEntries = [] } = useQuery<FallbackEntry[]>({
    queryKey: ['fallback'],
    queryFn: () => apiFetch('/api/fallback'),
  })

  const availableModels = fallbackEntries.filter(e => e.keyCount > 0 && e.enabled)
  const activeChat = chats.find(c => c.id === activeChatId) ?? null
  const messages = activeChat?.messages ?? []
  const sortedChats = [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  useEffect(() => {
    if (!id) return
    const t = setTimeout(() => saveSkillChats(id, chats), 400)
    return () => clearTimeout(t)
  }, [chats, id])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, loading])

  useEffect(() => {
    async function handlePaste(e: ClipboardEvent) {
      const items = Array.from(e.clipboardData?.items ?? [])
      const imageItems = items.filter(item => item.type.startsWith('image/'))
      if (imageItems.length === 0) return
      e.preventDefault()
      const compressed = await Promise.all(
        imageItems.slice(0, 4).map(item => {
          const file = item.getAsFile()
          return file ? compressImage(file) : null
        })
      )
      setAttachedImages(prev => [...prev, ...(compressed.filter(Boolean) as StoredImage[])].slice(0, 4))
    }
    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [])

  function createNewChat() {
    const chat: ChatSession = {
      id: newChatId(),
      title: 'New chat',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    }
    setChats(prev => [chat, ...prev])
    setActiveChatId(chat.id)
    setInput('')
    setAttachedImages([])
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  function handleDeleteChat(chatId: string) {
    setChats(prev => prev.filter(c => c.id !== chatId))
    if (activeChatId === chatId) {
      setActiveChatId(chats.filter(c => c.id !== chatId)[0]?.id ?? null)
    }
    setConfirmDeleteId(null)
  }

  async function handleFileUpload(files: FileList | null) {
    if (!files) return
    const all = Array.from(files)
    const imageFiles = all.filter(f => f.type.startsWith('image/')).slice(0, 4)
    const docFiles = all.filter(f => !f.type.startsWith('image/') && canReadDocument(f)).slice(0, 5)
    if (imageFiles.length > 0) {
      const compressed = await Promise.all(imageFiles.map(compressImage))
      setAttachedImages(prev => [...prev, ...compressed].slice(0, 4))
    }
    if (docFiles.length > 0) {
      const docs = await Promise.all(docFiles.map(readDocument))
      setAttachedDocuments(prev => [...prev, ...docs].slice(0, 5))
    }
  }

  async function handleFetchUrls() {
    if (detectedUrls.length === 0 || fetchingUrls) return
    setFetchingUrls(true)
    try {
      const results = await Promise.allSettled(
        detectedUrls.map(url =>
          apiFetch<{ url: string; title: string; text: string }>('/api/fetch-url', {
            method: 'POST',
            body: JSON.stringify({ url }),
          })
        )
      )
      const docs: StoredDocument[] = results
        .map((r, i) => {
          if (r.status === 'rejected') return null
          const { url, title, text } = r.value
          return {
            id: `url-${Date.now()}-${Math.random().toString(16).slice(2)}`,
            name: title || detectedUrls[i],
            type: 'web' as const,
            text: `[Web page: ${title || url}]\nURL: ${url}\n\n${text}`,
            size: text.length,
          }
        })
        .filter(Boolean) as StoredDocument[]
      if (docs.length > 0) setAttachedDocuments(prev => [...prev, ...docs].slice(0, 5))
    } finally {
      setFetchingUrls(false)
    }
  }

  async function copyMessage(text: string, msgId: string) {
    await navigator.clipboard.writeText(text)
    setCopiedId(msgId)
    setTimeout(() => setCopiedId(null), 1500)
  }

  const handleSend = useCallback(async () => {
    const text = input.trim()
    if ((!text && attachedImages.length === 0 && attachedDocuments.length === 0) || loading || !skill) return

    let modelToUse = selectedModel
    const hasImages = attachedImages.length > 0

    if (hasImages && modelToUse !== 'auto') {
      const entry = availableModels.find(m => m.modelId === modelToUse)
      if (entry && !modelSupportsVision(entry.platform, entry.modelId)) {
        const visionEntry = availableModels.find(m => modelSupportsVision(m.platform, m.modelId))
        if (visionEntry) {
          modelToUse = visionEntry.modelId
          setVisionNotice(`Auto-switched to ${visionEntry.displayName} for image analysis`)
        } else {
          modelToUse = 'auto'
          setVisionNotice('Auto mode activated for image analysis')
        }
        setTimeout(() => setVisionNotice(null), 4000)
      }
    }

    let chatId = activeChatId
    let baseMessages = messages
    if (!chatId) {
      const newChat: ChatSession = {
        id: newChatId(),
        title: 'New chat',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messages: [],
      }
      setChats(prev => [newChat, ...prev])
      setActiveChatId(newChat.id)
      chatId = newChat.id
      baseMessages = []
    }

    const userMsgId = newMsgId()
    const assistantMsgId = newMsgId()
    const hasDocs = attachedDocuments.length > 0

    const userMsg: StoredMessage = {
      id: userMsgId,
      role: 'user',
      content: text,
      images: hasImages ? [...attachedImages] : undefined,
      documents: hasDocs ? [...attachedDocuments] : undefined,
      createdAt: new Date().toISOString(),
    }

    const assistantMsg: StoredMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
    }

    const currentMsgs = [...baseMessages, userMsg]
    const finalChatId = chatId

    setChats(prev => prev.map(c => {
      if (c.id !== finalChatId) return c
      return {
        ...c,
        messages: [...c.messages, userMsg, assistantMsg],
        title: deriveChatTitle([...c.messages, userMsg]),
        updatedAt: new Date().toISOString(),
      }
    }))
    setInput('')
    setAttachedImages([])
    setAttachedDocuments([])
    setLoading(true)
    setTimeout(() => inputRef.current?.focus(), 0)

    function patchAssistant(updater: (m: StoredMessage) => StoredMessage) {
      setChats(prev => prev.map(c => {
        if (c.id !== finalChatId) return c
        return { ...c, messages: c.messages.map(m => m.id === assistantMsgId ? updater(m) : m) }
      }))
    }

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (keyData?.apiKey) headers['Authorization'] = `Bearer ${keyData.apiKey}`

      const body: Record<string, unknown> = {
        messages: toApiMessages(currentMsgs, skill.instruction),
        stream: streamMode,
      }
      if (modelToUse !== 'auto') body.model = modelToUse

      const base = import.meta.env.BASE_URL.replace(/\/$/, '')
      const start = Date.now()
      const res = await fetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })

      const latency = Date.now() - start
      const routedVia = res.headers.get('X-Routed-Via')
      const fallbackAttempts = res.headers.get('X-Fallback-Attempts')

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }))
        patchAssistant(m => ({ ...m, content: `Error: ${err.error?.message ?? 'Unknown error'}` }))
        return
      }

      if (streamMode) {
        const reader = res.body?.getReader()
        if (!reader) throw new Error('Missing stream body')
        const decoder = new TextDecoder()
        let buffer = ''
        let streamedText = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })

          while (true) {
            const idx = buffer.indexOf('\n\n')
            if (idx === -1) break
            const block = buffer.slice(0, idx)
            buffer = buffer.slice(idx + 2)

            for (const line of block.split('\n')) {
              const trimmed = line.trim()
              if (!trimmed.startsWith('data:')) continue
              const payload = trimmed.slice(5).trim()
              if (payload === '[DONE]') continue

              let chunk: { error?: { message?: string }; choices?: { delta?: { content?: string } }[] }
              try { chunk = JSON.parse(payload) } catch { continue }

              if (chunk.error?.message) throw new Error(chunk.error.message)

              const delta = chunk.choices?.[0]?.delta?.content
              if (typeof delta === 'string' && delta.length > 0) {
                streamedText += delta
                patchAssistant(m => ({ ...m, content: m.content + delta }))
              }
            }
          }
        }

        if (!streamedText) patchAssistant(m => ({ ...m, content: '[No content returned]' }))
        patchAssistant(m => ({ ...m, meta: parseMeta(routedVia, fallbackAttempts, latency) }))
        setChats(prev => prev.map(c => c.id === finalChatId ? { ...c, updatedAt: new Date().toISOString() } : c))
      } else {
        const data = await res.json()
        const content = data.choices?.[0]?.message?.content ?? JSON.stringify(data, null, 2)
        patchAssistant(m => ({ ...m, content, meta: parseMeta(routedVia, fallbackAttempts, latency) }))
        setChats(prev => prev.map(c => c.id === finalChatId ? { ...c, updatedAt: new Date().toISOString() } : c))
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      patchAssistant(m => ({ ...m, content: `Error: ${msg}` }))
    } finally {
      setLoading(false)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, attachedImages, attachedDocuments, loading, selectedModel, activeChatId, messages, streamMode, keyData, availableModels, skill])

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  if (!skill) return null

  const activeModelLabel = selectedModel === 'auto'
    ? 'Auto (fallback chain)'
    : availableModels.find(m => m.modelId === selectedModel)?.displayName ?? selectedModel

  const instructionWordCount = instructionDraft.trim().split(/\s+/).filter(Boolean).length

  return (
    <div className="flex h-[calc(100vh-8rem)] gap-3 overflow-hidden">

      {/* ── Sidebar ───────────────────────────────────────────────────────────── */}
      <aside className="hidden md:flex w-56 shrink-0 flex-col gap-2">
        <button
          onClick={() => navigate('/skills')}
          className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2.5 text-sm transition-colors text-left text-slate-500 hover:text-slate-200"
        >
          <ArrowLeft size={14} className="shrink-0" />
          <span>All Skills</span>
        </button>

        <button
          onClick={createNewChat}
          disabled={editingInstruction || !skill.instruction}
          className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2.5 text-sm transition-colors text-left disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus size={14} className="shrink-0" />
          <span>New chat</span>
        </button>

        <div className="flex-1 overflow-y-auto space-y-0.5 pr-0.5 min-h-0">
          {sortedChats.length === 0 ? (
            <p className="text-xs text-slate-500 px-3 pt-2">No chats yet</p>
          ) : (
            sortedChats.map(chat => (
              <ChatListItem
                key={chat.id}
                chat={chat}
                isActive={chat.id === activeChatId}
                onSelect={() => setActiveChatId(chat.id)}
                onDelete={() => setConfirmDeleteId(chat.id)}
              />
            ))
          )}
        </div>
      </aside>

      {/* ── Main ─────────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col gap-3 min-w-0 overflow-hidden">

        {/* Instruction panel */}
        {editingInstruction ? (
          <div className="glow-card rounded-2xl p-5 shrink-0 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold">Set Instruction — {skill.name}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  This becomes the system prompt for every conversation. The AI will follow it exclusively.
                </p>
              </div>
              {skill.instruction && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => { setInstructionDraft(skill.instruction); setEditingInstruction(false) }}
                >
                  Cancel
                </Button>
              )}
            </div>

            <textarea
              autoFocus
              value={instructionDraft}
              onChange={e => setInstructionDraft(e.target.value)}
              placeholder="Describe the AI's role, behavior, tone, and limitations in detail…"
              className="w-full min-h-52 max-h-[50vh] rounded-xl border border-white/15 bg-black/20 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-300/50 resize-y leading-relaxed"
            />

            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <input
                  ref={instructionFileRef}
                  type="file"
                  accept=".txt,.md"
                  className="hidden"
                  onChange={importInstructionFile}
                />
                <Button variant="ghost" size="sm" onClick={() => instructionFileRef.current?.click()}>
                  <Upload size={13} className="mr-1.5" />
                  Import .txt / .md
                </Button>
                {instructionDraft.trim() && (
                  <span className="text-xs text-slate-500 tabular-nums">
                    {instructionWordCount.toLocaleString()} words · {instructionDraft.length.toLocaleString()} chars
                  </span>
                )}
              </div>
              <Button
                size="sm"
                disabled={!instructionDraft.trim()}
                onClick={saveInstruction}
                className="bg-cyan-300 text-cyan-950 hover:bg-cyan-200"
              >
                Save & Start Chat
              </Button>
            </div>
          </div>
        ) : (
          <div className="glow-card rounded-2xl px-4 py-2.5 shrink-0 flex items-center gap-3">
            <span className="size-2 rounded-full bg-emerald-400 shrink-0" />
            <p className="text-xs text-slate-500 flex-1 truncate">
              Instruction set · {skill.instruction.trim().split(/\s+/).filter(Boolean).length.toLocaleString()} words
            </p>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => { setInstructionDraft(skill.instruction); setEditingInstruction(true) }}
            >
              <Edit2 size={12} className="mr-1" />
              Edit
            </Button>
          </div>
        )}

        {/* Chat — only visible once instruction is saved */}
        {!editingInstruction && skill.instruction && (
          <div className="glow-card flex-1 flex flex-col rounded-2xl overflow-hidden min-w-0">

            {/* Top bar */}
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/10 shrink-0">
              <button
                onClick={createNewChat}
                className="md:hidden text-slate-500 hover:text-slate-200 transition-colors"
                title="New chat"
              >
                <Plus size={16} />
              </button>

              <div className="flex flex-col leading-tight shrink-0">
                <span className="text-[10px] uppercase tracking-widest text-cyan-400/70 font-medium">LLMSkills</span>
                <span className="text-sm font-medium truncate max-w-36">{skill.name}</span>
              </div>

              <Select value={selectedModel} onValueChange={v => setSelectedModel(v ?? 'auto')}>
                <SelectTrigger className="w-54 h-8 text-sm ml-2">
                  <SelectValue>
                    <span className="truncate">{activeModelLabel}</span>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto (fallback chain)</SelectItem>
                  {availableModels.map(m => (
                    <SelectItem key={m.modelDbId} value={m.modelId}>
                      <span className="flex items-center gap-2">
                        <span>{m.displayName}</span>
                        <span className="text-xs text-slate-500">{m.platform}</span>
                        {modelSupportsVision(m.platform, m.modelId) && (
                          <ImageIcon size={11} className="text-cyan-400 shrink-0" aria-label="Supports vision" />
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="ml-auto flex items-center gap-2">
                <Label htmlFor="skill-stream" className="text-xs text-slate-500 hidden sm:block">Stream</Label>
                <Switch id="skill-stream" checked={streamMode} onCheckedChange={setStreamMode} />
              </div>
            </div>

            {/* Vision notice */}
            {visionNotice && (
              <div className="mx-4 mt-3 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-400 shrink-0">
                {visionNotice}
              </div>
            )}

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
              {messages.length === 0 ? (
                <div className="flex items-center justify-center h-full text-center">
                  <div className="space-y-2 max-w-sm">
                    <p className="text-base font-medium">Chat with {skill.name}</p>
                    <p className="text-sm text-slate-500">
                      This skill follows its instruction for every response.
                      Attach images, PDFs, or code files with{' '}
                      <span className="text-slate-200">📎</span>. Paste images from clipboard.
                      Type a URL and click{' '}
                      <span className="text-slate-200">🌐</span> to browse it.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {messages.map(msg => (
                    <MessageBubble
                      key={msg.id}
                      message={msg}
                      isCopied={copiedId === msg.id}
                      onCopy={() => copyMessage(msg.content, msg.id)}
                    />
                  ))}
                  {loading && <TypingIndicator />}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* Input area */}
            <div className="border-t border-white/10 bg-black/15 p-3 shrink-0">
              {attachedDocuments.length > 0 && (
                <div className="flex gap-1.5 mb-2 flex-wrap">
                  {attachedDocuments.map((doc, i) => (
                    <div key={doc.id} className="flex items-center gap-1.5 bg-white/8 border border-white/15 rounded-lg px-2 py-1 text-xs max-w-56">
                      {doc.type === 'web'
                        ? <Globe size={11} className="shrink-0 text-cyan-400" />
                        : <FileText size={11} className="shrink-0 text-cyan-400" />
                      }
                      <span className="truncate font-medium">{doc.name}</span>
                      <span className="text-slate-500 shrink-0">· {formatFileSize(doc.size)}</span>
                      <button
                        onClick={() => setAttachedDocuments(prev => prev.filter((_, j) => j !== i))}
                        className="shrink-0 text-slate-500 hover:text-rose-400 ml-0.5 transition-colors"
                        title="Remove"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {attachedImages.length > 0 && (
                <div className="flex gap-2 mb-2 flex-wrap">
                  {attachedImages.map((img, i) => (
                    <div key={img.id} className="relative group/thumb">
                      <img src={img.dataUrl} alt={img.name} className="h-16 w-16 object-cover rounded-lg border border-white/20" />
                      <button
                        onClick={() => setAttachedImages(prev => prev.filter((_, j) => j !== i))}
                        className="absolute -top-1.5 -right-1.5 size-5 rounded-full bg-black/80 border border-white/20 text-white flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity hover:bg-red-500/80"
                        title="Remove image"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2 items-end">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,.txt,.md,.csv,.json,.xml,.yaml,.yml,.html,.css,.js,.ts,.tsx,.jsx,.py,.java,.c,.cpp,.cs,.go,.rs,.php,.rb,.sh,.sql,.toml,.ini,.log,.diff,.patch"
                  multiple
                  className="hidden"
                  onChange={e => { handleFileUpload(e.target.files); e.target.value = '' }}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach image or document (or paste image from clipboard)"
                  className="shrink-0 text-slate-500 hover:text-slate-200 transition-colors p-2 rounded-lg hover:bg-white/5"
                >
                  <Paperclip size={16} />
                </button>
                {detectedUrls.length > 0 && (
                  <button
                    onClick={handleFetchUrls}
                    disabled={fetchingUrls}
                    title={`Browse ${detectedUrls.length} link${detectedUrls.length > 1 ? 's' : ''} and attach content`}
                    className="shrink-0 text-slate-500 hover:text-cyan-400 transition-colors p-2 rounded-lg hover:bg-white/5 disabled:opacity-40"
                  >
                    <Globe size={16} className={fetchingUrls ? 'animate-pulse' : ''} />
                  </button>
                )}
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    attachedDocuments.length > 0 || attachedImages.length > 0
                      ? 'Add a message… (⏎ send)'
                      : 'Type a message or paste a URL… (⏎ send, ⇧⏎ newline)'
                  }
                  rows={1}
                  disabled={loading}
                  className="flex-1 resize-none rounded-xl border border-white/12 bg-white/4 px-3 py-2 text-sm focus:outline-none focus:border-cyan-400/30 focus:ring-1 focus:ring-cyan-400/20 min-h-10 max-h-40 disabled:opacity-50 placeholder:text-slate-600"
                  style={{ height: 'auto', overflow: 'hidden' }}
                  onInput={e => {
                    const el = e.target as HTMLTextAreaElement
                    el.style.height = 'auto'
                    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
                  }}
                />
                <Button
                  onClick={handleSend}
                  disabled={loading || (!input.trim() && attachedImages.length === 0 && attachedDocuments.length === 0)}
                  className="bg-cyan-300 text-cyan-950 hover:bg-cyan-200 shrink-0"
                >
                  {loading ? 'Sending…' : 'Send'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {confirmDeleteId && (
        <ConfirmDialog
          message="All messages in this chat will be permanently deleted."
          onConfirm={() => handleDeleteChat(confirmDeleteId)}
          onCancel={() => setConfirmDeleteId(null)}
        />
      )}
    </div>
  )
}
