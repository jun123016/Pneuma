# Keystroke Dynamics 击键动力学身份识别实验台

基于击键节奏的行为生物识别 Demo，使用 **Vite + TypeScript**，无后端依赖，所有数据存储在浏览器 `localStorage`。

---

## 快速上手

```bash
npm install
npm run dev      # 开发服务器 → http://localhost:5173
npm run build    # 生产构建
```

---

## 核心思路

每个人的击键节奏都有独特的生物特征：按住某个键的时长（**dwell time**）、松开一个键到按下下一个键的间隔（**flight time**）、以及打字中退格修正的频率，都因人而异且保持相对稳定。

本系统捕获这三类特征，为每位用户建立统计分布模型，之后每次输入都与该分布进行比对，输出一个 0–100 的拟合分数。

> 无需固定文本。随意输入拼音、英文或混合内容均可。输入次数越多，模型越精准。

---

## 系统架构

```
键盘事件
  │
  ▼
KeystrokeCollector          采集 keydown / keyup 时间戳
  │
  ▼
extractFeatures             计算三类原始特征
  │  perKeyDwell             按键名分组的 dwell 时间列表
  │  flightTimes             全局 flight 时间序列
  │  backspaceCount          退格次数
  │
  ▼
updateModelIncremental      Chan 并行方差算法增量更新模型
  │
  ▼
UserTypingModel             生物识别参数（纯统计量，可导出/导入）
  │  perKeyDwell[key]        { mean, std, count }
  │  globalFlightMean/Std
  │  backspaceRateMean/Std
  │
  ▼
verifyTyping                三特征加权 z-score → 拟合分数
```

---

## 特征提取

### 1. Dwell Time（按键停留时长）

对每次按键记录 `keydown` 和 `keyup` 的精确时间戳（`performance.now()`，精度 ≤ 1 ms）：

$$d_k = t_{\text{up},k} - t_{\text{down},k} \quad (\text{ms})$$

按**键名**（`e.key`）分组，同一次会话中键 $k$ 的所有 dwell 时长构成列表 $D_k = \{d_{k,1}, d_{k,2}, \ldots\}$。

### 2. Flight Time（键间飞行时长）

相邻两次击键之间"松开 → 按下"的间隔：

$$f_i = t_{\text{down},i+1} - t_{\text{up},i} \quad (\text{ms})$$

反映打字节奏的整体速度感和流畅度。

### 3. Backspace Rate（退格率）

$$r_{bs} = \frac{N_{\text{backspace}}}{N_{\text{keys}}}$$

反映打字时的纠错频率，个体差异显著且稳定。

---

## 建模算法

### 每键统计结构

对每个键 $k$ 维护一个三元组：

$$\text{KeyStats}_k = (\mu_k,\ \sigma_k,\ n_k)$$

- $\mu_k$：历史 dwell 时长均值（ms）
- $\sigma_k$：历史 dwell 时长标准差（ms）
- $n_k$：累积观测次数

### Chan 并行方差算法（增量更新）

传统做法：每次提交都重新 pool 全部历史原始数据，计算量随样本数线性增长。

本系统改用 **Chan et al. 并行方差算法**（1979），将两组统计量 $A = (\mu_A, \sigma_A, n_A)$ 和 $B = (\mu_B, \sigma_B, n_B)$ 直接合并，**无需保存原始数据**：

$$n_{A \cup B} = n_A + n_B$$

$$\delta = \mu_B - \mu_A$$

$$\mu_{A \cup B} = \mu_A + \delta \cdot \frac{n_B}{n_{A \cup B}}$$

$$M_{2,A \cup B} = \underbrace{\sigma_A^2 \cdot n_A}_{M_{2,A}} + \underbrace{\sigma_B^2 \cdot n_B}_{M_{2,B}} + \frac{\delta^2 \cdot n_A \cdot n_B}{n_{A \cup B}}$$

$$\sigma_{A \cup B} = \sqrt{\frac{M_{2,A \cup B}}{n_{A \cup B}}}$$

每次新会话只需 $O(|\text{keys in session}|)$ 的计算，与历史会话数无关。

### 模型就绪条件

累积 **≥ 3 次会话**（`MIN_SESSIONS = 3`）后，`model.isReady = true`，开始自动验证。

---

## 验证算法

### Step 1：Per-key Dwell Z-score（加权）

对本次会话中出现的每个键 $k$，计算其均值偏差：

$$z_k = \left| \frac{\bar{d}_k^{\text{session}} - \mu_k}{\sigma_k + \varepsilon_d} \right|, \quad \varepsilon_d = 8\ \text{ms}$$

$\varepsilon_d$ 防止 $\sigma_k \to 0$ 时除零（新键或高度稳定的键）。

对键的可信度用 $\log(n_k + 1)$ 加权——观测越多的键权重越高，但 log 尺度避免高频键极端主导：

$$z_{\text{dwell}} = \frac{\displaystyle\sum_{k \in \mathcal{K}} z_k \cdot \ln(n_k + 1)}{\displaystyle\sum_{k \in \mathcal{K}} \ln(n_k + 1)}, \quad \mathcal{K} = \{k : n_k \geq 3\}$$

若 $|\mathcal{K}| = 0$（没有键有足够观测），则 $z_{\text{dwell}} = 4$（最高惩罚）。

### Step 2：Global Flight Z-score

$$z_{\text{flight}} = \left| \frac{\bar{f}^{\text{session}} - \mu_f}{\sigma_f + \varepsilon_f} \right|, \quad \varepsilon_f = 12\ \text{ms}$$

### Step 3：Backspace Rate Z-score

$$z_{\text{bs}} = \left| \frac{r_{bs}^{\text{session}} - \mu_{bs}}{\sigma_{bs} + \varepsilon_{bs}} \right|, \quad \varepsilon_{bs} = 0.02$$

仅当模型已积累退格率数据（`backspaceRateMean !== undefined`）时纳入计算，向后兼容旧格式模型。

### Step 4：综合分数

$$C = \begin{cases} \dfrac{z_{\text{dwell}} + z_{\text{flight}} + z_{\text{bs}}}{3} & \text{有退格模型} \\[8pt] \dfrac{z_{\text{dwell}} + z_{\text{flight}}}{2} & \text{无退格数据（旧模型）} \end{cases}$$

$$\text{score} = \text{clamp}\!\left(\, 100 - C \times 20,\ 0,\ 100 \right)$$

| 分数区间 | 风险等级 | 含义 |
|---|---|---|
| ≥ 80 | 🟢 低风险 | 行为模式高度吻合 |
| 60 – 79 | 🟡 中风险 | 存在一定偏差，建议关注 |
| < 60 | 🔴 高风险 | 行为差异显著，建议管理员介入 |

---

## 生物识别参数存储

`UserTypingModel` 本身即完整的生物识别参数档案——只含统计量，不含任何原始击键数据，体积约 1–3 KB：

```json
{
  "userId": "alice",
  "sessionCount": 8,
  "totalKeystrokes": 612,
  "perKeyDwell": {
    "a": { "mean": 94.2, "std": 11.8, "count": 53 },
    "n": { "mean": 88.7, "std":  9.3, "count": 41 }
  },
  "globalFlightMean": 138.4,
  "globalFlightStd": 35.2,
  "backspaceRateMean": 0.043,
  "backspaceRateStd": 0.021,
  "isReady": true
}
```

**导出**：点击「导出识别档案」，下载 `keystroke-profile-{userId}.json`。

**导入**：在另一台设备点击「导入识别档案」，选择 JSON 文件，无需重新采集即可直接验证身份。

> 导出后原始打字记录可随时清空，仅凭这份参数档案即可完成后续所有身份验证。

---

## 项目结构

```
src/
├── collector/
│   └── KeystrokeCollector.ts   采集 keydown/keyup 事件，管理会话生命周期
├── features/
│   └── extractFeatures.ts      原始事件 → FeatureVector（三类特征）
├── model/
│   ├── buildUserModel.ts        createEmptyModel / updateModelIncremental（Chan 算法）
│   └── verifyTyping.ts          加权 z-score 三特征验证
├── storage/
│   └── localModelStore.ts       localStorage CRUD + exportBiometricProfile / importBiometricProfile
├── types/
│   └── keystroke.ts             全局类型定义
├── utils/
│   ├── math.ts                  average / standardDeviation / clamp / combineKeyStats
│   └── id.ts                    createId（唯一 ID 生成）
├── main.ts                      UI 逻辑、事件绑定、渲染
└── style.css                    shadcn 风格样式
```

---

## 关键参数

| 常量 | 值 | 说明 |
|---|---|---|
| `MIN_SESSIONS` | 3 | 模型就绪所需最少会话数 |
| `DWELL_EPS` | 8 ms | dwell z-score 分母下限，防除零 |
| `FLIGHT_EPS` | 12 ms | flight z-score 分母下限 |
| `BACKSPACE_EPS` | 0.02 | 退格率 z-score 分母下限（≈ 2%） |
| count 阈值 | 3 | 单键观测不足时跳过，避免噪声 |

---

## 隐私说明

- 所有数据（击键事件、模型参数）**仅保存在当前浏览器的 `localStorage`**，不上传任何服务器。
- 导出的档案不含原始击键序列，仅含统计均值与标准差。
- **请勿在输入框中键入密码或任何敏感内容。**

---

## 技术栈

- **Vite 8** + **TypeScript 6** — `vanilla-ts` 模板，零运行时依赖
- **`performance.now()`** — 亚毫秒级时间戳
- **Chan 并行方差算法** — 无状态增量建模
- **localStorage** — 客户端持久化
