export type KeystrokeEventType = 'keydown' | 'keyup'

export interface KeystrokeEventRecord {
  key: string
  code: string
  type: KeystrokeEventType
  time: number
}

export interface TypingSession {
  id: string
  userId: string
  startedAt: number
  endedAt: number
  events: KeystrokeEventRecord[]
}

export interface FeatureVector {
  /** 按键名 → 本次会话中该键的所有 dwell 时长（ms） */
  perKeyDwell: Record<string, number[]>
  dwellTimes: number[]
  flightTimes: number[]
  keyCount: number
  backspaceCount: number
  totalDuration: number
}

/** 单个按键的跨会话统计 */
export interface KeyStats {
  mean: number
  std: number
  count: number
}

export interface UserTypingModel {
  userId: string
  sessionCount: number
  totalKeystrokes: number
  /** 每个按键名对应的 dwell 时长分布（从多次自由输入中积累） */
  perKeyDwell: Record<string, KeyStats>
  globalFlightMean: number
  globalFlightStd: number
  /** 退格率 (backspaceCount / keyCount) 的跨会话均值与标准差；旧模型中可能缺失 */
  backspaceRateMean?: number
  backspaceRateStd?: number
  /** sessionCount >= MIN_SESSIONS 时为 true */
  isReady: boolean
  createdAt: number
  updatedAt: number
}

export interface TypingSample {
  id: string
  userId: string
  /** 前 40 字符预览，仅供展示 */
  inputPreview: string
  createdAt: number
  featureVector: FeatureVector
}

export type RiskLevel = 'low' | 'medium' | 'high'

export interface VerificationResult {
  userId: string
  score: number
  dwellZ: number
  flightZ: number
  backspaceZ: number
  /** 本次与模型成功匹配的按键数 */
  coveredKeys: number
  riskLevel: RiskLevel
  passed: boolean
  message: string
}
