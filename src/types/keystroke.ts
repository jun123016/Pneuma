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
  /** key name -> all dwell times for this session, in milliseconds. */
  perKeyDwell: Record<string, number[]>
  dwellTimes: number[]
  flightTimes: number[]
  keyCount: number
  backspaceCount: number
  totalDuration: number
}

export interface KeyStats {
  mean: number
  std: number
  count: number
}

export interface UserTypingModel {
  userId: string
  sessionCount: number
  totalKeystrokes: number
  /** Dwell-time distribution for each key accumulated from free typing. */
  perKeyDwell: Record<string, KeyStats>
  globalFlightMean: number
  globalFlightStd: number
  backspaceRateMean?: number
  backspaceRateStd?: number
  isReady: boolean
  createdAt: number
  updatedAt: number
}

export interface TypingSample {
  id: string
  userId: string
  /** First 40 characters only, for display. */
  inputPreview: string
  createdAt: number
  featureVector: FeatureVector
}

export type RiskLevel = 'low' | 'medium' | 'high'

export type VerificationComponent = 'dwell' | 'flight' | 'backspace'

export interface VerificationComponentContribution {
  component: VerificationComponent
  z: number
  weight: number
  weightedZ: number
}

export interface VerificationKeyContribution {
  key: string
  sessionMean: number
  modelMean: number
  modelStd: number
  count: number
  z: number
  weight: number
  weightedZ: number
  weightShare: number
  contributionShare: number
}

export interface VerificationBreakdown {
  compositeZ: number
  componentContributions: VerificationComponentContribution[]
  keyContributions: VerificationKeyContribution[]
}

export interface VerificationResult {
  userId: string
  score: number
  dwellZ: number
  flightZ: number
  backspaceZ: number
  coveredKeys: number
  riskLevel: RiskLevel
  passed: boolean
  message: string
  breakdown: VerificationBreakdown
}
