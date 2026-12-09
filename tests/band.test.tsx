import { expect, test, type TestBody } from 'claude-code/testing'
import type { SessionContextUsage, SessionRateLimit, SessionUsage } from 'claude-code'

const NOW = Date.parse('2026-01-01T12:00:00Z')
const inMinutes = (m: number) => new Date(NOW + m * 60_000).toISOString()

const band = (surface: 'terminal' | 'desktop', bodyColumns = 100) =>
  ({
    plugin: 'usage-band',
    surface,
    component: 'AbovePrompt',
    props: {
      hasSurvey: false,
      isCollapsed: false,
      isWorking: false,
      maxRows: 10,
      bodyColumns,
      scroll: { offset: 0, bodyRows: 10 },
      view: {},
    },
  }) as const

type $ = Parameters<TestBody>[0]
type On = Parameters<TestBody>[1]

// `compactAt` is the auto-compact window the breakdown reports; absent, the
// breakdown is unavailable and the band falls back to `percent`
const start = async (
  $: $,
  on: On,
  context: Partial<SessionContextUsage>,
  rateLimits: SessionRateLimit[],
  compactAt?: number,
) => {
  on('clock.now', () => ({ value: NOW }))
  on('session.usage', (_, args) => {
    const breakdown = args?.breakdown && compactAt !== undefined ? { rawMaxTokens: compactAt } : undefined
    return { value: { context: { window: 200_000, ...context, breakdown }, rateLimits } as unknown as SessionUsage }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
}

const texts = async (ui: { findAll(q: { type: string }): Promise<{ text?: string }[]> }) =>
  (await ui.findAll({ type: 'Text' })).map(t => t.text ?? '')

test('shows each meter with the time left until its reset', async ($, on) => {
  await start($, on, { percent: 9.7 }, [
    { kind: 'five_hour', percentUsed: 71, resetsAt: inMinutes(125) },
    { kind: 'seven_day', percentUsed: 43, resetsAt: inMinutes(3 * 1440 + 60) },
  ])
  const ui = await $.ui.mount(band('terminal'))
  expect(await texts(ui)).toEqual(['Context', '9%', '·', '5h', '71%', '(2h 5m)', '·', 'Weekly', '43%', '(3d 1h)'])
  await ui.unmount()
})

test('the app band shows a bar, percent and reset for each meter', async ($, on) => {
  await start($, on, { percent: 9.7 }, [
    { kind: 'five_hour', percentUsed: 71, resetsAt: inMinutes(125) },
    { kind: 'seven_day', percentUsed: 43, resetsAt: inMinutes(3 * 1440 + 60) },
  ])
  const ui = await $.ui.mount(band('desktop'))
  expect(await texts(ui)).toEqual(['Context', '9%', '5h', '71%', '· 2h 5m', 'Weekly', '43%', '· 3d 1h'])
  expect((await ui.findAll({ type: 'Svg' })).length).toBe(3)
  await ui.unmount()
})

test('an unknown context reads as a dash, never 0%', async ($, on) => {
  await start($, on, {}, [])
  const ui = await $.ui.mount(band('terminal'))
  expect(await texts(ui)).toEqual(['Context', '-'])
  await ui.unmount()
})

test('a window whose reset has passed reads as a dash', async ($, on) => {
  await start($, on, { percent: 10 }, [{ kind: 'five_hour', percentUsed: 95, resetsAt: inMinutes(-5) }])
  const ui = await $.ui.mount(band('terminal'))
  expect(await texts(ui)).toEqual(['Context', '10%', '·', '5h', '-'])
  await ui.unmount()
})

test('an unparseable reset time shows the percent and no reset', async ($, on) => {
  await start($, on, { percent: 10 }, [{ kind: 'five_hour', percentUsed: 20, resetsAt: 'not a date' }])
  const ui = await $.ui.mount(band('terminal'))
  expect(await texts(ui)).toEqual(['Context', '10%', '·', '5h', '20%'])
  await ui.unmount()
})

test('a narrow band drops the reset times so the row does not wrap', async ($, on) => {
  await start($, on, { percent: 10 }, [{ kind: 'five_hour', percentUsed: 20, resetsAt: inMinutes(30) }])
  const ui = await $.ui.mount(band('terminal', 40))
  expect(await texts(ui)).toEqual(['Context', '10%', '·', '5h', '20%'])
  await ui.unmount()
})

test('context reads against the compaction window, as the app meter does', async ($, on) => {
  await start($, on, { window: 1_000_000, tokens: 280_000, percent: 28 }, [], 400_000)
  const ui = await $.ui.mount(band('terminal'))
  expect(await texts(ui)).toEqual(['Context', '70%'])
  await ui.unmount()
})

test('without a breakdown, context falls back to the model window', async ($, on) => {
  await start($, on, { window: 1_000_000, tokens: 280_000, percent: 28 }, [])
  const ui = await $.ui.mount(band('terminal'))
  expect(await texts(ui)).toEqual(['Context', '28%'])
  await ui.unmount()
})
