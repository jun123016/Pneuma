import type {
  FeatureVector,
  UserTypingModel,
  VerificationComponentContribution,
  VerificationKeyContribution,
  VerificationResult,
} from '../types/keystroke'
import { average, clamp } from '../utils/math'

const DWELL_EPS = 8
const FLIGHT_EPS = 12
const BACKSPACE_EPS = 0.02

export function verifyTyping(
  userId: string,
  feature: FeatureVector,
  model: UserTypingModel,
): VerificationResult {
  let weightedZSum = 0
  let totalWeight = 0
  let coveredKeys = 0
  const keyContributions: VerificationKeyContribution[] = []

  for (const [key, times] of Object.entries(feature.perKeyDwell)) {
    const stats = model.perKeyDwell[key]
    if (!stats || stats.count < 3) continue

    const sessionMean = average(times)
    const z = Math.abs((sessionMean - stats.mean) / (stats.std + DWELL_EPS))
    const weight = Math.log(stats.count + 1)
    const weightedZ = z * weight

    weightedZSum += weightedZ
    totalWeight += weight
    coveredKeys++

    keyContributions.push({
      key,
      sessionMean: roundMetric(sessionMean),
      modelMean: roundMetric(stats.mean),
      modelStd: roundMetric(stats.std),
      count: stats.count,
      z: roundMetric(z),
      weight: roundMetric(weight),
      weightedZ: roundMetric(weightedZ),
      weightShare: 0,
      contributionShare: 0,
    })
  }

  const dwellZ = totalWeight > 0 ? weightedZSum / totalWeight : 4

  for (const item of keyContributions) {
    item.weightShare = totalWeight > 0 ? roundMetric(item.weight / totalWeight) : 0
    item.contributionShare = weightedZSum > 0 ? roundMetric(item.weightedZ / weightedZSum) : 0
  }

  const sessionFlightMean = feature.flightTimes.length > 0 ? average(feature.flightTimes) : 0
  const flightZ = Math.abs(
    (sessionFlightMean - model.globalFlightMean) / (model.globalFlightStd + FLIGHT_EPS),
  )

  const hasBackspaceData = model.backspaceRateMean !== undefined
  const sessionBackspaceRate = feature.keyCount > 0 ? feature.backspaceCount / feature.keyCount : 0
  const backspaceZ = hasBackspaceData
    ? Math.abs(
        (sessionBackspaceRate - (model.backspaceRateMean ?? 0)) /
          ((model.backspaceRateStd ?? 0) + BACKSPACE_EPS),
      )
    : 0

  const componentContributions = buildComponentContributions(dwellZ, flightZ, backspaceZ, hasBackspaceData)
  const composite = componentContributions.reduce((sum, item) => sum + item.weightedZ, 0)
  const score = Math.round(clamp(100 - composite * 20, 0, 100))
  const riskLevel = score >= 80 ? 'low' : score >= 60 ? 'medium' : 'high'

  return {
    userId,
    score,
    dwellZ: roundMetric(dwellZ),
    flightZ: roundMetric(flightZ),
    backspaceZ: roundMetric(backspaceZ),
    coveredKeys,
    riskLevel,
    passed: riskLevel !== 'high',
    message: getMessage(score, riskLevel),
    breakdown: {
      compositeZ: roundMetric(composite),
      componentContributions: componentContributions.map((item) => ({
        component: item.component,
        z: roundMetric(item.z),
        weight: roundMetric(item.weight),
        weightedZ: roundMetric(item.weightedZ),
      })),
      keyContributions,
    },
  }
}

function buildComponentContributions(
  dwellZ: number,
  flightZ: number,
  backspaceZ: number,
  hasBackspaceData: boolean,
): VerificationComponentContribution[] {
  const components: VerificationComponentContribution[] = [
    { component: 'dwell', z: dwellZ, weight: 0, weightedZ: 0 },
    { component: 'flight', z: flightZ, weight: 0, weightedZ: 0 },
  ]

  if (hasBackspaceData) {
    components.push({ component: 'backspace', z: backspaceZ, weight: 0, weightedZ: 0 })
  }

  const weight = 1 / components.length
  return components.map((item) => ({
    ...item,
    weight,
    weightedZ: item.z * weight,
  }))
}

function getMessage(score: number, riskLevel: 'low' | 'medium' | 'high'): string {
  if (riskLevel === 'low') return `行为模式与历史模型接近，拟合分数 ${score}。`
  if (riskLevel === 'medium') return `行为模式存在一定偏差，建议关注，拟合分数 ${score}。`
  return `当前输入行为与历史模型差异较大，建议管理员重点监控，拟合分数 ${score}。`
}

function roundMetric(value: number): number {
  return Number(value.toFixed(3))
}
