import type { TypingSample, UserTypingModel } from '../types/keystroke'

const SAMPLE_KEY = 'keystroke-demo:samples'
const MODEL_KEY = 'keystroke-demo:user-models'

export function loadSamples(): TypingSample[] {
  return readJson<TypingSample[]>(SAMPLE_KEY, [])
}

export function saveSamples(samples: TypingSample[]): void {
  localStorage.setItem(SAMPLE_KEY, JSON.stringify(samples))
}

export function loadModels(): UserTypingModel[] {
  return readJson<UserTypingModel[]>(MODEL_KEY, [])
}

export function saveModels(models: UserTypingModel[]): void {
  localStorage.setItem(MODEL_KEY, JSON.stringify(models))
}

export function upsertModel(model: UserTypingModel): void {
  const models = loadModels().filter((item) => item.userId !== model.userId)
  models.push(model)
  saveModels(models)
}

export function findModel(userId: string): UserTypingModel | undefined {
  return loadModels().find((model) => model.userId === userId)
}

export function clearAllData(): void {
  localStorage.removeItem(SAMPLE_KEY)
  localStorage.removeItem(MODEL_KEY)
}

/**
 * 将指定用户的模型导出为 JSON 字符串 —— 即该用户的生物识别参数档案。
 * 档案中仅含统计参数 (mean/std/count)，不含任何原始击键数据。
 */
export function exportBiometricProfile(userId: string): string | null {
  const model = findModel(userId)
  if (!model) return null
  return JSON.stringify(model, null, 2)
}

/**
 * 导入生物识别档案并覆盖本地同名用户模型。
 * 只需一份 JSON 参数，无需重新采集即可在新设备上直接验证身份。
 */
export function importBiometricProfile(json: string): void {
  const model = JSON.parse(json) as UserTypingModel
  if (typeof model !== 'object' || !model.userId || typeof model.perKeyDwell !== 'object') {
    throw new Error('无效的生物识别档案格式')
  }
  upsertModel(model)
}

function readJson<T>(key: string, fallback: T): T {
  const value = localStorage.getItem(key)
  if (!value) return fallback

  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}
