# 参与贡献

感谢你愿意改进漫译台。无论是问题报告、识别效果样本、翻译质量评估还是代码贡献都非常欢迎。

## 提交 Issue

- 使用仓库的 Issue 表单，分别选择「问题反馈」或「功能建议」。
- 问题反馈请尽量提供：应用版本、Android 版本、设备型号、复现步骤、预期结果和实际结果。
- 如涉及识别或翻译错误，请说明源语言、目标语言、页码、使用的模型，并附上不包含隐私信息的局部截图或脱敏文字。
- **不要在 Issue 中粘贴 API 密钥、Cookie、登录凭据、完整数据库或你不希望公开的漫画图片。**
- 安全漏洞不要公开提交，请按 [SECURITY.md](SECURITY.md) 处理。

## 开发环境

- Node.js 24
- pnpm 11
- JDK 21
- Android SDK Platform 36、Build Tools 36.0.0
- Gradle 8.14.3（Android 工程也包含 Gradle Wrapper）

```powershell
pnpm install
pnpm lint
pnpm test
pnpm build
```

修改 Android 原生代码或 Capacitor 配置后，还需要：

```powershell
pnpm android:sync
pnpm android:debug
```

Windows 一键脚本默认使用维护者本机的 JDK/SDK/Gradle 路径；不同环境请按自己的工具链调整脚本，或直接使用 Android Studio / `android/gradlew`。

## 提交代码

1. 先搜索是否已有相同 Issue 或 Pull Request。
2. 保持改动聚焦；一个 PR 尽量只解决一个问题。
3. 不要提交 `node_modules`、`dist`、APK、`local.properties`、`keystore.properties`、`.jks/.p12` 或任何 API 密钥。
4. 自动格式化不要求额外工具，但 `pnpm lint`、`pnpm test`、`pnpm build` 必须通过。
5. UI 或移动端交互改动请附上截图；OCR/翻译逻辑改动请说明测试页面与结果。
6. 变更数据库结构、OCR 合并规则、翻译请求格式或页面渲染时，请先阅读 [docs/AI_AGENT_PROJECT_GUIDE.md](docs/AI_AGENT_PROJECT_GUIDE.md) 中的数据契约和约束。

## 翻译与 OCR 样本贡献

最有价值的贡献之一是脱敏后的失败样本：

- 低清扫描、极小竖排、跨页气泡、特殊拟声词；
- 容易误识别的人名、称谓、专有名词；
- 会触发模型漏译或截断的长台词。

样本应来自你有权使用和分享的内容，并移除与问题无关的页面和隐私信息。
