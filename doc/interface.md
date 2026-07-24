# Name Relief 界面简报

## Product frame

- 玩家与场景：在 AlterU 竖向内容流里首次刷到作品的移动端用户。
- 单次时长：15–35 秒。
- 核心交互：手指滑过自己的名字，使字面像柔软纸张一样局部隆起。
- 情绪承诺：熟悉的名字突然拥有可触摸的体积。
- 主要焦点：占据画面中央 70% 的字形表面和随触摸变化的阴影。

## Screen and state inventory

- 进入：纸白留白中等待姓名与渲染器就绪。
- 核心体验：名字字面、阴影、真实触摸位移与无文字的幽灵手演示。
- 隐藏交互提示：只提示双指按压；首次双指或完成后消失。
- 加载/错误：加载只显示一条细线；WebGL 不可用时给出双语错误文字。
- 完成：全名发生一次中央向外的浮雕呼吸，随后回到可继续触摸的状态。
- 社交/排行榜：无；本体验不需要积分或排行榜。

## Environment

- 平台：Aigram/AlterU iframe 与独立 GitHub Pages。
- 方向与视口：竖屏优先，390×844 与 320×568；桌面仍保持原作全屏构图。
- 输入：Pointer、Touch、鼠标；键盘 `Space` 仅作为 QA 触发高潮。
- 安全区：顶部 52px、底部 36px 不放关键字形。
- 性能：未进入可见区不创建 WebGLRenderer；页面隐藏时停止 RAF。

## Content and assets

- 原版资产：Paola Demichelis 的 `happydays.png` 与 `happydays_shadow.png`。
- 产品内容：平台用户名通过 CanvasTexture 生成，不上传、不落盘。
- 图标：Google Material `touch_app` 路径，仅用于幽灵手。
- 语言：中文/英文；主要体验不依赖文字。
- 可访问性：`prefers-reduced-motion` 下关闭自动幽灵手和完整浮雕波。

## Direction inputs

- 参考：Animated Letters Shader 的纸面、黑字、局部顶起和阴影消隐。
- 明确反感：霓虹渐变、玻璃卡片、设备外框、播放按钮、传统分数 HUD。
- 决策：保持原作克制的黑白空间，产品层增加纸面套印标题、姓名、极细进度刻痕与隐藏手势提示；标题固定在 guest shell 下方，不参与触控。
