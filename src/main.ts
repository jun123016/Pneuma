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
import type {
  FeatureVector,
  RiskLevel,
  TypingSample,
  UserTypingModel,
  VerificationComponent,
  VerificationKeyContribution,
  VerificationResult,
} from './types/keystroke'
import { createId } from './utils/id'
import { average } from './utils/math'

const MIN_SESSIONS = 3
const MAX_TIMING_BARS = 72
const MAX_KEY_ROWS = 10
const MAX_HEATMAP_KEYS = 48

interface ComponentView {
  component: VerificationComponent
  weight: number
  z?: number
  weightedZ?: number
}

interface ModelKeyWeight {
  key: string
  mean: number
  std: number
  count: number
  weight: number
}

const collector = new KeystrokeCollector()
let samples = loadSamples()
let lastResult: VerificationResult | undefined
let lastFeatureVector: FeatureVector | undefined

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main class="app-shell">
    <section class="hero-panel">
      <div>
        <p class="eyebrow">Keystroke Dynamics Demo</p>
        <h1>击键动力学生物识别实验台</h1>
        <p class="hero-copy">系统从按键停留、键间飞行和退格习惯中建立个人节奏模型，并把特征权重、按键贡献和建模进度直接展示出来。</p>
      </div>
      <div class="privacy-card">
        <strong>隐私边界</strong>
        <span>样本和模型只保存在当前浏览器 localStorage；请勿输入密码或敏感内容。</span>
      </div>
    </section>

    <section class="grid">
      <div class="card control-card">
        <h2>实验控制台</h2>
        <label>
          用户 ID
          <input id="userId" value="alice" autocomplete="off" />
        </label>
        <p class="hint-text">提交 ${MIN_SESSIONS} 次后进入验证阶段；拼音、英文或混合输入都可以。</p>
        <textarea id="typingInput" spellcheck="false" rows="5"
          placeholder="在这里自由输入一段文字...&#10;例如：woshiyigeren / I am typing freely / zhelisuibianshurunengrong"></textarea>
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
        <h2>管理员提示</h2>
        <div id="adminPanel" class="admin-ok">暂无风险提示。</div>
      </div>

      <div class="card process-card">
        <h2>建模过程</h2>
        <div id="modelProcess" class="model-process"></div>
      </div>

      <div class="card weight-card">
        <h2>权重可视化</h2>
        <div id="weightPanel" class="weight-panel"></div>
      </div>

      <div class="card model-viz-card">
        <h2>模型画像</h2>
        <div id="modelVisualization" class="model-visualization"></div>
      </div>
    </section>

    <section class="card chart-card">
      <div class="section-title-row">
        <h2>当前样本节奏</h2>
        <span>Dwell / Flight 序列</span>
      </div>
      <div id="chart" class="timing-chart"></div>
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
const weightPanel = getElement<HTMLDivElement>('weightPanel')
const modelVisualization = getElement<HTMLDivElement>('modelVisualization')
const chart = getElement<HTMLDivElement>('chart')

typingInput.addEventListener('focus', () => collector.start())
typingInput.addEventListener('keydown', (event) => collector.record(event))
typingInput.addEventListener('keyup', (event) => collector.record(event))

resetButton.addEventListener('click', resetInput)
clearDataButton.addEventListener('click', () => {
  clearAllData()
  samples = []
  lastResult = undefined
  lastFeatureVector = undefined
  resetInput()
  render()
})
submitButton.addEventListener('click', submitCurrentTyping)
exportProfileButton.addEventListener('click', handleExportProfile)
importProfileBtn.addEventListener('click', () => importProfileInput.click())
importProfileInput.addEventListener('change', handleImportProfile)
userIdInput.addEventListener('input', () => {
  lastResult = undefined
  lastFeatureVector = undefined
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

  const existing = findModel(userId)
  const model = updateModelIncremental(existing ?? createEmptyModel(userId), featureVector)
  upsertModel(model)

  lastFeatureVector = featureVector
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
  const modelSessionCount = model?.sessionCount ?? userSamples.length
  const progress = Math.min(100, Math.round((modelSessionCount / MIN_SESSIONS) * 100))
  const coveredKeyCount = model ? Object.keys(model.perKeyDwell).length : 0

  modelStatus.innerHTML = `
    ${renderMetricRow('当前用户', `<strong>${escapeHtml(userId)}</strong>`)}
    ${renderMetricRow('累计会话', `<strong>${modelSessionCount}</strong>`)}
    ${renderMetricRow(
      '模型状态',
      model?.isReady
        ? '<strong><span class="status-pill ready">已就绪</span></strong>'
        : `<strong><span class="status-pill warming">预热 ${modelSessionCount}/${MIN_SESSIONS}</span></strong>`,
    )}
    ${renderMetricRow('覆盖按键', `<strong>${coveredKeyCount} 个</strong>`)}
    ${renderMetricRow('累计按键', `<strong>${model?.totalKeystrokes ?? 0}</strong>`)}
  `

  modelProcess.innerHTML = renderModelProcess(userSamples, model, progress, lastFeatureVector)
  renderResultPanel(lastResult, model, modelSessionCount)
  renderAdminPanel(lastResult)
  weightPanel.innerHTML = renderWeightPanel(model, lastResult)
  modelVisualization.innerHTML = renderModelVisualization(model)
  renderTimingChart(lastFeatureVector)
}

function renderMetricRow(label: string, valueHtml: string): string {
  return `<div><span>${label}</span>${valueHtml}</div>`
}

function renderModelProcess(
  userSamples: TypingSample[],
  model: UserTypingModel | undefined,
  progress: number,
  lastFeature: FeatureVector | undefined,
): string {
  const steps = [
    renderPipelineStep('事件采集', userSamples.length > 0 ? `${userSamples.length} 次` : '等待输入', userSamples.length > 0),
    renderPipelineStep('特征提取', lastFeature ? `${lastFeature.keyCount} 键` : '等待样本', Boolean(lastFeature)),
    renderPipelineStep('增量建模', model ? `${model.totalKeystrokes} 键` : '尚未建模', Boolean(model)),
    renderPipelineStep('权重评分', model?.isReady ? '已启用' : '预热中', Boolean(model?.isReady)),
  ].join('')

  return `
    <div class="progress-row">
      <span>建模进度</span>
      <strong>${model?.isReady ? '已就绪' : `${progress}%`}</strong>
    </div>
    <div class="progress-track"><span style="width: ${progress}%"></span></div>
    <div class="model-pipeline">${steps}</div>
    <div class="sample-list">${renderSampleRows(userSamples)}</div>
  `
}

function renderPipelineStep(label: string, value: string, isDone: boolean): string {
  return `
    <div class="pipeline-step ${isDone ? 'done' : ''}">
      <span></span>
      <strong>${label}</strong>
      <small>${value}</small>
    </div>
  `
}

function renderResultPanel(
  result: VerificationResult | undefined,
  model: UserTypingModel | undefined,
  modelSessionCount: number,
): void {
  if (!result) {
    resultPanel.className = 'result-empty'
    resultPanel.innerHTML = model?.isReady
      ? '模型已就绪。提交新的输入后会显示验证分数和权重贡献。'
      : `还需 <strong>${Math.max(0, MIN_SESSIONS - modelSessionCount)}</strong> 次输入来建立基线模型。`
    return
  }

  resultPanel.className = `result-box ${result.riskLevel}`
  resultPanel.innerHTML = `
    <div class="score-ring" style="--score: ${result.score}">
      <span>${result.score}</span>
    </div>
    <div>
      <strong>${riskLabel(result.riskLevel)}</strong>
      <p>${result.message}</p>
      <small>dwell-z ${result.dwellZ} · flight-z ${result.flightZ} · backspace-z ${result.backspaceZ} · 综合 z ${result.breakdown.compositeZ} · 匹配键位 ${result.coveredKeys}</small>
    </div>
  `
}

function renderAdminPanel(result: VerificationResult | undefined): void {
  if (!result) {
    adminPanel.className = 'admin-ok'
    adminPanel.textContent = '暂无风险提示。'
    return
  }

  if (result.riskLevel === 'high') {
    adminPanel.className = 'admin-alert'
    adminPanel.textContent = '后台提醒：当前账号输入行为异常，建议管理员重点监控该会话。'
  } else if (result.riskLevel === 'medium') {
    adminPanel.className = 'admin-watch'
    adminPanel.textContent = '后台提醒：行为略有偏差，可加入观察列表。'
  } else {
    adminPanel.className = 'admin-ok'
    adminPanel.textContent = '暂无风险提示。'
  }
}

function renderWeightPanel(model: UserTypingModel | undefined, result: VerificationResult | undefined): string {
  if (!model) {
    return '<div class="empty-state">暂无模型。提交一次输入后会出现特征权重和按键分布。</div>'
  }

  return `
    <div class="visual-grid">
      <div class="visual-section">
        <div class="section-title-row compact">
          <h3>特征层权重</h3>
          <span>${result ? '本次贡献' : '评分配置'}</span>
        </div>
        <div class="component-stack">${renderComponentBars(model, result)}</div>
      </div>
      <div class="visual-section">
        <div class="section-title-row compact">
          <h3>${result ? '本次按键贡献' : '模型按键权重'}</h3>
          <span>${result ? 'z × log(n+1)' : 'log(n+1)'}</span>
        </div>
        <div class="weight-list">
          ${result ? renderKeyContributionRows(result.breakdown.keyContributions) : renderModelWeightRows(model)}
        </div>
      </div>
    </div>
  `
}

function renderComponentBars(model: UserTypingModel, result: VerificationResult | undefined): string {
  const components = getComponentViews(model, result)
  const max = Math.max(0.001, ...components.map((item) => item.weightedZ ?? item.weight))

  return components
    .map((item) => {
      const width = result ? stylePercent((item.weightedZ ?? 0) / max) : stylePercent(item.weight)
      const className = item.z === undefined ? 'neutral' : zClass(item.z)
      return `
        <div class="component-row ${className}">
          <div>
            <strong>${componentLabel(item.component)}</strong>
            <small>权重 ${formatPercent(item.weight, 1)}${item.z === undefined ? '' : ` · z ${formatMetric(item.z)}`}</small>
          </div>
          <div class="bar-line"><span style="width: ${width}%"></span></div>
          <b>${item.weightedZ === undefined ? formatPercent(item.weight, 0) : formatMetric(item.weightedZ)}</b>
        </div>
      `
    })
    .join('')
}

function getComponentViews(model: UserTypingModel, result: VerificationResult | undefined): ComponentView[] {
  if (result) {
    return result.breakdown.componentContributions.map((item) => ({
      component: item.component,
      weight: item.weight,
      z: item.z,
      weightedZ: item.weightedZ,
    }))
  }

  const components: VerificationComponent[] =
    model.backspaceRateMean === undefined ? ['dwell', 'flight'] : ['dwell', 'flight', 'backspace']
  const weight = 1 / components.length
  return components.map((component) => ({ component, weight }))
}

function renderKeyContributionRows(rows: VerificationKeyContribution[]): string {
  if (rows.length === 0) {
    return '<div class="empty-state">本次样本没有命中已积累至少 3 次的按键，dwell 项会被视为高偏差。</div>'
  }

  const visibleRows = [...rows].sort((a, b) => b.weightedZ - a.weightedZ).slice(0, MAX_KEY_ROWS)
  const max = Math.max(0.001, ...visibleRows.map((row) => row.weightedZ))

  return visibleRows
    .map(
      (row) => `
        <div class="weight-row">
          <div class="weight-row-head">
            <span class="key-badge">${escapeHtml(formatKeyLabel(row.key))}</span>
            <strong>${formatMetric(row.weightedZ)}</strong>
          </div>
          <div class="bar-line ${zClass(row.z)}"><span style="width: ${stylePercent(row.weightedZ / max)}%"></span></div>
          <small>样本 ${formatMs(row.sessionMean)} · 模型 ${formatMs(row.modelMean)} ± ${formatMs(row.modelStd)} · z ${formatMetric(row.z)} · 权重 ${formatMetric(row.weight)}</small>
        </div>
      `,
    )
    .join('')
}

function renderModelWeightRows(model: UserTypingModel): string {
  const rows = getModelKeyWeights(model).slice(0, MAX_KEY_ROWS)
  if (rows.length === 0) {
    return '<div class="empty-state">模型里还没有可展示的按键统计。</div>'
  }

  const max = Math.max(0.001, ...rows.map((row) => row.weight))
  return rows
    .map(
      (row) => `
        <div class="weight-row">
          <div class="weight-row-head">
            <span class="key-badge">${escapeHtml(formatKeyLabel(row.key))}</span>
            <strong>${formatMetric(row.weight)}</strong>
          </div>
          <div class="bar-line neutral"><span style="width: ${stylePercent(row.weight / max)}%"></span></div>
          <small>均值 ${formatMs(row.mean)} · 标准差 ${formatMs(row.std)} · n=${row.count}</small>
        </div>
      `,
    )
    .join('')
}

function renderModelVisualization(model: UserTypingModel | undefined): string {
  if (!model) {
    return '<div class="empty-state">暂无模型画像。完成输入后会显示键位热力图和全局节奏参数。</div>'
  }

  const weights = getModelKeyWeights(model)
  const maxCount = Math.max(1, ...weights.map((item) => item.count))
  const totalDwellObservations = weights.reduce((sum, item) => sum + item.count, 0)

  return `
    <div class="model-kpis">
      <div><span>键位覆盖</span><strong>${weights.length}</strong></div>
      <div><span>Dwell 观测</span><strong>${totalDwellObservations}</strong></div>
      <div><span>Flight 基线</span><strong>${formatMs(model.globalFlightMean)}</strong><small>± ${formatMs(model.globalFlightStd)}</small></div>
      <div><span>退格率</span><strong>${formatPercent(model.backspaceRateMean ?? 0, 1)}</strong><small>± ${formatPercent(model.backspaceRateStd ?? 0, 1)}</small></div>
    </div>
    <div class="key-heatmap">
      ${renderKeyHeatmap(weights, maxCount)}
    </div>
    <div class="model-dwell-bars">
      ${renderModelDwellBars(weights)}
    </div>
  `
}

function renderKeyHeatmap(weights: ModelKeyWeight[], maxCount: number): string {
  if (weights.length === 0) {
    return '<div class="empty-state">还没有键位统计。</div>'
  }

  return weights
    .slice(0, MAX_HEATMAP_KEYS)
    .map((item) => {
      const intensity = Math.max(0.16, item.count / maxCount)
      const hue = Math.round(172 - intensity * 132)
      const title = `${formatKeyLabel(item.key)} · n=${item.count} · 权重=${formatMetric(item.weight)} · μ=${formatMs(item.mean)}`
      return `
        <span class="key-tile" style="--tile-alpha: ${intensity.toFixed(3)}; --tile-hue: ${hue}" title="${escapeHtml(title)}">
          <strong>${escapeHtml(formatKeyLabel(item.key))}</strong>
          <small>${formatMetric(item.weight)}</small>
        </span>
      `
    })
    .join('')
}

function renderModelDwellBars(weights: ModelKeyWeight[]): string {
  const rows = weights.slice(0, 8)
  if (rows.length === 0) return ''

  const max = Math.max(1, ...rows.map((row) => row.mean + row.std))
  return rows
    .map(
      (row) => `
        <div class="model-stat-row">
          <span class="key-badge">${escapeHtml(formatKeyLabel(row.key))}</span>
          <div class="range-track">
            <span class="range-mean" style="width: ${stylePercent(row.mean / max)}%"></span>
            <span class="range-std" style="width: ${stylePercent(row.std / max)}%"></span>
          </div>
          <strong>${formatMs(row.mean)}</strong>
        </div>
      `,
    )
    .join('')
}

function renderTimingChart(feature: FeatureVector | undefined): void {
  if (!feature) {
    chart.className = 'timing-chart empty'
    chart.innerHTML = '<div class="empty-state">提交一次输入后显示 dwell 和 flight 的时间序列。</div>'
    return
  }

  const dwellValues = feature.dwellTimes.slice(0, MAX_TIMING_BARS)
  const flightValues = feature.flightTimes.slice(0, MAX_TIMING_BARS)
  const max = Math.max(
    1,
    ...dwellValues.map((value) => Math.abs(value)),
    ...flightValues.map((value) => Math.abs(value)),
  )

  chart.className = 'timing-chart'
  chart.innerHTML = `
    <div class="chart-summary">
      <div><span>平均 Dwell</span><strong>${formatMs(average(feature.dwellTimes))}</strong></div>
      <div><span>平均 Flight</span><strong>${formatMs(average(feature.flightTimes))}</strong></div>
      <div><span>退格次数</span><strong>${feature.backspaceCount}</strong></div>
      <div><span>总时长</span><strong>${formatSeconds(feature.totalDuration)}</strong></div>
    </div>
    ${renderTimingLane('Dwell 按住时长', dwellValues, max, 'dwell')}
    ${renderTimingLane('Flight 键间间隔', flightValues, max, 'flight')}
  `
}

function renderTimingLane(label: string, values: number[], max: number, kind: 'dwell' | 'flight'): string {
  const bars =
    values.length === 0
      ? '<div class="empty-state small">样本太短，暂无序列。</div>'
      : values
          .map((value, index) => {
            const height = Math.max(4, Math.min(132, (Math.abs(value) / max) * 132))
            const title = `${label} #${index + 1}: ${formatMs(value)}`
            return `<span class="timing-bar ${kind} ${value < 0 ? 'negative' : ''}" style="height: ${height}px" title="${escapeHtml(title)}"></span>`
          })
          .join('')

  return `
    <div class="timing-lane">
      <div class="timing-lane-head">
        <strong>${label}</strong>
        <small>${values.length} 个观测</small>
      </div>
      <div class="timing-bars">${bars}</div>
    </div>
  `
}

function getUserSamples(userId: string): TypingSample[] {
  return samples.filter((s) => s.userId === userId)
}

function renderSampleRows(userSamples: TypingSample[]): string {
  if (userSamples.length === 0) {
    return '<div class="sample-empty">暂无样本。输入并提交后开始建模。</div>'
  }

  return userSamples
    .slice(-8)
    .map((sample, index, arr) => {
      const f = sample.featureVector
      const avgDwell = average(f.dwellTimes)
      const avgFlight = average(f.flightTimes)
      const sessionNumber = userSamples.length - arr.length + index + 1
      return `
        <div class="sample-row">
          <strong>#${sessionNumber}</strong>
          <span class="preview">${escapeHtml(sample.inputPreview)}</span>
          <span>Dwell ${formatMs(avgDwell)}</span>
          <span>Flight ${formatMs(avgFlight)}</span>
          <span>${f.keyCount} 键 · ${formatShortTime(sample.createdAt)}</span>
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
      lastFeatureVector = undefined
      render()
      resultPanel.className = 'result-empty'
      resultPanel.innerHTML = '生物识别档案已导入，可以直接开始输入验证。'
    } catch {
      showTransientError('档案导入失败，请检查文件格式是否正确。')
    }
  }
  reader.readAsText(file)
  ;(event.target as HTMLInputElement).value = ''
}

function showTransientError(message: string): void {
  resultPanel.className = 'result-box high'
  resultPanel.innerHTML = `<strong>${escapeHtml(message)}</strong>`
}

function getModelKeyWeights(model: UserTypingModel): ModelKeyWeight[] {
  return Object.entries(model.perKeyDwell)
    .map(([key, stats]) => ({
      key,
      mean: stats.mean,
      std: stats.std,
      count: stats.count,
      weight: Math.log(stats.count + 1),
    }))
    .sort((a, b) => b.weight - a.weight)
}

function componentLabel(component: VerificationComponent): string {
  if (component === 'dwell') return 'Dwell 按住时长'
  if (component === 'flight') return 'Flight 键间间隔'
  return 'Backspace 退格率'
}

function riskLabel(riskLevel: RiskLevel): string {
  if (riskLevel === 'low') return '低风险'
  if (riskLevel === 'medium') return '中风险'
  return '高风险'
}

function zClass(z: number): string {
  if (z < 1.2) return 'low'
  if (z < 2.4) return 'medium'
  return 'high'
}

function formatKeyLabel(key: string): string {
  if (key === ' ') return 'Space'
  if (key.length > 8) return key.slice(0, 8)
  return key
}

function formatMetric(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : '0.00'
}

function formatMs(value: number): string {
  return `${Number.isFinite(value) ? value.toFixed(1) : '0.0'}ms`
}

function formatSeconds(value: number): string {
  return `${(value / 1000).toFixed(1)}s`
}

function formatPercent(value: number, digits: number): string {
  return `${(value * 100).toFixed(digits)}%`
}

function formatShortTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function stylePercent(value: number): number {
  return Math.max(0, Math.min(100, value * 100))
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
