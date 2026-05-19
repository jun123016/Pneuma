import type { FeatureVector, UserTypingModel, VerificationResult } from '../types/keystroke'
import { average, clamp } from '../utils/math'

const DWELL_EPS = 8       // ms，防止 std→0 时除零
const FLIGHT_EPS = 12     // ms
const BACKSPACE_EPS = 0.02 // rate floor (~2%)

export function verifyTyping(
  userId: string,
  feature: FeatureVector,
  model: UserTypingModel,
): VerificationResult {
  // Per-key dwell z-score：用 log(count+1) 加权 —— 观测越多的键可信度越高
  let weightedZSum = 0
  let totalWeight = 0
  let coveredKeys = 0

  for (const [key, times] of Object.entries(feature.perKeyDwell)) {
    const stats = model.perKeyDwell[key]
    if (!stats || stats.count < 3) continue

    const sessionMean = average(times)
    const z = Math.abs((sessionMean - stats.mean) / (stats.std + DWELL_EPS))
    const weight = Math.log(stats.count + 1) // log-scale：避免高频键极端主导
    weightedZSum += z * weight
    totalWeight += weight
    coveredKeys++
  }

  const dwellZ = totalWeight > 0 ? weightedZSum / totalWeight : 4

  // 全局 flight 均值 z-score
  const sessionFlightMean = feature.flightTimes.length > 0 ? average(feature.flightTimes) : 0
  const flightZ = Math.abs(
    (sessionFlightMean - model.globalFlightMean) / (model.globalFlightStd + FLIGHT_EPS),
  )

  // 退格率 z-score：仅当模型已积累退格数据时纳入（兼容旧 localStorage 模型）
  const hasBackspaceData = model.backspaceRateMean !== undefined
  const sessionBackspaceRate = feature.keyCount > 0 ? feature.backspaceCount / feature.keyCount : 0
  const backspaceZ = hasBackspaceData
    ? Math.abs(
        (sessionBackspaceRate - (model.backspaceRateMean ?? 0)) /
          ((model.backspaceRateStd ?? 0) + BACKSPACE_EPS),
      )
    : 0

  // 综合分：有退格模型时三项均分，否则两项均分
  const composite = hasBackspaceData
    ? (dwellZ + flightZ + backspaceZ) / 3
    : (dwellZ + flightZ) / 2

  const score = Math.round(clamp(100 - composite * 20, 0, 100))
  const riskLevel = score >= 80 ? 'low' : score >= 60 ? 'medium' : 'high'

  return {
    userId,
    score,
    dwellZ: Number(dwellZ.toFixed(3)),
    flightZ: Number(flightZ.toFixed(3)),
    backspaceZ: Number(backspaceZ.toFixed(3)),
    coveredKeys,
    riskLevel,
    passed: riskLevel !== 'high',
    message: getMessage(score, riskLevel),
  }
}

function getMessage(score: number, riskLevel: 'low' | 'medium' | 'high'): string {
  if (riskLevel === 'low') return `行为模式与历史模型接近，拟合分数 ${score}。`
  if (riskLevel === 'medium') return `行为模式存在一定偏差，建议关注，拟合分数 ${score}。`
  return `当前输入行为与历史模型差异较大，建议管理员重点监督，拟合分数 ${score}。`
}

