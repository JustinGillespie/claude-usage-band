export type Meter = { percent: number; resetsAt?: string }
export type Reading = { context?: number; fiveHour?: Meter; week?: Meter }

declare module 'claude-code' {
  interface PluginState {
    'usage-band': { reading: Reading | null; compactWindow: { window: number; max: number } | null }
  }
}
