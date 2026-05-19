import type { FeatureVector, KeyStats, UserTypingModel } from '../types/keystroke'
import { average, combineKeyStats, standardDeviation } from '../utils/math'

const MIN_SESSIONS = 3

/** 创建空白模型，作为增量更新的起点 */
export function createEmptyModel(userId: string): UserTypingModel {
  const now = Date.now()
  return {
    userId,
    sessionCount: 0,
    totalKeystrokes: 0,
    perKeyDwell: {},
    globalFlightMean: 0,
    globalFlightStd: 0,
    backspaceRateMean: 0,
    backspaceRateStd: 0,
    isReady: false,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * 增量更新模型：将新一次输入的 FeatureVector 合并进现有模型，
 * 使用 Chan 并行方差算法 —— 无需原始样本，模型本身即生物识别参数。
 */
export function updateModelIncremental(existing: UserTypingModel, feature: FeatureVector): UserTypingModel {
  const perKeyDwell: Record<string, KeyStats> = { ...existing.perKeyDwell }

  for (const [key, times] of Object.entries(feature.perKeyDwell)) {
    if (times.length === 0) continue
    const batch: KeyStats = { mean: average(times), std: standardDeviation(times), count: times.length }
    perKeyDwell[key] = existing.perKeyDwell[key]
      ? combineKeyStats(existing.perKeyDwell[key], batch)
      : batch
  }

  // 全局 flight 时长：用 (totalKeystrokes - sessionCount) 近似历史 flight 观测数
  const existingFlightCount = Math.max(0, existing.totalKeystrokes - existing.sessionCount)
  const newFlight: KeyStats = {
    mean: feature.flightTimes.length > 0 ? average(feature.flightTimes) : 0,
    std: feature.flightTimes.length > 0 ? standardDeviation(feature.flightTimes) : 0,
    count: feature.flightTimes.length,
  }
  const combinedFlight = combineKeyStats(
    { mean: existing.globalFlightMean, std: existing.globalFlightStd, count: existingFlightCount },
    newFlight,
  )

  // Backspace rate: per-session scalar; use sessionCount as observation count
  const sessionBackspaceRate = feature.keyCount > 0 ? feature.backspaceCount / feature.keyCount : 0
  const combinedBackspace = combineKeyStats(
    { mean: existing.backspaceRateMean ?? 0, std: existing.backspaceRateStd ?? 0, count: existing.sessionCount },
    { mean: sessionBackspaceRate, std: 0, count: 1 },
  )

  const sessionCount = existing.sessionCount + 1
  return {
    userId: existing.userId,
    sessionCount,
    totalKeystrokes: existing.totalKeystrokes + feature.keyCount,
    perKeyDwell,
    globalFlightMean: combinedFlight.mean,
    globalFlightStd: combinedFlight.std,
    backspaceRateMean: combinedBackspace.mean,
    backspaceRateStd: combinedBackspace.std,
    isReady: sessionCount >= MIN_SESSIONS,
    createdAt: existing.createdAt,
    updatedAt: Date.now(),
  }
}
