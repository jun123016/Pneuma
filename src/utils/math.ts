export function average(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

export function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0
  const mean = average(values)
  return Math.sqrt(average(values.map((v) => (v - mean) ** 2)))
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Chan 并行方差算法：将两组统计量 (mean, std, count) 直接合并，
 * 无需原始数据 —— 这是生物识别参数可复用的数学基础。
 * M2 = std² × count（总体方差 × n）
 */
export function combineKeyStats(
  a: { mean: number; std: number; count: number },
  b: { mean: number; std: number; count: number },
): { mean: number; std: number; count: number } {
  const count = a.count + b.count
  if (count === 0) return { mean: 0, std: 0, count: 0 }
  const delta = b.mean - a.mean
  const mean = a.mean + (delta * b.count) / count
  const M2 = a.std * a.std * a.count + b.std * b.std * b.count + (delta * delta * a.count * b.count) / count
  return { mean, std: count > 1 ? Math.sqrt(M2 / count) : 0, count }
}
