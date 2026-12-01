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
