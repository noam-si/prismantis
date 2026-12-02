const DIAGRAM_LANGS = new Set(['mermaid', 'figure'])
const ALERT_WORDS: Record<string, string> = { NOTE: 'Note', TIP: 'Tip', IMPORTANT: 'Important', WARNING: 'Warning', CAUTION: 'Caution' }
const DRAWING_GLYPHS = /[─-▟■-◿←-⇿✀-➿]/g

export const speechText = (markdown: string): string => {
  const spoken: string[] = []
  let fence: { mark: string; lang: string } | null = null
  for (const line of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    if (fence) {
      if (line.trim().startsWith(fence.mark)) fence = null
      continue
    }
    const opened = line.match(/^\s*(`{3,}|~{3,})\s*([\w-]*)/)
    if (opened) {
      fence = { mark: opened[1] ?? '```', lang: (opened[2] ?? '').toLowerCase() }
      spoken.push(DIAGRAM_LANGS.has(fence.lang) ? 'Diagram.' : 'Code block.')
      continue
    }
    const said = spokenLine(line)
    if (said) spoken.push(said)
  }
  return spoken.join('\n')
}

const spokenLine = (line: string): string => {
  if (/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line)) return ''
  if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) return ''
  const alert = line.match(/^\s*>\s*\[!(\w+)\]/)?.[1]
  if (alert) return `${ALERT_WORDS[alert.toUpperCase()] ?? alert}:`
  const heading = line.match(/^\s*#{1,6}\s+(.*)$/)?.[1]
  if (heading !== undefined) return sentence(inline(heading))
  if (/^\s*\|.*\|\s*$/.test(line)) return sentence(tableRow(line))
  return inline(line.replace(/^\s*(>\s*)+/, '').replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, ''))
}

const tableRow = (line: string): string =>
  line.trim().replace(/^\||\|$/g, '').split('|').map(inline).filter(Boolean).join(', ')

const inline = (text: string): string =>
  text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
    .replace(/(^|\W)[*_](\S(?:.*?\S)?)[*_](?=\W|$)/g, '$1$2')
    .replace(DRAWING_GLYPHS, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const sentence = (text: string): string => (!text || /[.!?:]$/.test(text) ? text : `${text}.`)

export type ListenView = { key: string; playing: boolean; paused: boolean; from: number; rate: number; resumeAfterSave: boolean }

export const DEFAULT_RATE = 175
export const MIN_SPEED = 0.4
export const MAX_SPEED = 2.4
export const SPEED_STEP = 0.2
export const IDLE_LISTEN: ListenView = { key: '', playing: false, paused: false, from: 0, rate: 0, resumeAfterSave: false }

const speedOf = (rate: number): number => Math.round((rate / DEFAULT_RATE) * 10) / 10

export const listenRate = (saved: unknown): number =>
  typeof saved === 'number' && speedOf(saved) >= MIN_SPEED && speedOf(saved) <= MAX_SPEED ? Math.round(saved) : DEFAULT_RATE

export const stepRate = (rate: number, step: 1 | -1): number => {
  const speed = Math.min(MAX_SPEED, Math.max(MIN_SPEED, speedOf(rate) + step * SPEED_STEP))
  return Math.round(Math.round(speed * 10) / 10 * DEFAULT_RATE)
}

export const rateLabel = (rate: number): string => `${speedOf(rate).toFixed(1)}×`

export const speechKey = (reply: string): string => {
  let hash = 5381
  for (let i = 0; i < reply.length; i++) hash = ((hash << 5) + hash + reply.charCodeAt(i)) | 0
  return `${reply.length}:${(hash >>> 0).toString(36)}`
}

export const wordsSpoken = (elapsedMs: number, rate: number): number => Math.max(0, Math.floor((elapsedMs / 60000) * rate))

export const resumeOffset = (text: string, from: number, words: number): number => {
  const rest = text.slice(from)
  const word = /\S+/g
  let reached = rest.length
  for (let seen = 0, m = word.exec(rest); m; m = word.exec(rest), seen++) {
    if (seen === words) {
      reached = m.index
      break
    }
  }
  if (reached >= rest.length) return text.length
  const before = rest.slice(0, reached)
  const sentenceStart = Math.max(before.lastIndexOf('\n'), ...['. ', '! ', '? ', ': '].map(end => before.lastIndexOf(end) + 1))
  return from + (sentenceStart <= 0 ? 0 : sentenceStart + 1)
}
