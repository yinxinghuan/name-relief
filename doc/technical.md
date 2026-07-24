# Name Relief 技术文档

## 1. 技术栈

- 构建：Vite 5，`base: './'`。
- 语言：TypeScript，原生 DOM。
- 渲染：Three.js 0.181、WebGLRenderer、OrthographicCamera、ShaderMaterial。
- 输入：Pointer Events；双指通过活动 pointer map 识别。
- 平台身份：本地 `src/bridge.ts` 调用 Aigram `callAPI` bridge，1.8 秒超时后使用本地回退名。
- 音频：Web Audio API，在首次用户手势后按需创建 AudioContext。

## 2. 目录结构

- `src/main.ts`：页面状态、i18n、平台用户名、延迟初始化、进展、声音与幽灵手 DOM。
- `src/ReliefExperience.ts`：原版 shader 复原、纹理生成、raycast、双指、浮雕波、RAF 生命周期。
- `src/bridge.ts`：Aigram 原生/Web postMessage 请求桥。
- `src/style.css`：纸面视觉、浮雕标题锁定、加载、Material `touch_app` 幽灵手、隐藏提示和 12 段刻痕。
- `public/upstream/`：原版 `HAPPY DAYS` 字面与阴影纹理。
- `public/THIRD_PARTY_NOTICES.txt`：Paola Demichelis 原作、来源和 MIT 文本。
- `doc/`：需求、视觉、界面、技术与 QA 文档。

## 3. 核心模块

### 状态管理与主循环

页面状态由 `main.ts` 的局部变量与 DOM class 管理。IntersectionObserver 交叉率达到 0.08 才调用 `ReliefExperience.initialize()`。渲染循环只更新幽灵轨迹、浮雕波 uniform 和 renderer；离开可见区或 `document.hidden` 时取消 RAF，重新可见时恢复。

### 屏幕适配

renderer 使用容器 CSS 尺寸，像素比上限为 2。桌面沿用原版正交距离 8；竖屏根据水平半视野计算，baseline 使用 8.4，产品模式使用 6.5，使姓名在窄屏更大而不改变原版基线。

产品标题是独立父层 DOM，平台 guest shell 存在时通过 `body:has(#alteru-guest-banner)` 从顶部 22px 移至 88px；320px 宽时主标题降为 33px。`?baseline=1` 隐藏标题，不改变原版画面。

### Shader 与交互

主字面沿用原作 15×15、100×100 网格、半径 3 和 cubic 位移。阴影是独立静态平面，在相同半径内降低 alpha。产品模式增加 `uPulse/uPulseRadius` 的环形 Z 位移，但 `?baseline=1` 中两者始终为 0。raycaster 直接命中字面 mesh，交点同时写入 `uDisplacement` 并把 UV 映射到 4×3 区域。

### 纹理

baseline 用 TextureLoader 读取本地原版 2048×2048 PNG。产品模式用 1536×1536 CanvasTexture 生成 1–3 行用户名；阴影纹理使用相同字形、15% alpha 和 14×18px 偏移。用户名只在本机内存生成，不上传、不保存。

### 音频与多语言

中文/英文由 `game_locale` 或浏览器语言选择。普通新区域使用 45ms 正弦音；完成使用 420ms 三角上滑和延迟高音。音频失败不影响渲染。

## 4. 扩展点

- 改位移手感：编辑 `ReliefExperience.ts` 的 `minDistance`、cubic 曲线和 Z 峰值。
- 改姓名排版：编辑 `splitName()` 与 `createTextTexture()` 的行数、字号和画布安全区。
- 改短体验阈值：编辑 `main.ts` 的 7 区完成条件与 8 秒重置时间。
- 换基线素材：替换 `public/upstream/` 两张纹理，并同步 notice；不得用新素材冒充原作基线。
- 加后端记录：在 `complete()` 中调用平台统计/存档，但不能阻塞第一层视觉和声音反馈。
- 抽取技能：仅抽取细分平面、双纹理阴影和 pointer displacement 合同，不包含用户名、UI、平台 bridge 或完成逻辑。
