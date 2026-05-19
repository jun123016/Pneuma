import './style.css'
import { KeystrokeCollector } from './collector/KeystrokeCollector'
import { extractFeatures } from './features/extractFeatures'
import { createEmptyModel, updateModelIncremental } from './model/buildUserModel'
import { verifyTyping } from './model/verifyTyping'
import {
  clearAllData,
  exportBiometricProfile,
  findModel,
  importBiometricProfile,
  loadSamples,
  saveSamples,
  upsertModel,
} from './storage/localModelStore'
import type { TypingSample, VerificationResult } from './types/keystroke'
import { createId } from './utils/id'
import { average } from './utils/math'

const MIN_SESSIONS = 3

const collector = new KeystrokeCollector()
let samples = loadSamples()
let lastResult: VerificationResult | undefined

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main class="app-shell">
    <section class="hero-panel">
      <div>
        <p class="eyebrow">Keystroke Dynamics Demo</p>
        <h1>击键动力学身份识别实验台</h1>
        <p class="hero-copy">随意输入任何内容，系统从击键节奏中自动构建你的行为模型。输入越多，拟合越准。无需固定文本。</p>
      </div>
      <div class="privacy-card">
        <strong>隐私边界</strong>
        <span>数据仅保存在当前浏览器 localStorage。请勿输入密码或敏感内容。</span>
      </div>
    </section>

    <section class="grid">
      <div class="card control-card">
        <h2>实验控制台</h2>
        <label>
          用户 ID
          <input id="userId" value="alice" autocomplete="off" />
        </label>
        <p class="hint-text">可输入任意拼音、英文或两者混合。提交 ${MIN_SESSIONS} 次后系统开始自动验证身份。</p>
        <textarea id="typingInput" spellcheck="false" rows="5"
          placeholder="在这里随意输入……&#10;例：woshiyigeren / I am typing freely / zhelisuibianshurunengrong"></textarea>
        <div class="actions">
          <button id="submitSample" type="button">提交本次输入</button>
          <button id="resetInput" type="button" class="secondary">重置输入</button>
          <button id="clearData" type="button" class="danger">清空本地模型</button>
          <button id="exportProfile" type="button" class="secondary">导出识别档案</button>
          <button id="importProfileBtn" type="button" class="secondary">导入识别档案</button>
          <input id="importProfile" type="file" accept=".json" style="display:none" />
        </div>
      </div>

      <div class="card status-card">
        <h2>模型状态</h2>
        <div id="modelStatus" class="metric-list"></div>
      </div>

      <div class="card result-card">
        <h2>验证结果</h2>
        <div id="resultPanel" class="result-empty">尚未进行验证。</div>
      </div>

      <div class="card admin-card">
        <h2>管理员监督提示</h2>
        <div id="adminPanel" class="admin-ok">暂无风险提示。</div>
      </div>

      <div class="card process-card">
        <h2>建模过程</h2>
        <div id="modelProcess" class="model-process"></div>
      </div>
    </section>

    <section class="card chart-card">
      <h2>当前样本节奏概览</h2>
      <div id="chart" class="bar-chart"></div>
      <p class="hint">柱状图展示最近一次样本的 dwell time 序列，便于观察按键节奏差异。</p>
    </section>
  </main>
`

const userIdInput = getElement<HTMLInputElement>('userId')
const typingInput = getElement<HTMLTextAreaElement>('typingInput')
const submitButton = getElement<HTMLButtonElement>('submitSample')
const resetButton = getElement<HTMLButtonElement>('resetInput')
const clearDataButton = getElement<HTMLButtonElement>('clearData')
const exportProfileButton = getElement<HTMLButtonElement>('exportProfile')
const importProfileBtn = getElement<HTMLButtonElement>('importProfileBtn')
const importProfileInput = getElement<HTMLInputElement>('importProfile')
const modelStatus = getElement<HTMLDivElement>('modelStatus')
const modelProcess = getElement<HTMLDivElement>('modelProcess')
const resultPanel = getElement<HTMLDivElement>('resultPanel')
const adminPanel = getElement<HTMLDivElement>('adminPanel')
const chart = getElement<HTMLDivElement>('chart')

typingInput.addEventListener('focus', () => collector.start())
typingInput.addEventListener('keydown', (event) => collector.record(event))
typingInput.addEventListener('keyup', (event) => collector.record(event))

resetButton.addEventListener('click', resetInput)
clearDataButton.addEventListener('click', () => {
  clearAllData()
  samples = []
  lastResult = undefined
  resetInput()
  render()
})
submitButton.addEventListener('click', submitCurrentTyping)
exportProfileButton.addEventListener('click', handleExportProfile)
importProfileBtn.addEventListener('click', () => importProfileInput.click())
importProfileInput.addEventListener('change', handleImportProfile)
userIdInput.addEventListener('input', () => {
  lastResult = undefined
  render()
})

render()

function submitCurrentTyping(): void {
  const userId = userIdInput.value.trim() || 'anonymous'
  const inputText = typingInput.value.trim()

  if (inputText.length < 10) {
    showTransientError('输入内容太短，至少需要 10 个字符才能提取有效特征。')
    return
  }

  collector.stop()

  const session = collector.createSession(userId)
  const featureVector = extractFeatures(session)

  const sample: TypingSample = {
    id: createId('sample'),
    userId,
    inputPreview: inputText.slice(0, 40),
    createdAt: Date.now(),
    featureVector,
  }

  samples = [...samples, sample]
  saveSamples(samples)
  renderChart(featureVector.dwellTimes)

  const existing = findModel(userId)
  const model = updateModelIncremental(existing ?? createEmptyModel(userId), featureVector)
  upsertModel(model)

  lastResult = model.isReady ? verifyTyping(userId, featureVector, model) : undefined

  resetInput()
  render()
}

function resetInput(): void {
  typingInput.value = ''
  collector.reset()
}

function render(): void {
  const userId = userIdInput.value.trim() || 'anonymous'
  const userSamples = getUserSamples(userId)
  const model = findModel(userId)
  const sessionCount = userSamples.length
  const progress = Math.min(100, Math.round((sessionCount / MIN_SESSIONS) * 100))
  const coveredKeyCount = model ? Object.keys(model.perKeyDwell).length : 0

  modelStatus.innerHTML = `
    <div><span>当前用户</span><strong>${escapeHtml(userId)}</strong></div>
    <div><span>累积会话</span><strong>${sessionCount}</strong></div>
    <div><span>模型状态</span><strong>${model?.isReady ? '✓ 已就绪' : `预热中 (${sessionCount}/${MIN_SESSIONS})`}</strong></div>
    <div><span>覆盖按键</span><strong>${coveredKeyCount} 个</strong></div>
    <div><span>累积按键次数</span><strong>${model?.totalKeystrokes ?? 0}</strong></div>
  `

  modelProcess.innerHTML = `
    <div class="progress-row">
      <span>建模进度</span>
      <strong>${model?.isReady ? '已就绪' : `${progress}%`}</strong>
    </div>
    <div class="progress-track"><span style="width: ${progress}%"></span></div>
    <div class="sample-list">
      ${renderSampleRows(userSamples)}
    </div>
  `

  if (!lastResult) {
    resultPanel.className = 'result-empty'
    resultPanel.innerHTML = model?.isReady
      ? '本次会话已纳入模型更新，继续输入以验证。'
      : `还需 <strong>${Math.max(0, MIN_SESSIONS - sessionCount)}</strong> 次输入来建立基线模型。`
    adminPanel.className = 'admin-ok'
    adminPanel.textContent = '暂无风险提示。'
    return
  }

  resultPanel.className = `result-box ${lastResult.riskLevel}`
  resultPanel.innerHTML = `
    <div class="score">${lastResult.score}</div>
    <div>
      <strong>${riskLabel(lastResult.riskLevel)}</strong>
      <p>${lastResult.message}</p>
      <small>dwell-z: ${lastResult.dwellZ} · flight-z: ${lastResult.flightZ} · backspace-z: ${lastResult.backspaceZ} · 匹配键位: ${lastResult.coveredKeys}</small>
    </div>
  `

  if (lastResult.riskLevel === 'high') {
    adminPanel.className = 'admin-alert'
    adminPanel.textContent = '后台提醒：当前账号输入行为异常，建议管理员重点监督该会话。'
  } else if (lastResult.riskLevel === 'medium') {
    adminPanel.className = 'admin-watch'
    adminPanel.textContent = '后台提醒：行为略有偏差，可加入观察列表。'
  } else {
    adminPanel.className = 'admin-ok'
    adminPanel.textContent = '暂无风险提示。'
  }
}

function renderChart(values: number[]): void {
  const max = Math.max(1, ...values)
  chart.innerHTML = values
    .slice(0, 60)
    .map((v) => `<span style="height: ${Math.max(4, (v / max) * 120)}px" title="${v.toFixed(1)}ms"></span>`)
    .join('')
}

function getUserSamples(userId: string): TypingSample[] {
  return samples.filter((s) => s.userId === userId)
}

function renderSampleRows(userSamples: TypingSample[]): string {
  if (userSamples.length === 0) {
    return '<div class="sample-empty">暂无样本。随意输入任何内容并提交即可开始建模。</div>'
  }

  return userSamples
    .slice(-8)
    .map((sample, index, arr) => {
      const f = sample.featureVector
      const avgDwell = average(f.dwellTimes).toFixed(1)
      const avgFlight = average(f.flightTimes).toFixed(1)
      const sessionNumber = userSamples.length - arr.length + index + 1
      return `
        <div class="sample-row">
          <strong>#${sessionNumber}</strong>
          <span class="preview">${escapeHtml(sample.inputPreview)}</span>
          <span>保持 ${avgDwell}ms</span>
          <span>飞行 ${avgFlight}ms</span>
          <span>${f.keyCount} 键</span>
        </div>
      `
    })
    .join('')
}

function handleExportProfile(): void {
  const userId = userIdInput.value.trim() || 'anonymous'
  const json = exportBiometricProfile(userId)
  if (!json) {
    showTransientError('当前用户还没有模型，请先完成至少一次输入提交。')
    return
  }
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `keystroke-profile-${userId}.json`
  a.click()
  URL.revokeObjectURL(url)
}

function handleImportProfile(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = (e) => {
    try {
      importBiometricProfile(e.target?.result as string)
      lastResult = undefined
      render()
      resultPanel.className = 'result-empty'
      resultPanel.innerHTML = '生物识别档案已导入，可直接开始输入验证。'
    } catch {
      showTransientError('档案导入失败，请检查文件格式是否正确。')
    }
  }
  reader.readAsText(file)
  ;(event.target as HTMLInputElement).value = ''
}

function showTransientError(message: string): void {
  resultPanel.className = 'result-box high'
  resultPanel.innerHTML = `<strong>${message}</strong>`
}

function riskLabel(riskLevel: 'low' | 'medium' | 'high'): string {
  if (riskLevel === 'low') return '低风险'
  if (riskLevel === 'medium') return '中风险'
  return '高风险'
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Missing element: ${id}`)
  return element as T
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (char) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    }
    return map[char]
  })
}

