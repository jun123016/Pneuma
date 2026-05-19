import type { FeatureVector, KeystrokeEventRecord, TypingSession } from '../types/keystroke'

interface KeyPair {
  key: string
  down: number
  up: number
}

export function extractFeatures(session: TypingSession): FeatureVector {
  const pairs = buildPairs(session.events)
  const dwellTimes = pairs.map((p) => Math.max(0, p.up - p.down))
  const flightTimes: number[] = []

  for (let i = 0; i < pairs.length - 1; i++) {
    flightTimes.push(pairs[i + 1].down - pairs[i].up)
  }

  // 按键名归组 dwell 时长，用于 per-key 统计
  const perKeyDwell: Record<string, number[]> = {}
  for (let i = 0; i < pairs.length; i++) {
    const k = pairs[i].key
    if (!perKeyDwell[k]) perKeyDwell[k] = []
    perKeyDwell[k].push(dwellTimes[i])
  }

  return {
    perKeyDwell,
    dwellTimes,
    flightTimes,
    keyCount: pairs.length,
    backspaceCount: session.events.filter((e) => e.key === 'Backspace' && e.type === 'keydown').length,
    totalDuration: Math.max(0, session.endedAt - session.startedAt),
  }
}

function buildPairs(events: KeystrokeEventRecord[]): KeyPair[] {
  const active = new Map<string, { key: string; time: number }>()
  const pairs: KeyPair[] = []

  for (const e of events) {
    if (e.type === 'keydown') {
      active.set(e.code, { key: e.key, time: e.time })
    } else {
      const down = active.get(e.code)
      if (down !== undefined) {
        pairs.push({ key: down.key, down: down.time, up: e.time })
        active.delete(e.code)
      }
    }
  }

  return pairs.sort((a, b) => a.down - b.down)
}
