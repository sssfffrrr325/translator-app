# 漫译台 Android 项目蓝图

更新日期：2026-11-22

当前版本：1.4.3（versionCode 11）

项目根目录：`C:\Users\sssfffrrr\Desktop\临时文件\translator app`

本文面向后续接手项目的 AI Agent。它描述当前源码中真实存在的能力、数据契约、处理流程、已知限制和修改约束。若本文与代码冲突，以源码为准。

## 1. 项目定位

漫译台是一个 Android 本地优先的漫画翻译应用，支持：

1. 从相册、文件或相机导入漫画页。
2. 在应用内 WebView 浏览器登录网站并扫描漫画图片。
3. 用设备端 ML Kit 完成日文 OCR、场景标签和脸部检测。
4. 用本地规则把 OCR 行合并为气泡级区域。
5. 通过作品级术语表、最近译文和本地视觉提示增强文本翻译。
6. 调用 OpenAI Chat Completions 兼容接口完成纯文本翻译。
7. 在漫画页上显示动态字号译文和背景蒙版。
8. 在编辑器内修改、删除和添加文字区域。
9. 将作品、页面、图片、术语和翻译状态保存在设备本地。

当前设计刻意避免把漫画整页发送给付费图片模型。远程 API 只接收文字、术语和本地视觉分析生成的文字提示。

## 2. 系统架构

```mermaid
flowchart TD
  UI[React Mobile UI] --> Router[HashRouter Pages]
  UI --> Processing[ProcessingProvider / Pipeline]
  UI --> Repo[Dexie Repository]
  Repo --> IDB[(IndexedDB: works/pages/settings)]
  Processing --> LocalPlugin[Capacitor LocalOcr Plugin]
  LocalPlugin --> OCR[ML Kit Japanese OCR]
  LocalPlugin --> Labels[ML Kit Image Labeling]
  LocalPlugin --> Faces[ML Kit Face Detection]
  Processing --> Group[OCR Bubble Grouping]
  Processing --> Glossary[Glossary Discovery / Merge]
  Processing --> Visual[Visual Context Rules]
  Processing --> Translate[OpenAI-Compatible Text API]
  UI --> BrowserPage[BrowserPage]
  BrowserPage --> BrowserPlugin[ComicBrowser Plugin]
  BrowserPlugin --> BrowserActivity[ComicBrowserActivity WebView]
  UI --> Secure[SecureStorage Plugin]
  Secure --> Keystore[Android Keystore + SharedPreferences]
```

### 运行时分层

- Web UI：React 19、TypeScript、Vite。
- 原生容器：Capacitor 8 Android。
- Android 原生插件：
  - `LocalOcrPlugin`：OCR、图像标签、脸部检测。
  - `ComicBrowserPlugin`：打开内置浏览器、下载受 Cookie 保护的图片。
  - `SecureStoragePlugin`：用 Android Keystore 加密 API 密钥。
- 本地数据：Dexie + IndexedDB；漫画图片以 `Blob` 保存。
- 远程服务：任何兼容 `/chat/completions` 的文本模型。

## 3. 技术栈与关键配置

| 层 | 技术 |
|---|---|
| 前端 | React 19、TypeScript 7、React Router 7 |
| 构建 | Vite 8 |
| 测试 | Vitest 5、Testing Library、fake-indexeddb |
| Android | Capacitor 8、Java、Gradle 8.14.3 |
| OCR/视觉 | Android ML Kit |
| 本地数据库 | Dexie 4 / IndexedDB |
| API 密钥保护 | Android Keystore AES-GCM |
| 最低 Android 版本 | API 24 |
| 目标 SDK | 36 |

Android 配置：

```text
Application ID: com.manyitai.mobile
应用名: 漫译台
Web 资源目录: dist
Capacitor WebView: android/app/src/main/assets/public
```

## 4. 目录地图

### Web 前端

- `src/App.tsx`：路由定义和全局 Provider。
- `src/pages/ImportPage.tsx`：导入首页、相册/相机入口、最近书架。
- `src/pages/BrowserPage.tsx`：网页扫描、候选预览、选择与导入。
- `src/pages/LibraryPage.tsx`：作品与页面列表、术语表入口、重新处理。
- `src/pages/ShortLibraryPage.tsx`：短篇批次导入、完整页面平铺和页面级快速删除。
- `src/pages/ReaderPage.tsx`：原文/译文阅读与翻页。
- `src/pages/EditorPage.tsx`：本地识别、翻译、文字框编辑和自动保存。
- `src/pages/GlossaryPage.tsx`：作品级术语表 CRUD 和自动分析。
- `src/pages/SettingsPage.tsx`：API、模型、目标语言、翻译要求和连接测试。
- `src/components/MobilePageStage.tsx`：页面图片、蒙版、译文和编辑命中层。
- `src/layout/textLayout.ts`：动态字号、横竖排折行。
- `src/layout/maskLayout.ts`：蒙版安全区域和原文遮挡区域。
- `src/styles.css`：当前实际使用的全局和页面样式。

### 处理与平台

- `src/processing/autoPipeline.ts`：整章 OCR → 术语发现 → 逐页翻译。
- `src/processing/ocrGrouping.ts`：OCR 行合并为气泡级区域。
- `src/processing/textNormalization.ts`：OCR 重复碎片清理和中文译文重排。
- `src/processing/languageContext.ts`：源语言识别、日语 OCR 字符修复和候选语言可信度。
- `src/processing/jobQueue.ts`：作品级翻译任务互斥和跨作品顺序队列。
- `src/processing/ProcessingContext.tsx`：把管线接入 React 全局状态。
- `src/platform/localOcr.ts`：调用原生 OCR/视觉插件。
- `src/platform/visualContext.ts`：把图像标签和脸部结果转换成翻译提示。
- `src/platform/glossary.ts`：术语发现、筛选、合并和响应解析。
- `src/platform/translation.ts`：分块翻译、JSON 解析、失败重试和 Prompt 构造。
- `src/platform/comicBrowser.ts`：网页浏览器插件桥接。
- `src/platform/secureStorage.ts`：API 密钥安全存储桥接。

### 本地数据

- `src/domain/types.ts`：全部领域类型和 API 数据结构。
- `src/data/database.ts`：Dexie 表结构、默认 API 设置。
- `src/data/repository.ts`：工作、页面、术语、记忆和视觉上下文的持久化 API。
- `src/data/browserSettings.ts`：最后访问网址持久化。

### Android 原生

- `android/app/src/main/java/com/manyitai/mobile/MainActivity.java`：注册原生插件。
- `android/app/src/main/java/com/manyitai/mobile/LocalOcrPlugin.java`：
  - ML Kit 日文 OCR。
  - ML Kit Image Labeling。
  - ML Kit Face Detection。
- `android/app/src/main/java/com/manyitai/mobile/BubbleDetector.java`：
  - BubblePop FP16 ONNX 推理。
  - 气泡概率/置信度解码和连通域 bbox。
- `android/app/src/main/java/com/manyitai/mobile/ComicBrowserPlugin.java`：
  - 启动浏览器 Activity。
  - 使用 WebView Cookie 和 Referer 下载图片。
- `android/app/src/main/java/com/manyitai/mobile/ComicBrowserActivity.java`：
  - 桌面 UA WebView。
  - Cookie/DOM Storage 持久化。
  - Pixiv 数据接口扫描和其他网站滚动扫描。
- `android/app/src/main/java/com/manyitai/mobile/SecureStoragePlugin.java`：
  - Android Keystore AES-GCM 加密。

### 构建和验证

- `scripts/build-android-debug.ps1`：前端构建、Capacitor 同步、Gradle APK、签名校验。
- `scripts/start-android-emulator.ps1`：启动 AVD、配置代理、安装 APK、启动应用。
- `scripts/cdp-eval.mjs`：开发期通过 Chrome DevTools Protocol 检查 WebView。
- `tests/`：13 个 Vitest 测试文件。
- `docs/TEST_REPORT.md`：历史测试记录，不包含最新术语和视觉能力。

## 5. 路由与页面职责

| 路由 | 页面 | 职责 |
|---|---|---|
| `/import` | ImportPage | 导入图片、相机、最近书架 |
| `/browser` | BrowserPage | 内置浏览器扫描、候选预览、批量导入 |
| `/library` | LibraryPage | 作品与页面管理、术语表入口、待处理页 |
| `/short` | ShortLibraryPage | 短篇批次书架、本地/网页导入和页面快速删除 |
| `/reader/:pageId` | ReaderPage | 阅读原文或译文、前后翻页 |
| `/editor/:pageId` | EditorPage | OCR、翻译、文字属性、蒙版和自动保存 |
| `/glossary/:workId` | GlossaryPage | 作品级术语表编辑和自动发现 |
| `/settings` | SettingsPage | API 配置、安全密钥和连接测试 |

主页面为 `/import`、`/library`、`/settings`，显示底部导航；其余页面使用顶部返回导航。

## 6. 核心领域模型

### `MangaWork`

一部作品/一组漫画页的根对象。

```ts
{
  id: string
  title: string
  kind?: 'work' | 'short'
  sourceTags?: string[]
  glossary?: GlossaryEntry[]
  translationMemory?: TranslationMemory
  workProfile?: WorkProfile
  createdAt: string
  updatedAt: string
}
```

`kind` 对旧数据缺省为 `work`；`short` 表示该作品位于独立短篇书架。普通作品卡片默认以首三页层叠显示，点击后才展开完整页面。

### `MangaPage`

```ts
{
  id: string
  workId: string
  title: string
  position: number
  image: Blob
  width: number
  height: number
  status: 'PENDING' | 'RUNNING' | 'FAILED' | 'COMPLETED'
  regions: MangaRegion[]
  visualContext?: PageVisualContext
  error?: string | null
  sourceUrl?: string
  createdAt: string
  updatedAt: string
}
```

### `MangaRegion`

归一化坐标的文字区域。`x/y/width/height` 均为页面比例，范围通常为 0～1。

```ts
{
  id: string
  sourceText: string
  translatedText: string
  x: number
  y: number
  width: number
  height: number
  orientation: 'horizontal' | 'vertical'
  fontSize: number
  lineHeight: number
  fontScale: number
  align: 'left' | 'center' | 'right'
  color: string
  backgroundColor: string
  rotation: number
  isLocked: boolean
  needsReview?: boolean
  reviewReason?: string
}
```

`needsReview` 用于标记“气泡检测成功，但本地 OCR 无法得到可靠文本”的区域；阅读页显示“待补译”，编辑页可人工补字。

### `GlossaryEntry`

作品级固定译名。

```ts
{
  id: string
  source: string
  target: string
  aliases: string[]
  category: 'character' | 'place' | 'organization' | 'term'
  gender?: 'male' | 'female' | 'unknown'
  note: string
  locked: boolean
}
```

### `TranslationMemory`

```ts
{
  chapterSummary: string
  recentSegments: Array<{ sourceText: string; translatedText: string }>
  updatedAt: string
}
```

当前实际流程只自动维护最近 12 段译文。`chapterSummary` 字段已预留，但目前没有自动摘要器或 UI 编辑器。

### `WorkProfile`

```ts
{
  genres: string[]
  setting: string
  tone: string
  characterRelationships: string[]
  similarWorks: Array<{
    title: string
    reason: string
    confidence: number
  }>
  updatedAt: string
}
```

只有相似作品置信度不低于 `0.82` 时，翻译请求才允许采用该作品已经确立的中文专名；低置信结果仅作为题材和语气参考。

### `PageVisualContext`

```ts
{
  labels: Array<{ text: string; confidence: number }>
  faces: Array<{
    x: number
    y: number
    width: number
    height: number
    smilingProbability?: number
    leftEyeOpenProbability?: number
    rightEyeOpenProbability?: number
  }>
  sceneHints: string[]
  vocabularyHints: string[]
  analyzedAt: string
}
```

## 7. 持久化结构

Dexie 数据库名：`manyitai-mobile`

```text
works: id, updatedAt
pages: id, workId, position, updatedAt
settings: key
```

存储规则：

- 漫画图片以 `Blob` 直接存入 `pages.image`。
- API 设置存入 `settings.apiSettings`。
- Android 上的 API 密钥不存 IndexedDB，存 Android Keystore 加密值。
- 术语表存入所属 `MangaWork.glossary`。
- 最近译文记忆存入所属 `MangaWork.translationMemory`。
- 页面视觉语境存入 `MangaPage.visualContext`。
- 删除作品时，事务内同时删除其所有页面。
- 书架使用 Dexie `liveQuery` 实时更新。

## 8. 导入流程

### 本地文件/相册

1. `ImportPage` 接受 JPG、PNG、WebP。
2. 可选相机拍照。
3. `importFiles()` 创建 `MangaWork`。
4. 每张文件读取宽高并创建独立 `MangaPage`。
5. 页面按选择顺序编号 `position=1..N`。
6. 导入后立即 `void startWork(work.id)` 异步启动整章管线。
7. UI 进入第一页编辑器。

### 网页导入

1. `BrowserPage` 保存最后输入的网址。
2. `ComicBrowser.open()` 打开 `ComicBrowserActivity`。
3. 用户登录并在站内打开漫画主体。
4. 用户点击“扫描并返回”。
5. 扫描结果返回 React 页面，默认全选。
6. 候选图片并发加载预览。
7. 用户可取消选择不需要的推荐图或广告图。
8. 导入时每张候选图单独创建一页，并保留 `sourceUrl`。
9. 从短篇书架进入 `/browser?mode=short` 时，当前选择会作为同一个 `kind='short'` 作品导入。

### 短篇导入

1. 书架标题右侧的“短篇”入口进入独立短篇书架。
2. 同一批图片创建一个 `kind='short'` 的作品，所有页面归入该作品。
3. 同一批次共用一次 Pixiv 标签参考、一份术语表和一组跨页翻译上下文。
4. 普通书架不显示短篇作品。
5. 短篇作品内始终平铺展示所有页面，不折叠为层叠封面。
6. 每个短篇页面右上角提供快速删除；删除后剩余页面按原顺序重新编号。

## 9. 网页扫描实现

### Pixiv

- 识别 `/artworks/<id>`。
- 请求 `/ajax/illust/<id>/pages?lang=zh`。
- 按接口页序生成完整候选。
- 过滤宽或高小于 320 的图片。

### 其他网站

- 临时把页面滚动到不同位置，使懒加载图片出现。
- 每步等待约 180ms。
- 收集已加载且宽高至少 320、长宽比至少 1.18 的图片。
- 按页面纵向位置排序并去重。
- 最多少次滚动步数上限为 120。

### 登录与图片下载

- `CookieManager` 接受第三方 Cookie，页面完成后 `flush()`。
- WebView 配置 DOM Storage。
- 浏览器使用桌面 Chrome UA。
- `ComicBrowserPlugin.fetchImage()` 带 Cookie 下载图片。
- `pximg.net` 自动加入 Pixiv Referer。
- 其他网站使用当前页面 URL 作为 Referer。
- 单图最大 25MB。
- 不绕过验证码、会员权限或网站禁止 WebView 的限制。

## 10. 本地 OCR 与视觉识别

原生插件名为 `LocalOcr`，实际包含 OCR 和视觉语境。

### `analyze`

一次调用同时返回：

- 日文 OCR 行区域。
- 图像场景标签。
- 脸部检测结果。

### `analyzeVisual`

只运行图像标签与脸部检测，供已有页面在翻译前补齐视觉语境。

### OCR 实现

- 使用 `JapaneseTextRecognizerOptions`。
- 低分辨率页在 WebView Canvas 中先放大 2 倍。
- 低分辨率页额外生成 4 个相互重叠的高分辨率局部扫描区域。
- 局部 OCR 结果映射回原图坐标后，与整页结果按位置和文字相似度去重。
- 遍历 `TextBlock → TextLine`。
- 返回逐行 bbox 和 `blockId`。
- 根据 `height > width * 1.35` 推断竖排。

### 气泡检测与补识别

1. `BubbleDetector` 将页面灰度化并等比缩放到 `768×1024`，使用固定均值和标准差归一化。
2. 模型输入为 FP16 `1×1024×768×1`，输出通道 0 为气泡概率、通道 2 为置信度。
3. 概率经过 sigmoid、阈值和连通域分析后转换为页面归一化 bbox。
4. 对文字覆盖不足的气泡执行原图裁剪、自适应二值化和反向旋转 OCR。
5. 气泡内 OCR 结果按气泡实例合并成一个翻译区域。
6. 仍未获得文字的气泡会保留为 `needsReview` 待补译框。

### 源语言语境

- 根据假名、汉字和拉丁字符比例识别 `japanese`、`chinese`、`latin`、`mixed` 或 `unknown`。
- 日语页面会清除假名边界处误识别出的孤立拉丁字符，但保留 `1on1` 等合法混合写法。
- OCR 候选选择加入日语词形可信度，优先选择完整假名读数而不是形近拉丁字符读数。
- 翻译和术语发现请求同时包含 `sourceLanguage`；日语语境下禁止输出没有原文依据的英文插入。

### 本地视觉实现

- Image Labeler 置信度阈值约 0.45。
- 最多保留 12 个场景标签。
- Face Detector 使用 FAST、无 landmark、无 contour、分类模式。
- 最小人脸尺寸比例 0.05。
- 只返回归一化坐标和表情概率。

### 视觉提示转换

`visualContext.ts` 将标签映射为：

- 办公室/职场。
- 室内对话。
- 学校/教室。
- 餐饮/会面。
- 室外。
- 私密/休息。
- 黑白漫画/插画。

同时产生词汇参考，例如“使用自然职场表达”“注意多人同框时的代词指向”。

## 11. OCR 行合并为气泡区域

ML Kit 通常把竖排日语拆成多列/多行。`groupOcrRegions()` 使用并查集合并相近区域。

合并因素：

- 相同方向。
- 相同 ML Kit `blockId` 时提高距离容差。
- 竖排：水平间距、垂直重叠、错列间距和联合宽度。
- 横排：垂直间距、水平重叠和联合高度。

合并结果：

- 一个气泡只产生一个 `MangaRegion`。
- 源文本按阅读顺序保留换行。
- bbox 使用所有行的联合外框。
- 一个气泡只做一次翻译和一次蒙版。

## 12. 自动处理管线

入口：`ProcessingProvider.startWork(workId)`。

### 阶段 A：识别所有页面

按页顺序：

1. 页面状态设为 `RUNNING`。
2. 调本地 `analyzeImage()`。
3. OCR 行合并为气泡区域。
4. 区域先保存为 `PENDING`。
5. 保存页面视觉语境。

### 阶段 B：全章术语发现

如果配置了 API 密钥：

1. 汇总所有页面去重后的 OCR 文本。
2. 按最多约 7000 字符分块。
3. 调纯文本模型提取人名、地名、组织和术语。
4. 同时输出现代/幻想等题材、场景、语气、人物关系和高置信 ACG 参考作品。
5. 已有术语优先，不被自动结果覆盖。
6. 自动发现的新术语以 `locked=false` 保存。

### 阶段 C：逐页翻译

1. 从作品加载术语表和最近译文。
2. 每页调用 `translateRegions()`。
3. 传入当前页视觉语境。
4. 每个成功页保存为 `COMPLETED`。
5. 把该页译文追加到作品 `recentSegments`，最多保留 12 段。
6. 下一页继续复用同一术语表、作品语境和滚动上下文。

### 任务互斥

- 同一 `workId` 同时最多存在一个识别/翻译任务。
- 重复启动同一作品会返回“已有翻译任务正在运行”。
- 不同作品的任务进入顺序队列，避免共享进度状态互相覆盖。
- 编辑器单页翻译和术语表保存同样经过任务锁。

### 无 API 密钥

- OCR 仍完成。
- 页面保持 `PENDING`。
- 文本显示“待翻译”。
- 后续可在设置密钥后从书架重新处理。

## 13. 翻译请求实现

### 目标接口

```text
<baseUrl 去掉末尾斜杠>/chat/completions
```

请求头：

```text
Content-Type: application/json
Authorization: Bearer <Android Keystore 中的密钥>
```

### 基本参数

- `temperature: 0`
- `response_format: { type: "json_object" }`
- DeepSeek 域名自动附加 `thinking: { type: "disabled" }`
- 模型来自设置页。

### 输出格式

```json
{
  "translations": [
    { "id": "原区域 id", "text": "目标语言译文" }
  ]
}
```

### 上下文内容

请求可包含：

- `targetLanguage`
- `instructions`
- `glossary`
- `chapterSummary`
- `recentTranslations`
- `visualContext`
- `previousContext`
- `segments`

### 术语筛选

- 发送当前页真正匹配的术语。
- 锁定人物即使未在当前页匹配也可作为人物参考发送。
- 默认最多 40 条，控制 Token。

### 术语同步

- 保存术语表时比较修改前的旧译名。
- 若同一原词的固定译名发生变化，会扫描该作品所有页面。
- 只有原词/别名命中，或旧译名存在于旧译文时，才替换旧译名。
- 同步只修改 `translatedText`，不会重新执行 OCR。
- 返回受影响页面数和文字区域数。

### 分块和输出预算

- 每批最多 12 个区域。
- 每批估算最多约 1400 字符。
- 多区域请求 `max_tokens` 为 360～1200。
- 单区域请求为 1200～4096。
- `finish_reason=length/max_tokens` 会二分批处理或拆分单区域。
- 模型漏掉 id 时最多重试两次。

## 14. 术语表功能

入口：书架作品卡片中的“术语表”。

支持：

- 手动添加。
- 日文原词、固定译名。
- 人物、地点、组织、专有名词分类。
- 性别/称谓元数据。
- OCR 变体别名。
- 身份关系备注。
- 锁定/解锁。
- 自动分析本章术语。
- 保存到作品。
- 修改已有译名时自动同步全作品旧译文。
- 展示题材、场景、语气、人物关系和高置信相似作品。

一致性规则：

- 同一作品共用一个术语表。
- 锁定译名在新翻译请求中优先。
- 合并自动术语时，已有同原词条目不会被覆盖。

## 15. 页面渲染与排版

`MobilePageStage` 是阅读器和编辑器共用的页面渲染器。

渲染层级：

1. 原图。
2. 所有背景蒙版。
3. 所有译文。
4. 选中编辑区域。

### 蒙版

- 基于合并后的区域计算。
- 最小每侧约页面宽度 1.1%。
- 最大约 2.0%。
- 使用圆角蒙版覆盖原文。
- 注意：当前蒙版仍是圆角矩形/椭圆近似，不是 BubblePop 实例 mask。

### 动态字号

- 按区域宽高、文本长度、方向和行高计算。
- 浏览器使用离屏 DOM 文本按实际字体整形结果测量行宽，避免 Canvas 字体回退误判。
- 使用二分搜索寻找能容纳文字的最大字号。
- 字号最终转换为页面容器相对单位 `cqw`。
- 阅读页和编辑页共用同一算法。

### 文本规范化和换行

- OCR 合并结果会清理扫描前缀和相邻重复读数。
- 中文分行在重排时不插入额外空格。
- 渲染使用预先计算好的最终换行，`white-space: pre` 禁止 WebView 二次换行。
- 页面关闭移动端自动字号扩张，避免计算字号与实际字号不一致。
- 单字、短碎片只有在空间高度重叠或邻近时才归并，防止跨气泡误合并。

### 文字方向

- 横排：按宽度自动折行。
- 竖排：按高度分列，`writing-mode: vertical-rl`。
- 内容区使用 `overflow: visible`，避免旧版椭圆裁切。

## 16. 阅读器和编辑器

### 阅读器

- 原文/译文切换。
- 上一页/下一页。
- 无译文时显示“待翻译”提示。
- 跳转当前页编辑器。

### 编辑器

支持：

- 本地识别。
- 添加手动文字框。
- 翻译本页。
- 编辑原文。
- 编辑译文。
- 字号倍率 50%～150%。
- 横排/竖排。
- 旋转 -45°～45°。
- 文字颜色。
- 蒙版颜色。
- 删除文字框。
- 修改后约 450ms 自动保存。
- 单页翻译前若没有视觉语境，会本地补跑视觉分析。

## 17. API 设置与安全

设置页字段：

- API base URL。
- 模型名称。
- 目标语言。
- API 密钥。
- 翻译要求。
- API 连接测试。

安全规则：

- Manifest 禁用备份。
- 默认禁止明文 HTTP，仅允许 `localhost` 和 `10.0.2.2`。
- API 密钥使用 Android Keystore AES-GCM 加密。
- 密钥不写普通 IndexedDB。
- 不自动绕过网站安全验证。

## 18. 构建、运行和测试

项目脚本：

```powershell
pnpm dev
pnpm lint
pnpm test
pnpm build
pnpm android:sync
pnpm android:debug
pnpm android:release
pnpm android:emulator
```

当前调试输出：

```text
dist-apk\manyitai-1.4.3-debug.apk
```

公开发布输出（需要本机 `android/keystore.properties` 与发布证书，二者不得提交）：

```text
dist-apk\manyitai-1.4.3.apk
dist-apk\manyitai-1.4.3.apk.sha256
```

发布证书为独立 `CN=Manyitai` 证书，不是 Android Debug 证书。`android/keystore.properties`、`android/keystore/`、`*.jks` 和 `*.keystore` 已加入 `.gitignore`。没有发布密钥的贡献者应使用调试包或 Android Studio 构建，不要把任何签名材料提交到仓库。

Android 工具：

```text
JDK: C:\Users\sssfffrrr\AndroidTools\jdk-21
SDK: C:\Users\sssfffrrr\AndroidTools\AndroidSdk
Gradle: C:\Users\sssfffrrr\AndroidTools\gradle-full\gradle-8.14.3
AVD: Manyitai_API36
```

模拟器脚本会：

1. 启动 `Manyitai_API36`。
2. 等待 `sys.boot_completed=1`。
3. 根据宿主机代理设置配置模拟器代理。
4. 安装当前 1.4.3 APK。
5. 启动 `com.manyitai.mobile/.MainActivity`。

当前自动化测试基线：

- 13 个测试文件。
- 67 项测试。
- 覆盖页面、存储、术语、视觉提示、OCR 合并、翻译请求和自动管线。

## 19. AI Agent 修改规则

修改前必须遵守：

1. 不要删除用户本地数据或修改数据库主键。
2. 新增 `MangaWork` / `MangaPage` 字段时保持旧数据可选和向后兼容。
3. 不得把 API 密钥写入代码、日志或普通 IndexedDB。
4. 当前模式不得把整页漫画图片发送到远程翻译 API。
5. 修改翻译请求时必须保留区域 `id` 映射。
6. 修改 OCR 合并逻辑后必须测试竖排、横排、相邻气泡和页面边界。
7. 修改渲染时必须同时检查阅读器和编辑器。
8. 修改版本号时同步更新：
   - `package.json`
   - `android/app/build.gradle`
   - `scripts/build-android-debug.ps1`
   - `scripts/start-android-emulator.ps1`
9. APK 构建后必须执行签名验证。
10. 运行测试至少执行：

```powershell
pnpm lint
pnpm test
pnpm build
pnpm android:debug
```

### 常见修改入口

| 目标 | 主要文件 |
|---|---|
| 调整 OCR/视觉模型 | `LocalOcrPlugin.java`, `localOcr.ts`, `visualContext.ts` |
| 调整气泡合并 | `ocrGrouping.ts`, `autoPipeline.ts` |
| 调整翻译 Prompt | `translation.ts` |
| 调整术语逻辑 | `glossary.ts`, `GlossaryPage.tsx` |
| 调整阅读器/编辑器显示 | `MobilePageStage.tsx`, `styles.css` |
| 调整字号/蒙版 | `textLayout.ts`, `maskLayout.ts` |
| 调整网页扫描 | `ComicBrowserActivity.java`, `ComicBrowserPlugin.java` |
| 调整本地数据 | `types.ts`, `database.ts`, `repository.ts` |

## 20. 当前已知限制

1. BubblePop 已用于气泡检测、气泡内补识别和漏识别兜底，但尚未把实例 mask 用于最终蒙版渲染。
2. 若极小竖排文字经过多倍率、旋转和二值化后仍无法识别，会保留“待补译”区域供人工补字。
3. ML Kit 图像标签和脸部检测是通用模型，对漫画人物识别能力有限。
4. 当前不会自动生成章节摘要；`chapterSummary` 只是已预留字段。
5. 术语自动发现会产生候选，仍需用户校对准确性。
6. IndexedDB 存大图可能受浏览器/WebView 配额影响。
7. 任务没有可恢复的持久队列，也没有前台服务，应用被系统杀死后不能自动续跑。
8. 没有双指缩放、拖拽缩放文字框或系统分享导入。
9. 当前没有导出翻译 PNG/PDF/CBZ 的功能。
10. 内置浏览器不能保证兼容所有需要 DRM、WebSocket、专用客户端或反爬机制的网站。

## 21. 项目目录的 Git 说明

`translator app` 已拥有独立 `.git` 仓库。同级 `translator` 是桌面端仓库。移动端修改只能在 `translator app` 内提交。

## 22. 定义“完成”的最低标准

任何功能改动至少应满足：

1. 不破坏已有本地数据读取。
2. 不绕过 Android Keystore 或网站登录权限。
3. OCR、译文和蒙版仍能保持 id 对应。
4. 不把漫画整图发送到远程文本模型。
5. `pnpm lint`、`pnpm test`、`pnpm build` 全部通过。
6. 涉及原生插件时 `pnpm android:debug` 通过。
7. 涉及界面时在模拟器实际打开目标页面验证。
8. 涉及翻译时标注使用的测试页面、术语和结果。
