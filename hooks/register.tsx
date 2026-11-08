import { atom, read, update } from 'claude-code'
import type { Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Meter, Reading } from '../types'

const reading = atom({ plugin: 'usage-band', key: 'reading' } as const, null)

// Same thresholds as statusline/statusline.sh. Amber is a hex literal because the
// `warning` theme key rendered as plain text in the band.
const colorFor = (pct: number) => (pct >= 80 ? 'error' : pct >= 60 ? '#d29922' : 'success')

// The app band's bar fill: the app's own blue until the amber and red thresholds
const barFill = (pct: number) => (pct >= 80 ? '#e5534b' : pct >= 60 ? '#d29922' : '#4a8cf7')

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

type Row = { label: string; value?: number; mins?: number }

// The meters to show, in order. A window whose reset has passed holds a figure
// from before it, so its value reads as unknown.
const rowsOf = (r: Reading, now: number): Row[] => {
  const windowRow = (label: string, m: Meter): Row => {
    const mins = minutesUntil(m.resetsAt, now)
    return { label, mins, value: mins !== undefined && mins <= 0 ? undefined : m.percent }
  }
  return [
    { label: 'Context', value: r.context },
    ...(r.fiveHour ? [windowRow('5h', r.fiveHour)] : []),
    ...(r.week ? [windowRow('Weekly', r.week)] : []),
  ]
}

// A small pill like the app's own Context meter; the track follows the theme
const BAR_W = 40
const BAR_H = 12
const bar = (pct: number) => {
  const fill = Math.max(BAR_H - 4, Math.round(((BAR_W - 4) * Math.min(pct, 100)) / 100))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BAR_W}" height="${BAR_H}" viewBox="0 0 ${BAR_W} ${BAR_H}">
<style>.t{fill:#e3e3e0}@media (prefers-color-scheme:dark){.t{fill:#3a3a38}}</style>
<rect class="t" x="0" y="0" width="${BAR_W}" height="${BAR_H}" rx="${BAR_H / 2}"/>
<rect x="2" y="2" width="${fill}" height="${BAR_H - 4}" rx="${(BAR_H - 4) / 2}" fill="${barFill(pct)}"/>
</svg>`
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

    const rows = rowsOf(r, await $.clock.now())

    if (e.surface === 'desktop') {
      // The app: one quiet row of meters, each a label, a pill bar, the percent
      // and the time to its reset, spaced like the app's own footer controls
      const { Box, Text, Svg } = $.ui.resolve(e as typeof e & { surface: 'desktop' })
      return (
        <Box flexDirection="row" flexWrap="wrap" alignItems="center" columnGap="lg" rowGap="xs" paddingX="sm">
          {rows.map(({ label, value, mins }) => (
            <Box key={label} flexDirection="row" alignItems="center" gap="xs">
              <Text size="caption" dimColor>{label}</Text>
              {value === undefined ? <Text size="caption" dimColor>-</Text> : null}
              {value !== undefined ? (
                <Svg source={bar(value)} alt={`${label} ${value}% used`} width={BAR_W} height={BAR_H} />
              ) : null}
              {value !== undefined ? (
                <Text size="caption" weight="semibold" tabular color={colorFor(value)}>{`${value}%`}</Text>
              ) : null}
              {value !== undefined && mins !== undefined ? (
                <Text size="caption" dimColor>{`· ${formatMinutes(mins)}`}</Text>
              ) : null}
            </Box>
          ))}
        </Box>
      )
    }

    const { Box, Text } = $.ui.resolve(e)
    const showResets = e.props.bodyColumns >= RESETS_MIN_COLUMNS

    const item = ({ label, value, mins }: Row) => (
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

    return (
      <Box flexDirection="row" alignItems="center" gap="sm">
        {rows.flatMap((row, i) =>
          i === 0 ? [item(row)] : [<Text key={`sep${i}`} size="caption" dimColor>·</Text>, item(row)],
        )}
      </Box>
    )
  })
}
