import type { ChatSession } from './chatStorage'

const SKILLS_KEY = 'ConnectLLM_skills'
const SKILL_CHATS_PREFIX = 'ConnectLLM_skill_chats_'

export interface Skill {
  id: string
  name: string
  description: string
  instruction: string
  createdAt: string
  updatedAt: string
}

export function getAllSkills(): Skill[] {
  try {
    const raw = localStorage.getItem(SKILLS_KEY)
    return raw ? (JSON.parse(raw) as Skill[]) : []
  } catch { return [] }
}

export function saveSkills(skills: Skill[]): void {
  try { localStorage.setItem(SKILLS_KEY, JSON.stringify(skills)) } catch {}
}

export function newSkillId(): string {
  return `skill-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function getSkillChats(skillId: string): ChatSession[] {
  try {
    const raw = localStorage.getItem(`${SKILL_CHATS_PREFIX}${skillId}`)
    return raw ? (JSON.parse(raw) as ChatSession[]) : []
  } catch { return [] }
}

export function saveSkillChats(skillId: string, chats: ChatSession[]): void {
  try {
    const key = `${SKILL_CHATS_PREFIX}${skillId}`
    // Keep most recent 20 chats if storage is full
    const store = (data: ChatSession[]) => localStorage.setItem(key, JSON.stringify(data))
    try { store(chats) } catch {
      const trimmed = [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 20)
      try { store(trimmed) } catch {}
    }
  } catch {}
}

export function deleteSkillChats(skillId: string): void {
  localStorage.removeItem(`${SKILL_CHATS_PREFIX}${skillId}`)
}
