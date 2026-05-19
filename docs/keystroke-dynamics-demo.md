# Keystroke Dynamics Identity Demo 开发文档

## 1. 项目背景

随着远程办公、自动化脚本、AI Agent、远程控制工具和账号代操作越来越普遍，传统身份认证方式面临新的挑战。

即使用户已经完成密码登录或多因素认证，系统仍然无法持续确认当前操作人是否仍然是账号本人。

本项目尝试使用 **击键动力学 Keystroke Dynamics** 作为一种行为生物特征信号，通过分析用户输入文本时的按键节奏、停顿、按键保持时间和修正行为，判断当前输入行为是否符合用户历史风格。

本项目定位为学习性质的前端实验 demo，重点验证：

- 击键数据采集
- 行为特征提取
- 用户输入风格建模
- 相似度计算
- 风险评分与提示

本项目不以生产级安全认证为目标。

---

## 2. 核心结论：是否必须有后端

**不必须。**

如果目标是学习、实验和验证身份识别建模思路，完全可以使用纯前端 TypeScript 实现。

纯前端可以完成：

| 能力 | 纯前端 TypeScript 是否可做 |
|---|---|
| 采集 `keydown` / `keyup` | 可以 |
| 使用 `performance.now()` 记录时间 | 可以 |
| 提取 dwell time / flight time | 可以 |
| 建立用户输入模板 | 可以 |
| 本地保存样本和模型 | 可以，使用 `localStorage` 或 `IndexedDB` |
| 计算相似度和风险分数 | 可以 |
| 模拟管理员风险提醒 | 可以 |
| 多用户实验 | 可以 |
| 防篡改、防重放、真实风控 | 不适合，需要后端 |
| 生产级安全认证 | 不适合，需要后端与其他认证方式配合 |

因此，第一版推荐定位为：

> 一个纯前端击键动力学身份识别实验系统，用于验证行为特征采集、建模、相似度计算和风险提示逻辑。

---

## 3. 项目定位

本项目不是完整登录系统，也不是生产级身份认证产品，而是一个 **行为识别中间件原型**。

它可以为业务系统提供一个风险信号：

```text
当前输入行为是否像账号本人？
```

在真实系统中，它更适合作为辅助信号，而不是唯一认证依据。

示例使用方式：

```text
用户输入内容
   ↓
采集击键特征
   ↓
与历史模型比对
   ↓
生成风险评分
   ↓
如果风险较高，提醒管理员重点监督
```

例如：某个业务系统检测到用户当前输入行为与本人历史模型差异较大，不直接阻断业务，而是在后台生成提醒：

```text
当前账号输入行为异常，建议管理员重点监督该会话。
```

---

## 4. 项目目标

### 4.1 核心目标

构建一个纯前端 TypeScript demo，完成以下能力：

1. 采集用户输入过程中的 `keydown` 和 `keyup` 事件。
2. 记录每个按键的高精度时间戳。
3. 提取击键动力学特征。
4. 基于多次输入建立用户行为模板。
5. 对新的输入样本进行相似度匹配。
6. 输出身份拟合分数和风险等级。
7. 模拟中间件式风险提醒。

### 4.2 非目标

本 demo 暂不解决以下问题：

1. 不提供生产级登录认证。
2. 不保证前端数据不可篡改。
3. 不防御高级脚本模拟。
4. 不提供云端用户管理。
5. 不处理完整隐私合规流程。
6. 不替代密码、MFA 或 WebAuthn。

---

## 5. 为什么可以纯前端实现

本 demo 的核心逻辑包括：

- 事件采集
- 特征计算
- 模型存储
- 相似度计算
- 风险展示

这些都可以在浏览器中完成。

浏览器提供键盘事件：

```ts
window.addEventListener("keydown", handler);
window.addEventListener("keyup", handler);
```

前端可以通过 `performance.now()` 获取高精度时间戳：

```ts
const time = performance.now();
```

用户模型可以临时保存在：

- `localStorage`
- `IndexedDB`
- 浏览器内存

因此，在学习和验证阶段，不需要后端。

---

## 6. 什么时候需要后端

如果项目进入生产环境或更严肃的安全验证阶段，则需要后端。

后端主要用于：

1. 安全存储用户行为模板。
2. 防止用户篡改模型数据。
3. 保存历史验证记录。
4. 管理多用户身份。
5. 进行服务端风控决策。
6. 与业务系统、管理员后台集成。
7. 进行模型训练与版本管理。
8. 加密存储敏感行为数据。
9. 对接告警系统、审计系统和权限系统。

---

## 7. 核心概念

### 7.1 击键事件

每次按键会产生两个主要事件：

```text
keydown：按下按键
keyup：释放按键
```

示例：

```json
[
  {
    "key": "a",
    "code": "KeyA",
    "type": "keydown",
    "time": 1200.5
  },
  {
    "key": "a",
    "code": "KeyA",
    "type": "keyup",
    "time": 1282.1
  }
]
```

### 7.2 按键保持时间 Dwell Time

按键保持时间表示某个按键从按下到释放的持续时间。

```text
dwellTime = keyupTime - keydownTime
```

### 7.3 飞行时间 Flight Time

飞行时间表示当前按键释放到下一个按键按下之间的时间。

```text
flightTime = nextKeydownTime - currentKeyupTime
```

### 7.4 按下间隔 Press-Press Interval

表示相邻两个按键按下之间的间隔。

```text
pressPressInterval = nextKeydownTime - currentKeydownTime
```

### 7.5 释放间隔 Release-Release Interval

表示相邻两个按键释放之间的间隔。

```text
releaseReleaseInterval = nextKeyupTime - currentKeyupTime
```

### 7.6 修正行为

用户输入过程中的错误修正也具有个体差异。

可以记录：

- `Backspace` 次数
- `Delete` 次数
- 错误后重新输入的时间
- 修正发生的位置
- 是否频繁使用方向键

---

## 8. 数据结构设计

### 8.1 原始击键事件

```ts
export type KeystrokeEventType = "keydown" | "keyup";

export interface KeystrokeEventRecord {
  key: string;
  code: string;
  type: KeystrokeEventType;
  time: number;
  repeat: boolean;
}
```

### 8.2 一次输入会话

```ts
export interface TypingSession {
  id: string;
  userId: string;
  targetText: string;
  inputText: string;
  startedAt: number;
  endedAt: number;
  events: KeystrokeEventRecord[];
}
```

### 8.3 特征向量

```ts
export interface FeatureVector {
  dwellTimes: number[];
  flightTimes: number[];
  pressPressIntervals: number[];
  releaseReleaseIntervals: number[];

  averageDwellTime: number;
  averageFlightTime: number;
  dwellTimeStd: number;
  flightTimeStd: number;

  totalDuration: number;
  charactersPerMinute: number;
  backspaceCount: number;
  pauseCount: number;
  maxPause: number;
}
```

### 8.4 用户模型

```ts
export interface UserTypingModel {
  userId: string;
  sampleCount: number;
  targetText: string;
  averageFeatureVector: FeatureVector;
  createdAt: number;
  updatedAt: number;
}
```

### 8.5 验证结果

```ts
export interface VerificationResult {
  userId: string;
  score: number;
  distance: number;
  riskLevel: "low" | "medium" | "high";
  passed: boolean;
  message: string;
}
```

---

## 9. MVP 功能设计

### 9.1 注册模式

用户需要多次输入同一段文本，例如 5 到 10 次。

示例文本：

```text
security requires human verification
```

每次输入后，系统采集完整击键数据。

当样本数量达到要求后，系统生成用户输入模型。

流程：

```text
选择用户
   ↓
展示固定文本
   ↓
用户输入文本
   ↓
采集击键事件
   ↓
提取特征
   ↓
保存样本
   ↓
生成平均模型
```

### 9.2 验证模式

用户再次输入同一段文本，系统提取当前特征，并与用户历史模型对比。

流程：

```text
选择用户
   ↓
展示固定文本
   ↓
用户输入文本
   ↓
采集击键事件
   ↓
提取当前特征
   ↓
与用户模型计算距离
   ↓
输出相似度与风险等级
```

### 9.3 风险提示模式

如果系统判断当前输入行为不像本人，则显示管理员提示。

示例：

```text
风险等级：高
当前输入行为与用户历史模型差异较大。
建议管理员重点监督该账号的后续操作。
```

---

## 10. 算法设计

### 10.1 初版算法选择

初版建议使用简单可解释的距离算法，而不是深度学习。

推荐优先级：

1. 欧氏距离
2. 曼哈顿距离
3. 余弦相似度
4. 动态时间规整 DTW

MVP 阶段推荐：

```text
标准化特征 + 欧氏距离
```

### 10.2 特征标准化

因为不同特征的数值范围不同，需要先进行归一化或标准化。

简单方式：

```ts
normalizedValue = value / baselineValue;
```

或者使用 z-score：

```text
z = (x - mean) / std
```

### 10.3 用户模板生成

假设用户录入了 5 次样本：

```text
sample1
sample2
sample3
sample4
sample5
```

对每个样本提取特征后，计算平均特征向量：

```text
userModel = average(sample1, sample2, sample3, sample4, sample5)
```

### 10.4 相似度计算

新样本与用户模板之间的距离越小，越像本人。

```text
distance = euclideanDistance(currentFeatureVector, userModelFeatureVector)
```

可以将距离转换为分数：

```text
score = max(0, 100 - distance * factor)
```

示例风险等级：

```text
score >= 80：低风险
60 <= score < 80：中风险
score < 60：高风险
```

---

## 11. 前端页面设计

建议包含以下区域：

1. 项目说明区
2. 用户选择区
3. 模式选择区
4. 目标文本展示区
5. 输入框
6. 实时击键事件统计区
7. 模型状态区
8. 验证结果区
9. 管理员提示区
10. 可视化图表区

推荐界面结构：

```text
+------------------------------------------------+
| Keystroke Dynamics Identity Demo               |
+------------------------------------------------+
| 用户： [alice ▼]                                |
| 模式： [注册] [验证]                            |
+------------------------------------------------+
| 请输入以下文本：                                |
| security requires human verification            |
+------------------------------------------------+
| 输入框：                                        |
| [                                            ]  |
+------------------------------------------------+
| 当前采集：                                      |
| keydown: 32, keyup: 32, backspace: 1            |
+------------------------------------------------+
| 验证结果：                                      |
| Score: 84                                       |
| Risk: Low                                       |
| Message: 行为模式与历史模型接近                 |
+------------------------------------------------+
| 管理员提示：                                    |
| 暂无风险                                        |
+------------------------------------------------+
```

---

## 12. 推荐项目结构

如果使用 Vite + TypeScript，可以采用以下结构：

```text
keystroke-dynamics-demo/
├─ index.html
├─ package.json
├─ tsconfig.json
├─ vite.config.ts
├─ src/
│  ├─ main.ts
│  ├─ style.css
│  ├─ types/
│  │  └─ keystroke.ts
│  ├─ collector/
│  │  └─ KeystrokeCollector.ts
│  ├─ features/
│  │  └─ extractFeatures.ts
│  ├─ model/
│  │  ├─ buildUserModel.ts
│  │  └─ verifyTyping.ts
│  ├─ storage/
│  │  └─ localModelStore.ts
│  ├─ utils/
│  │  ├─ math.ts
│  │  └─ id.ts
│  └─ ui/
│     └─ renderResult.ts
└─ docs/
   └─ keystroke-dynamics-demo.md
```

---

## 13. 核心模块说明

### 13.1 KeystrokeCollector

负责采集键盘事件。

职责：

- 监听 `keydown`
- 监听 `keyup`
- 使用 `performance.now()` 记录时间
- 忽略无关按键
- 生成事件列表
- 开始、停止、重置采集

### 13.2 extractFeatures

负责从原始事件中提取特征。

输入：

```ts
KeystrokeEventRecord[]
```

输出：

```ts
FeatureVector
```

主要计算：

- dwell time
- flight time
- press-press interval
- release-release interval
- 平均值
- 标准差
- 总输入时间
- backspace 次数
- 停顿次数

### 13.3 buildUserModel

负责根据多个输入样本建立用户模板。

输入：

```ts
FeatureVector[]
```

输出：

```ts
UserTypingModel
```

### 13.4 verifyTyping

负责验证当前样本是否符合用户模型。

输入：

```ts
currentFeature: FeatureVector
userModel: UserTypingModel
```

输出：

```ts
VerificationResult
```

### 13.5 localModelStore

负责本地保存和读取模型。

初版可以使用：

```ts
localStorage
```

后续如果数据较多，可以换成：

```ts
IndexedDB
```

---

## 14. 初版技术选型

### 14.1 推荐方案

```text
Vite + TypeScript + 原生 DOM
```

原因：

1. 轻量。
2. 学习成本低。
3. 不依赖复杂框架。
4. 更容易聚焦算法和数据。
5. 适合 demo 验证。

### 14.2 可选方案

如果希望界面更工程化，可以使用：

```text
Vite + React + TypeScript
```

但 React 不是必须。

---

## 15. 中间件式使用设想

在真实业务中，本系统可以作为风险评分模块存在。

示例：

```ts
const result = verifyTyping(currentInput, userModel);

if (result.riskLevel === "high") {
  notifyAdmin({
    userId,
    message: "当前输入行为与用户历史模型不匹配，建议重点监督。",
    score: result.score,
  });
}
```

在生产环境中，`notifyAdmin` 应该调用后端 API。

但在 demo 中，可以只在页面显示模拟提示。

---

## 16. 安全与隐私注意事项

击键动力学属于行为生物特征，具有一定敏感性。

即使是 demo，也建议遵守以下原则：

1. 明确告知用户正在采集击键节奏。
2. 不采集密码输入框内容。
3. 不上传数据。
4. 本地数据允许清空。
5. 不记录敏感文本。
6. 尽量只保存特征，不长期保存原始事件。
7. 明确标注本项目仅用于学习与实验。

页面建议提供：

```text
清空本地模型
清空采集数据
导出样本
关闭采集
```

本地存储键名示例：

```text
keystroke-demo:user-models
keystroke-demo:samples
```

---

## 17. 评估方法

### 17.1 单用户稳定性测试

同一个用户输入同一段文本 10 次，观察分数是否稳定。

目标：

```text
本人样本分数应普遍较高。
```

### 17.2 多用户区分测试

让不同用户输入同一段文本。

目标：

```text
非本人样本分数应明显低于本人样本。
```

### 17.3 疲劳影响测试

同一个用户在不同时间段输入。

目标：

```text
观察状态变化对识别结果的影响。
```

### 17.4 设备影响测试

同一个用户使用不同键盘输入。

目标：

```text
观察键盘设备是否显著影响模型。
```

---

## 18. 后续扩展方向

### 18.1 随机文本挑战

初版使用固定文本。

后续可以改为随机文本，减少重放攻击风险。

### 18.2 DTW 动态时间规整

对于不同长度或轻微错位的时间序列，可以使用 DTW 计算相似度。

### 18.3 One-Class 模型

可以使用 One-Class SVM、Isolation Forest 等方式对单用户行为建模。

浏览器端可以尝试使用 JavaScript 机器学习库。

### 18.4 可视化

可以增加图表：

- dwell time 折线图
- flight time 折线图
- 本人与当前样本对比图
- 风险分数变化曲线

### 18.5 后端化

如果后续进入完整系统，可以增加：

```text
Frontend Collector
   ↓
Backend API
   ↓
Feature Extractor
   ↓
Model Store
   ↓
Risk Engine
   ↓
Admin Dashboard
```

推荐后端技术：

- FastAPI
- Node.js
- PostgreSQL
- Redis
- scikit-learn
- WebAuthn

---

## 19. MVP 迭代计划

### Phase 1：纯前端采集

目标：

- 页面输入框
- 监听 keydown / keyup
- 展示原始事件
- 统计输入耗时

### Phase 2：特征提取

目标：

- 计算 dwell time
- 计算 flight time
- 计算平均值、标准差
- 统计 backspace 次数

### Phase 3：用户建模

目标：

- 支持多次注册样本
- 生成用户平均模型
- 保存到 localStorage

### Phase 4：身份验证

目标：

- 输入测试样本
- 与用户模型计算距离
- 输出 score
- 输出 riskLevel

### Phase 5：风险提示模拟

目标：

- 低风险：允许继续
- 中风险：提示关注
- 高风险：模拟管理员告警

---

## 20. 项目结论

本项目可以纯前端 TypeScript 实现。

对于学习和验证击键动力学身份识别来说，前端 demo 已经足够。

推荐先完成：

```text
固定文本 + 多次注册 + 平均模板 + 欧氏距离 + 风险评分
```

等验证思路成立后，再考虑引入后端、随机文本挑战、模型训练和真实系统集成。
