# Android 初版阶段测试报告

测试日期：2026-11-20

## 环境

- Windows 10.0.26200
- Microsoft OpenJDK 21.0.13.1
- Android SDK Platform 36
- Android Build Tools 36.0.0
- Android Platform Tools 37.0.3
- Gradle 8.14.3
- Capacitor 8.6.2
- Node.js 24.22.1
- pnpm 11.25.0

## 阶段 1：前端静态检查

- `pnpm lint`：通过，无警告。
- TypeScript 编译：通过。
- Vite 生产构建：通过。

## 阶段 2：前端单元测试

- 测试文件：2。
- 测试用例：4。
- 结果：全部通过。
- 覆盖：首页渲染、三项底部导航、本地作品和页面持久化、页面级联删除、手动文字框结构。

## 阶段 3：移动布局检查

- 视口：390 × 844。
- 标题、双列操作卡、导入表单和底部三项导航无横向溢出。
- 安全区与底部导航间距正常。
- 截图：`docs/mobile-home.png`。

## 阶段 4：Capacitor 同步

- Web 资源成功复制到 Android assets。
- Capacitor 配置成功生成。
- Camera、Filesystem、Preferences、Share、StatusBar 插件成功注册。

## 阶段 5：Android 原生编译

- Gradle `assembleDebug`：通过。
- Java/Kotlin 源码编译：通过。
- Android Manifest 合并：通过。
- 原生插件编译：通过。
- APK 打包：通过。

## 阶段 6：APK 核验

- 包名：`com.manyitai.mobile`
- 版本：`0.1.0`
- minSdk：24
- targetSdk：36
- APK 大小：54,805,829 字节。
- 签名：APK Signature Scheme v2 验证通过。
- 已确认包含：
  - `assets/public/index.html`
  - 前端 JS 与 CSS
  - `assets/models/bubble-pop-fp16.onnx`
  - ML Kit Google OCR Pipeline 原生库

## 阶段 7：Android 模拟器运行

- 已安装 Android Emulator 37.3.10。
- 已安装 API 36 Google APIs x86_64 系统镜像。
- 已创建 AVD：`Manyitai_API36`。
- WHPX 硬件加速：可用。
- APK 安装成功。
- `MainActivity` 成功启动并处于前台。
- 首页、书架、设置页面均可正常切换。
- Android Keystore 设置保存成功，未出现 Java/Security 异常。
- 内置 `ComicBrowserActivity` 成功打开。
- 宿主机代理映射到模拟器 `10.0.2.2` 后，Pixiv 网络页面成功加载。
- Pixiv 当前停在 Cloudflare 人机验证页，需要测试人员手动完成。

运行截图：

- `docs/android-emulator-home.png`
- `docs/android-emulator-library.png`
- `docs/android-emulator-settings-saved.png`
- `docs/android-emulator-webbrowser-proxy.png`

## 仍未完成的交互项

- Pixiv 登录后的实际漫画扫描需要在 Cloudflare 验证后手动测试。
- 相机拍照和相册选择需要手动授予权限并选择样本。
- ML Kit OCR 插件已编译进入 APK，仍需用实际漫画页核对日文识别结果。
- BubblePop ONNX 已打入 APK，但 Android 推理接入仍属于下一阶段。

## 阶段 8：原生 WebView 异步扫描修复

问题：

- `WebView.evaluateJavascript` 不会等待异步 IIFE 返回的 Promise。
- 旧实现直接解析该 Promise，得到空值并显示“扫描结果为空”。

修复：

- 扫描脚本将运行状态写入 `window.__manyitaiScanState`。
- Android 原生层每 200ms 轮询状态，最多等待 45 秒。
- 区分 `running`、`done`、`error` 三种状态。
- 扫描脚本异常会回传真实错误信息。
- 增加原生日志、超时恢复和按钮状态恢复。

端到端验证：

- 使用本机 HTTP 测试页，页面包含两张 1080 × 2400 图片。
- 扫描日志：`Scan starter returned: {}`。
- 完成日志：`Page scan completed with 2 candidates`。
- Browser Activity 正常关闭并返回 React 页面。
- 右侧生成两张候选图预览。
- 默认全选状态为 `2/2`。

验证截图：`docs/android-emulator-scan-result-2.png`。

## 阶段 9：网址、自动管线与 DeepSeek 参数

网址栏：

- 使用 Capacitor Preferences 保存最后输入的网址。
- 输入框失焦、打开内置浏览器、扫描结束后都会保存。
- 返回其他页面以及强制重启应用后，网址仍能正确恢复。
- 验证截图：`docs/android-emulator-url-after-restart.png`。

自动处理管线：

- 图片导入成功后自动启动作品处理任务。
- 全局进度条显示当前页、总数、本地识别或文本翻译阶段。
- 书架通过 Dexie liveQuery 实时刷新页面状态。
- 模拟器实测两张图片自动完成 OCR 和当前配置模型翻译。
- 两页分别识别出 27 个文字框，书架显示“已翻译”。
- 验证截图：`docs/android-emulator-pipeline-running.png`、
  `docs/android-emulator-pipeline-finished.png`。

DeepSeek 请求：

- DeepSeek 地址会显式发送 `thinking: { type: "disabled" }`。
- 非 DeepSeek 兼容接口不会收到该专用字段。
- 单文字区域输出预算提高到最低 1200、最高 4096 Token。
- 单区域仍因长度截断时，会按换行和日文/中文标点拆分文本、分批翻译并合并。
- 新增 8 个相关测试，当前共 12 个测试全部通过。

## 阶段 10：目标语言与空译文显示

问题定位：

- 数据库中的 `targetLanguage` 已正确保存为“简体中文”。
- 原页面的 7 个文字区域 `translatedText` 全部为空。
- 旧阅读器在译文为空时回退显示 `sourceText`，导致日文原文看起来像错误译文。

修复：

- 目标语言改为固定下拉选项，并保留已有自定义值。
- 保存时目标语言为空会自动回退到“简体中文”。
- System Prompt 和用户请求都使用实际目标语言。
- Prompt 明确要求不得原样返回日文原文。
- 译文为空时显示“本页尚未完成翻译”和“待翻译”，不再显示日文原文。
- 书架为待处理作品增加“翻译待处理页”操作。

模拟器验证：

- 语言下拉正常显示并保存“简体中文”。
- 旧页面翻译前正确显示“待翻译”。
- 点击“翻译待处理页”后，7 个区域完成中文翻译，页面状态变为“已翻译”。
- 阅读器译文页显示中文结果。

验证截图：

- `docs/android-emulator-language-select.png`
- `docs/android-emulator-pending-reader-fix.png`
- `docs/android-emulator-translation-result-language.png`
- `docs/android-emulator-chinese-translation-result.png`

## 阶段 11：移动端文字排布与动态字号

问题原因：

- 所有 OCR 区域都继承 `manualRegion()` 的统一 `fontSize=22`。
- 阅读器直接使用固定 CSS 像素。
- ML Kit 返回的日文文字框通常很窄，统一 22px 中文会横竖溢出。

修复：

- 按桌面端的 `fitText` 思路新增移动端文字拟合算法。
- 根据文字框宽、高、译文长度、横竖方向和行高二分搜索最大字号。
- 字号使用页面宽度的 `cqw` 单位，手机缩放时保持比例。
- 根据 OCR 区域宽高自动判断横排或竖排。
- 编辑器新增字号倍率和排版方向调整。
- 旧数据缺少新字段时会自动回退到安全默认值。

模拟器验证：

- 旧页面的 7 个区域均自动适配。
- 原先溢出气泡的统一大字号消失。
- 窄竖排区域能够按框内空间缩小文字。
- 未发现原生崩溃或渲染异常。

验证截图：`docs/android-emulator-layout-adapted.png`。

## 阶段 12：1.4.3 公开发布验证

测试日期：2026-12-22

环境：

- Windows 11
- Node.js 24.21.0
- pnpm 11.28.5
- Microsoft OpenJDK 21.0.13.1
- Android SDK Platform 36 / Build Tools 36.0.0
- Gradle 8.14.3
- Capacitor 8.6.2

结果：

- `pnpm lint`：通过，0 warning / 0 error。
- `pnpm test`（线程池）：13 个测试文件、67 项测试全部通过。
- `pnpm build`：通过，Vite 生成 Web 生产资源。
- `gradle assembleRelease`：通过。
- 发布签名：APK Signature Scheme v2 校验通过，证书 `CN=Manyitai`。
- APK 版本：`1.4.3`，versionCode `11`，minSdk `24`，targetSdk `36`。
- APK 清单不再包含 `android:debuggable=true`。
- 发布产物：`dist-apk/manyitai-1.4.3.apk`（215,144,651 字节）。
- SHA-256：`6bd9732953c52494d0fc6127f41f2de02de42a0f8eceb80c67aefa08ebcda525`。
- 旧版 `manyitai-1.4.3-debug.apk` 仍保留在本地，未作为公开下载包发布。

发布签名证书 SHA-256：

```text
38D3:FE6A:3D88:351A:A27A:9A16:2513:2E4C:C3AC:179C:E180:811E:B037:5647:18AE:1788
```
