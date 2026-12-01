import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { speechText } from '../hooks/speech'
import { recordToasts, startSession } from './clipboard-env'

const reply = '## Plan\n\nUse **bold** and `code` with a [link](https://x.y).\n\n| Name | Value |\n|--|--:|\n| a | 1 |\n\n```ts\nconst hidden = 1\n```\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n> [!WARNING]\n> Careful ─── here\n\n- [x] done item'

const mount = {
  plugin: 'prismantis',
  component: 'AssistantMessage' as const,
  props: { text: reply, isFirstOfReply: true },
  viewport: { columns: 120, rows: 40 },
  surface: 'terminal' as const,
}

const macFile = { value: { kind: 'file' as const, size: 0, mtimeMs: 0, isLink: false } }

const speechEnv = (on: On, hasSay: boolean) => {
  mock.env(on, {})
  on('fs.stat', (_, e, next) => {
    const path = e.path.replace(/\\/g, '/')
    if (path.endsWith('/usr/bin/say')) return hasSay ? macFile : { deny: 'No macOS speech' }
    if (path.endsWith('/usr/bin/osascript')) return hasSay ? macFile : { deny: 'Not macOS' }
    return next(e)
  })
}

const recordSpeech = (on: On) => {
  const spoken: { argv: readonly string[]; input: string }[] = []
  on('process.spawn', async function* (_, e) {
    spoken.push({ argv: e.argv, input: e.input ?? '' })
    return { value: { code: 0, signal: null } }
  })
  return spoken
}

test('speechText reads a reply as plain sentences: no markup, code and diagrams named, not read', async () => {
  expect(speechText(reply)).toBe([
    'Plan.',
    'Use bold and code with a link.',
    'Name, Value.',
    'a, 1.',
    'Code block.',
    'Diagram.',
    'Warning:',
    'Careful here',
    'done item',
  ].join('\n'))
})

test('speechText drops drawing glyphs that a screen reader would spell out', async () => {
  expect(speechText('┌──┐ box │ ok ✓ → next')).toBe('box ok next')
})

test('the listen button is off by default', async ($, on) => {
  speechEnv(on, true)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  const labels = (await ui.findAll({ type: 'Button' })).map(button => button.props.label)
  expect(labels).toContain('⧉ copy reply')
  expect(labels).not.toContain('▶ listen')
})

test('listenButton puts ▶ listen beside ⧉ copy reply and speaks the reply as plain text with say', { options: { listenButton: true } }, async ($, on) => {
  speechEnv(on, true)
  const spoken = recordSpeech(on)
  const toasts = recordToasts(on)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  const labels = (await ui.findAll({ type: 'Button' })).map(button => button.props.label)
  expect(labels).toContain('▶ listen')
  expect(labels).toContain('⧉ copy reply')
  await ui.press({ key: 'listen' })
  expect(spoken).toHaveLength(1)
  expect(spoken[0]!.argv).toEqual(['/usr/bin/say', '-f', '-'])
  expect(spoken[0]!.input).toBe(speechText(reply))
  expect(toasts).toContain('Reading aloud. Press ▶ listen again to stop.')
})

test('listen without macOS speech says so and runs nothing', { options: { listenButton: true } }, async ($, on) => {
  speechEnv(on, false)
  const spoken = recordSpeech(on)
  const toasts = recordToasts(on)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  await ui.press({ key: 'listen' })
  expect(spoken).toHaveLength(0)
  expect(toasts).toContain('▶ listen needs macOS speech (/usr/bin/say)')
})
