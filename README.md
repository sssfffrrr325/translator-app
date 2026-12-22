<div align="center">

# 漫译台 · Manyitai

**面向 pixiv 的本地优先 Android 漫画翻译工作台**

[![Latest release](https://img.shields.io/github/v/release/sssfffrrr325/translator-app?color=6f42c1&label=Release)](https://github.com/sssfffrrr325/translator-app/releases/latest)
[![MIT License](https://img.shields.io/badge/License-MIT-22c55e)](LICENSE)
[![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3ddc84)](https://developer.android.com/about/versions/nougat)
[![Tests](https://img.shields.io/badge/tests-67%20passing-6f42c1)](https://github.com/sssfffrrr325/translator-app/actions/workflows/ci.yml)

[下载 Android 版](https://github.com/sssfffrrr325/translator-app/releases/latest) ·
[问题反馈](https://github.com/sssfffrrr325/translator-app/issues/new/choose) ·
[隐私说明](PRIVACY.md)

</div>

---

漫译台把「在手机上进网页找漫画 → 日文 OCR → 气泡与语境分析 → 术语统一 → 翻译 → 排版阅读」整合进一个 Android 应用。它使用设备端 OCR、气泡检测和视觉分析，只把你配置的文本模型接口用于纯文本翻译；漫画图片由应用保存在本机，当前模式不会把整页图片发给远程翻译 API。

> 这是一个可自行部署接口的客户端：**不内置 API 密钥，也不附带翻译额度**。你需要准备一个兼容 OpenAI Chat Completions 的文本模型接口。

## 界面预览

<p align="center">
  <img src="docs/android-pixiv-tags-v1.4.0.png" width="250" alt="内置浏览器扫描 pixiv 作品并读取标签">
  <img src="docs/android-local-visual-context-v1.2.0-final.png" width="250" alt="阅读器中显示译文、本地视觉语境和动态排版">
  <img src="docs/android-glossary-v1.1.0-final.png" width="250" alt="作品级术语表编辑界面">
</p>
<p align="center">
  <sub>从左到右：内置浏览器扫描与标签读取、译文与本地视觉语境、作品级术语表。</sub>
</p>

## 核心功能

### 1. 网页采集与内置浏览器

- Android 原生 WebView 浏览器，支持桌面模式 UA、持久 Cookie 和登录态。
- 针对 pixiv 作品页通过页面数据接口读取完整页序与作品标签，而不是只抓取当前屏幕中可见的图片。
- 普通网页支持受控自动滚动扫描、去重、候选预览和全选导入。
- 自动保存最后访问的网址；支持将网页内容作为「普通作品」或「短篇批次」导入。
- 扫描结果会继续走导入、OCR 和翻译管线，标签会作为作品语境参与术语分析与翻译提示。

### 2. 设备端 OCR 与气泡检测

- ML Kit 日文 OCR、本地图像标签和脸部检测。
- BubblePop FP16 ONNX 气泡检测；气泡内无文字时继续执行裁剪、二值化和旋转 OCR。
- 多尺度整页 OCR 与重叠局部 OCR，用于找回低分辨率页面中的小气泡。
- 清理多尺度 OCR 的重复读数，并归并空间上邻近的孤立单字。
- 自动判断日语、中文、拉丁文字和混合语言，减少 OCR 误判造成的语境污染。

### 3. 语境增强与术语一致性

- 作品级术语表：原词、固定译名、别名、类别、性别/称谓和人物关系。
- 支持锁定译名、自动发现术语、人工校对，以及修改译名后同步更新全作品旧译文。
- 翻译请求可携带源语言、Pixiv 标签、作品题材与场景画像、人物关系、相关术语、最近已确认译文和跨页上下文。
- 普通作品和独立短篇批次各自维护书架与术语上下文；短篇批次还会按导入批次共享语境。

### 4. 文本翻译管线

- 任意 OpenAI Chat Completions 兼容接口；API 地址、模型、目标语言、密钥和翻译要求均可在设置中配置。
- 目标语言内置简体中文、繁體中文、English、日本語和 한국어。
- 按区域分块翻译，限制每批文本量；超长区域自动拆分、重试并合并，降低截断导致的漏译。
- DeepSeek 接口会自动附加 `thinking: { type: "disabled" }`，避免推理内容占用译文输出预算。
- 单作品任务互斥，重复点击不会启动第二条翻译任务；失败或空译文会标记为待处理，而不是伪装成原文。

### 5. 阅读、编辑与排版

- 原文/译文切换阅读，页面级上一页/下一页导航。
- 在原漫画区域内覆盖原文并以动态字号展示译文；字号由区域尺寸、文本长度、方向和行高共同计算。
- 使用浏览器实际字体测量进行折行，支持横排与竖排，避免 WebView 二次换行和字号膨胀。
- 编辑器支持手动添加/删除文字框、修改原文和译文、字号倍率、横竖排版、旋转、文字颜色和蒙版颜色，并自动保存。
- 普通作品使用层叠封面书架，短篇使用独立平铺书架和页面级删除。
- 本地识别与翻译状态实时反馈，便于检查待处理页面并重新执行管线。

### 6. 本地数据与安全

- 作品、页面、图片、术语和翻译记忆保存在应用私有 IndexedDB。
- API 密钥通过 Android Keystore AES-GCM 加密保存，不进入普通数据库。
- `allowBackup=false`，并默认限制明文 HTTP（仅允许本机调试地址）。
- 当前版本**没有内置分析、广告或崩溃上报 SDK**。使用情况仅通过 GitHub Release 下载统计和公开 Issues 获取，详见 [PRIVACY.md](PRIVACY.md)。

## 快速开始

1. 前往 [Releases](https://github.com/sssfffrrr325/translator-app/releases/latest) 下载 `manyitai-1.4.3.apk`。
2. 在 Android 7.0 及以上设备上允许「安装未知来源应用」，然后安装。
3. 打开应用 → **设置**，填写：
   - API 地址，例如 DeepSeek 的 `https://api.deepseek.com`，或其他兼容 `chat/completions` 的服务；
   - 模型名称；
   - API 密钥；
   - 目标语言和翻译要求。
4. 点击「测试连接」，成功后再导入图片或使用内置浏览器扫描网页。
5. 导入完成后应用会自动开始 OCR 和翻译；进入阅读器查看结果，必要时在编辑器中修正文字框或到术语表锁定译名。

推荐先导入 1–2 页，确认所选模型支持 JSON Object 输出和当前接口格式，再批量处理整话。

### 内置浏览器提示

- pixiv 可能在 WebView 中要求完成 Cloudflare 人机验证或重新登录，请按网站提示手动完成。
- 应用不会绕过验证码、会员权限、地区限制或网站的访问规则。
- 浏览器把登录 Cookie 保存在应用私有目录；使用公共设备后建议清除应用数据。
- 请只处理你有权访问和翻译的内容，并遵守 pixiv 的服务条款、著作权要求及所在地区法律。

## 数据、隐私与卸载

- 漫画图片、书架、译文和术语：保存在设备本地；卸载应用会删除。
- API 密钥：使用 Android Keystore 加密后保存在应用私有存储。
- 网络请求：内置浏览器会访问网页；翻译只向你在设置中填写的接口发送文本和语境提示。
- 本版本不提供云同步、导出备份或跨设备恢复；换机前请自行保留原始图片。
- 更多细节见 [隐私说明](PRIVACY.md)。

## 当前限制与路线图

1.4.3 是一个可持续迭代的公开预览版本，以下能力尚未完成：

- [ ] 将 BubblePop 输出进一步用于实例蒙版渲染和原文像素修复。
- [ ] 将 IndexedDB 图片存储升级为应用文件目录 + SQLite 元数据。
- [ ] 增加可持久恢复的逐页任务队列和 Android 前台服务。
- [ ] 增加系统分享导入、长按排序、滑动删除、双指缩放画布和拖拽缩放文字框。
- [ ] 增加翻译结果导出（PNG/PDF/CBZ）和备份恢复。
- [ ] 改进极小竖排文字、复杂跨页气泡和低清扫描的识别表现。

术语自动发现、场景标签和脸部检测仍可能出错，结果需要人工校对。内置浏览器无法保证兼容所有需要专用客户端、DRM、WebSocket 或复杂反爬机制的网站。

## 开发

技术栈：React 19、TypeScript、Vite 8、Capacitor 8、Android Java、ML Kit、ONNX Runtime、Dexie/IndexedDB、Vitest 5。

需要 Node.js 24、pnpm 11、JDK 21、Android SDK Platform 36、Android Build Tools 36 和 Gradle 8.14.3。

```powershell
pnpm install
pnpm lint
pnpm test
pnpm build
pnpm android:sync
```

常用构建入口：

```powershell
# Windows 一键构建调试包（会调用本机 Android 工具链）
pnpm android:debug

# Windows 一键构建签名的发布包；需要先准备 android/keystore.properties
pnpm android:release
```

`pnpm android:release` 会把签名后的 APK 输出到 `dist-apk/manyitai-1.4.3.apk`，同时生成同名 `.sha256` 文件并校验 APK 签名。Windows 一键脚本默认使用维护者本机的 Android 工具链路径，不同环境请调整脚本或直接使用 Android Studio / `android/gradlew`。没有配置发布签名时，请使用调试构建；不要把密钥文件、`android/keystore.properties` 或 `.jks/.p12` 证书提交到仓库。

### 发布签名

公开 APK 使用独立发布证书签名，证书 SHA-256 指纹：

```text
38D3:FE6A:3D88:351A:A27A:9A16:2513:2E4C:C3AC:179C:E180:811E:B037:5647:18AE:1788
```

签名私钥、密码与属性文件只保存在维护者本机，已加入 `.gitignore`。**如丢失签名私钥，已安装用户将无法直接升级到后续版本**，维护者必须另行离线备份。普通贡献者不需要发布证书即可提交代码或构建调试包。

更多开发说明见 [docs/AI_AGENT_PROJECT_GUIDE.md](docs/AI_AGENT_PROJECT_GUIDE.md)。

## 版本历史

当前版本 **1.4.3**（versionCode 11）。详细变更与下载校验值请查看 [Releases](https://github.com/sssfffrrr325/translator-app/releases)。

## 问题反馈

- 功能建议、使用问题：请使用 [Issue 模板](https://github.com/sssfffrrr325/translator-app/issues/new/choose)。
- 提交日志或截图前，请先移除 API 密钥、Cookie、个人账号信息和你不希望公开的漫画图片。
- 安全漏洞请按 [SECURITY.md](SECURITY.md) 私下报告。

当前不嵌入遥测。项目的使用情况仅通过 GitHub 的 Release 下载量、仓库统计和公开 Issue 了解，这有助于在保护用户隐私的前提下确定后续优化优先级。

## 声明与许可

- 本项目与 pixiv 无关联，也未获得 pixiv 官方认可或赞助。
- 请遵守目标网站条款、著作权法和所在地区法律，不要用本项目绕过付费、访问控制或传播侵权内容。
- 代码以 [MIT License](LICENSE) 发布。
