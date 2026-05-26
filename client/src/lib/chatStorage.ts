const STORAGE_KEY = 'ConnectLLM_chats'

export interface StoredImage {
  id: string
  dataUrl: string
  name: string
}

export interface StoredDocument {
  id: string
  name: string
  type: 'pdf' | 'text' | 'code' | 'data' | 'web'
  text: string
  size: number
}

export interface StoredMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  images?: StoredImage[]
  documents?: StoredDocument[]
  meta?: {
    platform?: string
    model?: string
    latency?: number
    fallbackAttempts?: number
  }
  createdAt: string
}

export interface ChatSession {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages: StoredMessage[]
}

export function getAllChats(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as ChatSession[]) : []
  } catch {
    return []
  }
}

export function saveChats(chats: ChatSession[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(chats))
  } catch (e: unknown) {
    if (e instanceof DOMException && e.name === 'QuotaExceededError') {
      // Keep most recent 20 chats if storage is full
      const trimmed = [...chats]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 20)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed))
      } catch {
        // If still fails, skip — next save will try again
      }
    }
  }
}

export function newChatId(): string {
  return `chat-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function newMsgId(): string {
  return `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function deriveChatTitle(messages: StoredMessage[]): string {
  const firstUser = messages.find(m => m.role === 'user')
  if (!firstUser) return 'New chat'
  const text = firstUser.content.trim()
  if (!text && firstUser.documents?.length) return firstUser.documents[0].name
  if (!text && firstUser.images?.length) return 'Image analysis'
  return text.length > 45 ? text.slice(0, 42) + '…' : text || 'New chat'
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

export function formatRelativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime()
  const mins = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  const days = Math.floor(diff / 86_400_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  return new Date(isoString).toLocaleDateString()
}

// ── Image helpers ────────────────────────────────────────────────

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function resizeToDataUrl(dataUrl: string, maxPx: number): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, maxPx / Math.max(img.width, img.height, 1))
      const w = Math.round(img.width * scale)
      const h = Math.round(img.height * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

export async function compressImage(file: File): Promise<StoredImage> {
  const raw = await fileToDataUrl(file)
  const dataUrl = await resizeToDataUrl(raw, 1024)
  return {
    id: `img-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    dataUrl,
    name: file.name || 'image',
  }
}
