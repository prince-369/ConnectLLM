import type { StoredDocument } from './chatStorage'

// File extensions we can read as plain text
const TEXT_EXTS = new Set([
  'txt', 'md', 'markdown', 'rst', 'log', 'diff', 'patch',
  'csv', 'tsv', 'json', 'jsonl', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env',
  'html', 'htm', 'css', 'scss', 'sass', 'less',
  'js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'vue', 'svelte',
  'py', 'rb', 'php', 'java', 'kt', 'kts', 'scala', 'groovy',
  'c', 'cpp', 'cc', 'cxx', 'h', 'hpp', 'hxx',
  'cs', 'go', 'rs', 'swift', 'r', 'jl',
  'sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd',
  'sql', 'graphql', 'gql', 'proto',
  'dockerfile', 'makefile', 'cmake',
])

export function canReadDocument(file: File): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (file.type === 'application/pdf' || ext === 'pdf') return true
  if (file.type.startsWith('text/')) return true
  return TEXT_EXTS.has(ext)
}

function getDocType(filename: string): StoredDocument['type'] {
  const ext = filename.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'pdf') return 'pdf'
  if (['json', 'yaml', 'yml', 'toml', 'xml', 'csv', 'tsv'].includes(ext)) return 'data'
  if (['html', 'htm', 'css', 'scss', 'less'].includes(ext)) return 'code'
  if (TEXT_EXTS.has(ext)) return 'code'
  return 'text'
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsText(file, 'UTF-8')
  })
}

async function extractPdfText(file: File): Promise<string> {
  const pdfjsLib = await import('pdfjs-dist')

  // Set worker source via Vite's URL resolver
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).href
  }

  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise

  const pages: string[] = []
  const maxPages = Math.min(pdf.numPages, 200)

  for (let i = 1; i <= maxPages; i++) {
    const page = await pdf.getPage(i)
    const content = await page.getTextContent()
    const pageText = (content.items as Array<{ str?: string }>)
      .map(item => item.str ?? '')
      .join(' ')
      .replace(/\s{3,}/g, ' ')
      .trim()
    if (pageText) pages.push(`[Page ${i}]\n${pageText}`)
  }

  if (pdf.numPages > maxPages) {
    pages.push(`\n[...PDF truncated — showing ${maxPages} of ${pdf.numPages} pages...]`)
  }

  return pages.join('\n\n') || '[No extractable text found in this PDF]'
}

const MAX_CHARS = 200_000

export async function readDocument(file: File): Promise<StoredDocument> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  let text: string

  if (file.type === 'application/pdf' || ext === 'pdf') {
    text = await extractPdfText(file)
  } else {
    text = await readAsText(file)
  }

  if (text.length > MAX_CHARS) {
    text = text.slice(0, MAX_CHARS) + `\n[...truncated at ${MAX_CHARS.toLocaleString()} characters...]`
  }

  return {
    id: `doc-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name: file.name,
    type: getDocType(file.name),
    text,
    size: file.size,
  }
}
