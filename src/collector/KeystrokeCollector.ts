import type { KeystrokeEventRecord, TypingSession } from '../types/keystroke'
import { createId } from '../utils/id'

const IGNORED_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'CapsLock',
  'Tab',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
])

export class KeystrokeCollector {
  private events: KeystrokeEventRecord[] = []
  private startedAt = 0
  private endedAt = 0
  private isRecording = false

  start(): void {
    this.events = []
    this.startedAt = performance.now()
    this.endedAt = 0
    this.isRecording = true
  }

  stop(): void {
    if (!this.isRecording) return
    this.endedAt = performance.now()
    this.isRecording = false
  }

  reset(): void {
    this.events = []
    this.startedAt = 0
    this.endedAt = 0
    this.isRecording = false
  }

  record(event: KeyboardEvent): void {
    if (!this.isRecording) return
    if (IGNORED_KEYS.has(event.key)) return
    if (event.repeat) return

    this.events.push({
      key: event.key,
      code: event.code,
      type: event.type === 'keyup' ? 'keyup' : 'keydown',
      time: performance.now(),
    })
  }

  getEvents(): KeystrokeEventRecord[] {
    return [...this.events]
  }

  createSession(userId: string): TypingSession {
    const endedAt = this.endedAt || performance.now()

    return {
      id: createId('session'),
      userId,
      startedAt: this.startedAt,
      endedAt,
      events: this.getEvents(),
    }
  }
}
