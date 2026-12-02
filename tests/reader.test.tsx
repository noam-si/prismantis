import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { TestBody } from 'claude-code/testing'

import { LIVE, READ_PANE, readerSpot, readerTitle, stepReader } from '../hooks/reader'

const replies = ['First reply about **alpha**.', 'Second reply about beta.', 'Third reply about gamma.']

const conversation = (on: On, texts: string[]) => {
  on('session.messages', () => ({ value: texts.flatMap(text => [{ role: 'user' as const, text: 'q', toolUses: [] }, { role: 'assistant' as const, text, toolUses: [] }]) }))
}

const opens = (on: On) => {
  const opened: { id: string; focus?: true; closeOnEscape?: true }[] = []
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('ui.open', (_, e) => {
    opened.push({ id: e.id, focus: e.focus, closeOnEscape: e.closeOnEscape })
    return { value: { isPlaced: true as const } }
  })
  return opened
}

const readerPane = ($: Parameters<TestBody>[0]) =>
  $.ui.mount({ plugin: 'prismantis', surface: 'terminal', component: 'Pane', requestId: READ_PANE, props: { title: 'prismantis reader', isFocused: true, bodyColumns: 90, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }, viewport: { columns: 180, rows: 50 } })

const shows = async (ui: Awaited<ReturnType<typeof readerPane>>, text: RegExp) => (await ui.findAll({ text })).length > 0

test('readerSpot follows the latest reply when live and holds a past one otherwise', async () => {
  expect(readerSpot(3, LIVE)).toEqual({ index: 2, count: 3, live: true })
  expect(readerSpot(3, 0)).toEqual({ index: 0, count: 3, live: false })
  expect(readerSpot(3, 2)).toEqual({ index: 2, count: 3, live: true })
  expect(readerSpot(0, LIVE)).toEqual({ index: LIVE, count: 0, live: true })
})

test('stepReader moves one reply, stops at the first and goes live past the last', async () => {
  expect(stepReader(readerSpot(3, LIVE), -1)).toBe(1)
  expect(stepReader(readerSpot(3, 0), -1)).toBe(0)
  expect(stepReader(readerSpot(3, 0), 1)).toBe(1)
  expect(stepReader(readerSpot(3, 1), 1)).toBe(LIVE)
  expect(readerTitle(readerSpot(3, 1))).toBe('reply 2 / 3')
  expect(readerTitle(readerSpot(3, LIVE))).toBe('reply 3 / 3 · live')
  expect(readerTitle(readerSpot(0, LIVE))).toBe('no replies yet')
})

test('/prismantis read opens a focused reader pane that Esc closes', async ($, on) => {
  const opened = opens(on)
  conversation(on, replies)
  const result = await $.command.run({ command: 'prismantis', args: 'read', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } })
  expect(opened).toEqual([{ id: READ_PANE, focus: true, closeOnEscape: true }])
  expect(result.text).toContain('◄ prev')
})

test('the reader shows the latest reply, ◄ prev steps back, next ► and ● latest come back to it', async ($, on) => {
  opens(on)
  conversation(on, replies)
  const ui = await readerPane($)
  expect(await shows(ui, /^reply 3 \/ 3 · live$/)).toBe(true)
  expect(await shows(ui, /gamma/)).toBe(true)
  expect((await ui.findAll({ type: 'Button' })).map(b => b.props.label)).not.toContain('● latest')
  await ui.press({ key: 'prev' })
  expect(await shows(ui, /^reply 2 \/ 3$/)).toBe(true)
  expect(await shows(ui, /beta/)).toBe(true)
  expect(await shows(ui, /gamma/)).toBe(false)
  await ui.press({ key: 'prev' })
  expect(await shows(ui, /^reply 1 \/ 3$/)).toBe(true)
  expect(await shows(ui, /alpha/)).toBe(true)
  await ui.press({ key: 'next' })
  expect(await shows(ui, /^reply 2 \/ 3$/)).toBe(true)
  await ui.press({ key: 'live' })
  expect(await shows(ui, /^reply 3 \/ 3 · live$/)).toBe(true)
})

test('a past reply stays in the reader while new replies arrive', async ($, on) => {
  opens(on)
  const texts = [...replies]
  conversation(on, texts)
  const before = await readerPane($)
  await before.press({ key: 'prev' })
  await before.unmount()
  texts.push('Fourth reply about delta.')
  const after = await readerPane($)
  expect(await shows(after, /^reply 2 \/ 4$/)).toBe(true)
  expect(await shows(after, /beta/)).toBe(true)
  expect(await shows(after, /delta/)).toBe(false)
})

test('the reader says there is nothing to read before the first reply', async ($, on) => {
  opens(on)
  conversation(on, [])
  const ui = await readerPane($)
  expect(await shows(ui, /^no replies yet$/)).toBe(true)
  expect(await shows(ui, /Nothing to read yet/)).toBe(true)
})
