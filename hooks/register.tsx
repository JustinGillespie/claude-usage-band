import { atom, read, update } from 'claude-code'
import type { Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Meter, Reading } from '../types'

const reading = atom({ plugin: 'usage-band', key: 'reading' } as const, null)

// Same thresholds as statusline/statusline.sh. Amber is a hex literal because the
// `warning` theme key rendered as plain text in the band.
const colorFor = (pct: number) => (pct >= 80 ? 'error' : pct >= 60 ? '#d29922' : 'success')

// Below this width the reset times are dropped so the row does not wrap
const RESETS_MIN_COLUMNS = 60

const toReading = (context: SessionContextUsage, limits: SessionRateLimit[]): Reading => {
  const meter = (kind: string): Meter | undefined => {
    const l = limits.find(x => x.kind === kind)
    return l && { percent: Math.floor(l.percentUsed), resetsAt: l.resetsAt }
  }
  return {
    context: context.percent === undefined ? undefined : Math.floor(context.percent),
    fiveHour: meter('five_hour'),
    week: meter('seven_day'),
  }
}

// Minutes until the reset, or undefined when the time is missing or unparseable
const minutesUntil = (resetsAt: string | undefined, now: number) => {
  const at = resetsAt === undefined ? NaN : Date.parse(resetsAt)
  return Number.isFinite(at) ? Math.round((at - now) / 60_000) : undefined
}

// Relative rather than wall-clock, since the module has no reliable local timezone
const formatMinutes = (mins: number) => {
  if (mins >= 1440) return `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h`
  if (mins >= 60) return `${Math.floor(mins / 60)}h ${mins % 60}m`
  return `${mins}m`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const { context, rateLimits } = await $.session.usage()
    await update($, reading, () => toReading(context, rateLimits))
    return result
  })

  on('session.measure', async ($, e, next) => {
    await update($, reading, () => toReading(e.context, e.rateLimits))
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const r = await read($, reading)
    if (e.props.hasSurvey || r === null) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const now = await $.clock.now()
    const showResets = e.props.bodyColumns >= RESETS_MIN_COLUMNS

    const item = (label: string, pct: number | undefined, resetsAt?: string) => {
      const mins = minutesUntil(resetsAt, now)
      // A window whose reset has passed holds a figure from before it; show it as unknown
      const value = mins !== undefined && mins <= 0 ? undefined : pct
      return (
        <Box key={label} gap="xs">
          <Text size="caption" dimColor>{label}</Text>
          {value === undefined ? (
            <Text size="caption" dimColor>-</Text>
          ) : (
            <Text size="caption" weight="semibold" tabular color={colorFor(value)}>{`${value}%`}</Text>
          )}
          {showResets && value !== undefined && mins !== undefined ? (
            <Text size="caption" dimColor>{`(${formatMinutes(mins)})`}</Text>
          ) : null}
        </Box>
      )
    }

    const items = [
      item('Context', r.context),
      r.fiveHour ? item('5h', r.fiveHour.percent, r.fiveHour.resetsAt) : null,
      r.week ? item('Weekly', r.week.percent, r.week.resetsAt) : null,
    ].filter(x => x !== null)

    return (
      <Box flexDirection="row" alignItems="center" gap="sm">
        {items.flatMap((node, i) =>
          i === 0 ? [node] : [<Text key={`sep${i}`} size="caption" dimColor>·</Text>, node],
        )}
      </Box>
    )
  })
}
