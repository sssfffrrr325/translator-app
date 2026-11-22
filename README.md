# 漫译台 Android 1.4.3

这是漫译台的 Android 独立工程，使用 React + TypeScript + Vite + Capacitor 8。

面向后续 AI Agent 的完整架构、数据契约、处理流程和修改规则见：
[docs/AI_AGENT_PROJECT_GUIDE.md](./docs/AI_AGENT_PROJECT_GUIDE.md)。

## 当前已实现

- Android 移动端三主页面：导入、书架、设置。
- 普通作品书架使用层叠封面，点击后展开完整页面详情。
- 独立短篇书架，按导入批次共用 Pixiv 标签、术语表和跨页上下文。
- 短篇页面保持完整平铺展示，并支持页面边角快速删除。
- OCR 多尺度重复读数会在进入翻译前清理，避免同一台词重复出现。
- 译文使用浏览器实际字体宽度测量，禁止 WebView 二次换行和自动字号扩张。
- 孤立单字 OCR 区域会按空间邻近关系归并，减少单字独立排版。
- 已接入 BubblePop FP16 ONNX 气泡检测，气泡内缺少文本时会继续执行裁剪、二值化和旋转 OCR。
- 检测到气泡但最终仍无文字时，会生成“待补译”区域，避免静默漏掉整个对话框。
- 自动识别日语、中文、拉丁文字和混合源语言；日语漫画中会清除字体误判产生的孤立拉丁字符。
- 翻译和术语请求携带源语言语境，禁止在日语对白中无依据插入英文字母或英文词。
- 系统相册或文件导入，以及相机拍照入口。
- 图片按张保存到手机本地 IndexedDB。
- 作品书架、页面阅读、基础文字框编辑。
- Android Keystore 加密保存 API 密钥。
- OpenAI 兼容文本翻译客户端。
- 设备端 ML Kit 日文 OCR。
- Android 原生 WebView 内置浏览器。
- WebView 持久 Cookie、桌面模式 UA 和图片防盗链处理。
- Pixiv 页面数据接口完整页序扫描。
- 其他网站受控自动滚动扫描、去重和全选。
- 中文移动布局、底部导航、安全区和触摸尺寸适配。
- 最后输入的网页地址会持久保存，切换页面或重启应用后自动恢复。
- 图片导入后自动执行本地 OCR 和文本翻译，并实时更新书架状态。
- DeepSeek 请求显式关闭思考模式，避免推理 Token 占用译文输出空间。
- 单个超长文字区域支持提高输出上限、内部拆分翻译与结果合并。
- 目标语言使用固定下拉选项，System Prompt 与请求参数使用同一目标语言。
- 空译文不再回退显示原文，会明确标记为“待翻译”。
- 书架支持对待处理作品重新执行识别和翻译管线。
- 移动端复用桌面端的文字拟合思路，按文字框尺寸、译文长度和横竖方向自动计算字号。
- 字号使用页面相对单位，旧数据缺少排版字段时也能自动推断。
- 编辑器支持字号倍率和横竖排版微调。
- 作品级术语表、OCR 别名、固定译名和自动术语发现。
- 跨页复用锁定术语与最近已确认译文。
- 本地场景标签、人物脸部提示和常驻视觉语境注入。
- 低分辨率漫画页使用 2 倍整页 OCR 和重叠高分辨率局部 OCR，提回漏识别的小气泡。
- 同一作品通过任务队列互斥，重复点击不会启动第二条翻译任务。
- 修改已有术语译名后，会同步更新全部页面中已翻译的旧术语。
- 术语预分析会识别题材、场景、语气和人物关系，并参考高置信 ACG 作品的既有中文专名。

## 当前仍需继续开发

- 将 BubblePop 输出进一步用于实例蒙版渲染和原文像素修复。
- 移植桌面端的原文清理、气泡内文字遮罩和背景修复。
- 将 IndexedDB 图片存储升级为应用文件目录 + SQLite 元数据。
- 增加可持久恢复的逐页任务队列和 Android 前台服务。
- 增加系统分享导入、长按排序、滑动删除、双指缩放画布和拖拽缩放文字框。
- 增加备份导出、恢复和隐私说明。

## 已安装的编译环境

- Microsoft OpenJDK 21：`C:\Users\sssfffrrr\AndroidTools\jdk-21`
- Android SDK：`C:\Users\sssfffrrr\AndroidTools\AndroidSdk`
- Android SDK Platform 36
- Android Build Tools 36.0.0
- Android Platform Tools 37.0.3
- Gradle 8.14.3：`C:\Users\sssfffrrr\AndroidTools\gradle-full\gradle-8.14.3`
- Node.js 24 / pnpm 11

无需管理员权限，也无需安装完整 Android Studio。

## 安装依赖

在 `translator app` 目录打开 PowerShell：

```powershell
pnpm install
pnpm test
pnpm build
pnpm android:sync
```

## 一键生成 APK

```powershell
pnpm android:debug
```

输出文件：

```text
dist-apk\manyitai-1.4.3-debug.apk
```

该命令会自动执行前端构建、Capacitor 同步、Gradle 编译、APK 复制和签名校验。

## 启动 Android 模拟器

```powershell
pnpm android:emulator
```

该命令会启动 `Manyitai_API36`，等待系统开机，自动映射宿主机代理，安装最新 APK 并打开漫译台。

## 安装到 Android 手机

1. 手机打开“开发者选项”和“USB 调试”。
2. 使用 USB 数据线连接电脑并在手机上确认调试授权。
3. 执行：

```powershell
$env:ANDROID_HOME = "C:\Users\sssfffrrr\AndroidTools\AndroidSdk"
& "$env:ANDROID_HOME\platform-tools\adb.exe" devices -l
& "$env:ANDROID_HOME\platform-tools\adb.exe" install -r ".\dist-apk\manyitai-1.4.3-debug.apk"
```

也可以把 APK 直接发送到手机，允许“安装未知来源应用”后点击安装。

## 使用 Android Studio（可选）

1. 安装并启动最新版 Android Studio。
2. 用 Android Studio 打开：

```text
C:\Users\sssfffrrr\Desktop\临时文件\translator app\android
```

3. 在 `Settings > Build, Execution, Deployment > Build Tools > Gradle`
   中选择 Android Studio 的 Embedded JDK 21。
4. 等待 Gradle Sync 完成。
5. 选择手机，点击 Run。

也可以先启动模拟器或连接手机，再执行：

```powershell
pnpm android:run
```

Windows PowerShell 5.1 用户可直接执行 ASCII 启动脚本，避免旧版
PowerShell 对无 BOM UTF-8 中文提示的解析问题：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-android-emulator.ps1
```

如果以后手工在终端运行 Android 工具，可设置：

```powershell
$env:JAVA_HOME = "C:\Users\sssfffrrr\AndroidTools\jdk-21"
$env:ANDROID_HOME = "C:\Users\sssfffrrr\AndroidTools\AndroidSdk"
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
```

## 应用信息

```text
应用名称：漫译台
Application ID：com.manyitai.mobile
Web 资源目录：dist
Android 工程：android/
```

## 数据说明

- 书架、页面和 API 设置保存在应用私有 IndexedDB。
- API 密钥由 Android Keystore 加密后保存在应用私有 SharedPreferences。
- 漫画图片不会发送到文本模型。
- 内置浏览器 Cookie 由 Android WebView 持久保存。
- 不保证绕过验证码、会员权限或网站禁止 WebView 的限制。
- Pixiv 在模拟器中可能要求手动完成 Cloudflare 人机验证。
