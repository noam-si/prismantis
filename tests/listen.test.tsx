import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { DEFAULT_RATE, rateLabel, speechText, stepRate } from '../hooks/speech'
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

const gatedSpeech = (on: On) => {
  const spoken: { argv: readonly string[]; input: string }[] = []
  const waiting: (() => void)[] = []
  on('process.spawn', async function* (_, e) {
    spoken.push({ argv: e.argv, input: e.input ?? '' })
    await new Promise<void>(resolve => waiting.push(resolve))
    return { value: { code: 0, signal: null } }
  })
  return { spoken, finishLine: async () => { waiting.shift()?.(); await settle() } }
}

const settle = async () => {
  for (let i = 0; i < 200; i++) await Promise.resolve()
}

const labelsOf = async (ui: { findAll: (q: { type: string }) => Promise<{ props: { label?: unknown } }[]> }) =>
  (await ui.findAll({ type: 'Button' })).map(button => button.props.label)

const recordConfig = (on: On) => {
  const saved: { key: string; value: unknown }[] = []
  on('config.set', (_, e) => {
    saved.push({ key: e.key, value: e.value })
    return { value: e.value }
  })
  return saved
}

const spokenLines = speechText(reply).split('\n')

test('listenButton puts ▶ listen beside ⧉ copy reply and speaks the reply line by line with say at normal speed', { options: { listenButton: true } }, async ($, on) => {
  speechEnv(on, true)
  const speech = gatedSpeech(on)
  const toasts = recordToasts(on)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  expect(await labelsOf(ui)).toContain('▶ listen')
  expect(await labelsOf(ui)).toContain('⧉ copy reply')
  await ui.press({ key: 'toggle' })
  await settle()
  for (const _line of spokenLines) await speech.finishLine()
  expect(speech.spoken.map(call => call.argv)).toEqual(spokenLines.map(() => ['/usr/bin/say', '-r', '175', '-f', '-']))
  expect(speech.spoken.map(call => call.input)).toEqual(spokenLines)
  expect(await labelsOf(ui)).toContain('▶ listen')
  expect(toasts).toEqual([])
})

test('while reading, ▶ listen turns into ⏸ pause with − and + speed buttons, which go away on pause', { options: { listenButton: true } }, async ($, on) => {
  speechEnv(on, true)
  gatedSpeech(on)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  expect(await labelsOf(ui)).not.toContain('+')
  await ui.press({ key: 'toggle' })
  await settle()
  const playing = await labelsOf(ui)
  expect(playing).toContain('⏸ pause')
  expect(playing).toContain('−')
  expect(playing).toContain('+')
  expect(playing).not.toContain('▶ listen')
  expect(playing.filter(label => ['−', '+', '⏸ pause'].includes(String(label)))).toEqual(['−', '+', '⏸ pause'])
  expect((await ui.findAll({ text: /^1\.0×$/ })).length).toBeGreaterThan(0)
  await ui.press({ key: 'toggle' })
  await settle()
  const paused = await labelsOf(ui)
  expect(paused).toContain('▶ listen')
  expect(paused).not.toContain('⏸ pause')
  expect(paused).not.toContain('+')
})

test('pause then ▶ listen resumes from the line it stopped on, not from the start', { options: { listenButton: true } }, async ($, on) => {
  speechEnv(on, true)
  const speech = gatedSpeech(on)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  await ui.press({ key: 'toggle' })
  await settle()
  await speech.finishLine()
  await ui.press({ key: 'toggle' })
  await settle()
  await ui.press({ key: 'toggle' })
  await settle()
  expect(speech.spoken.map(call => call.input)).toEqual([spokenLines[0], spokenLines[1], spokenLines[1]])
  await ui.press({ key: 'toggle' })
  await settle()
})

test('+ speeds up from the next line and saves the speed as listenRate for the next reading', { options: { listenButton: true } }, async ($, on) => {
  speechEnv(on, true)
  const speech = gatedSpeech(on)
  const saved = recordConfig(on)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  await ui.press({ key: 'toggle' })
  await settle()
  await ui.press({ key: 'faster' })
  await settle()
  await speech.finishLine()
  expect(speech.spoken.map(call => call.argv[2])).toEqual(['175', '193'])
  expect(saved).toEqual([{ key: 'prismantis.listenRate', value: 193 }])
  await ui.press({ key: 'toggle' })
  await settle()
})

test('− slows down from the next line', { options: { listenButton: true } }, async ($, on) => {
  speechEnv(on, true)
  const speech = gatedSpeech(on)
  recordConfig(on)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  await ui.press({ key: 'toggle' })
  await settle()
  await ui.press({ key: 'slower' })
  await settle()
  await speech.finishLine()
  expect(speech.spoken.map(call => call.argv[2])).toEqual(['175', '158'])
  await ui.press({ key: 'toggle' })
  await settle()
})

test('a saved listenRate is the speed the next reading starts at', { options: { listenButton: true, listenRate: 250 } }, async ($, on) => {
  speechEnv(on, true)
  const speech = gatedSpeech(on)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  await ui.press({ key: 'toggle' })
  await settle()
  expect(speech.spoken[0]!.argv).toEqual(['/usr/bin/say', '-r', '250', '-f', '-'])
  await ui.press({ key: 'toggle' })
  await settle()
})

test('speed steps by 0.1× from 1.0× and stays between 0.5× and 2.5×', async () => {
  expect(rateLabel(DEFAULT_RATE)).toBe('1.0×')
  expect(rateLabel(stepRate(DEFAULT_RATE, 1))).toBe('1.1×')
  expect(rateLabel(stepRate(stepRate(DEFAULT_RATE, 1), 1))).toBe('1.2×')
  expect(rateLabel(stepRate(DEFAULT_RATE, -1))).toBe('0.9×')
  let rate = DEFAULT_RATE
  for (let i = 0; i < 30; i++) rate = stepRate(rate, 1)
  expect(rateLabel(rate)).toBe('2.5×')
  for (let i = 0; i < 40; i++) rate = stepRate(rate, -1)
  expect(rateLabel(rate)).toBe('0.5×')
})

test('listen without macOS speech says so and runs nothing', { options: { listenButton: true } }, async ($, on) => {
  speechEnv(on, false)
  const speech = gatedSpeech(on)
  const toasts = recordToasts(on)
  await startSession($, on)
  const ui = await $.ui.mount(mount)
  await ui.press({ key: 'toggle' })
  await settle()
  expect(speech.spoken).toHaveLength(0)
  expect(toasts).toContain('▶ listen needs macOS speech (/usr/bin/say)')
})
