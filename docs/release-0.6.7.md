# MoonHID 0.6.7

本版更新 Mooncakes 与 GitHub 展示的 README 和示例，并修正验收脚本。库代码、公开接口、报告 JSON v2 与结构化声明 v1 和 [0.6.6](release-0.6.6.md) 相同，继续使用 `moonc v1.0.0-rc3+59b6157b9`。

## 变更

- README 先说明项目用途、安装、协议范围和验收入口，再列十二月新增功能，从 761 行减到约 340 行。原有细节移到 [主要接口](api.md)、[命令行工具](cli.md)、[检查器](inspector.md)、[支持范围与边界](limits.md)、[功能对比](comparison.md)、[版本变更](changelog.md) 和 [开发说明](development.md)。
- 新增 [可执行示例](../src/EXAMPLES.mbt.md)，包含 LED 报告、按 Usage 按键、Hat 角度和 Buffered Bytes。代码块随 `moon test` 运行，库测试总数仍为 148 项。
- “快速运行”补上 `moon update`，CLI 示例改用 JS 后端，未安装 C 编译器或 MSVC 时也能执行。
- 验收脚本按 `moon` 的实际选择检测 MSVC。`PATH` 中单独的 `cl.exe`（例如 CUDA 附带的）不再被当作可用的 MSVC，native 步骤会跳过并说明启用办法，见 [环境与安装](acceptance.md#环境与安装)。

## 安装与示例

```sh
moon add We1chan/moonhid@0.6.7
```

从发布标签复现键盘示例和验收。需要 Git、MoonBit 和 Node.js 22+。

```sh
git clone --branch v0.6.7 https://github.com/We1chan/moonhid.git
cd moonhid
moon update
moon run src/cmd/scenarios
node scripts/test-consumer.mjs js
node scripts/acceptance.mjs --quick
```

## 完整复核

安装 [验收说明](acceptance.md) 中列出的原生编译器、hid-tools 和 Chrome 后执行以下命令。

```sh
node scripts/acceptance.mjs
node scripts/verify-registry.mjs
node scripts/check-public-docs.mjs --urls docs/acceptance-urls.txt
```

注册表脚本在仓库外创建新项目，从 [Mooncakes](https://mooncakes.io/docs/We1chan/moonhid@0.6.7) 安装 0.6.7，四个后端各运行 18 项测试，再逐文件核对发布标签。离线检查器、校验和及验收记录见 [GitHub Release](https://github.com/We1chan/moonhid/releases/tag/v0.6.7)。

## 2026-12-28 实际交付验收

[PR #82](https://github.com/We1chan/moonhid/pull/82) 的七项检查通过后合入主分支。[发布提交](https://github.com/We1chan/moonhid/commit/9d7dd8b9e4b852ce02008ca1f74d979f38ac7020) 与 `v0.6.7` 指向同一版本。使用 `core.autocrlf=false` 重新克隆标签，RC3 在打包前和解包后均通过检查，Mooncakes 返回 `200 OK`。

| 检查 | 实际结果 |
| --- | --- |
| [发布提交 CI](https://github.com/We1chan/moonhid/actions/runs/52136637279) | wasm、wasm-gc、js、native 严格检查与构建通过。四后端和最新工具链 JS 各 148/148。独立应用四后端各 4/4。 |
| [Windows 验收](https://github.com/We1chan/moonhid/actions/runs/52136637298) | MSVC 完整模式 `dirty: false`，28 项通过，零失败、零跳过。CRLF 快速模式首次运行时 Chrome 启动超过 15 秒而失败，重跑后通过；此后启动上限放宽到 60 秒。 |
| [注册表安装记录](registry-0.6.7-validation.json) | Linux x64、Node.js 22、RC3，仓库外新项目，无路径覆盖。四后端各 18/18。78 份源码、配置和许可文件与标签逐字节一致。 |
| [独立应用](../examples/keyboard-consumer/README.md) | 在工作区外单独解析 0.6.7 依赖，四后端各 4/4，依次输出 `pass`、`missing_C` 和 `error_rollover`。 |
| [公开文档](https://github.com/We1chan/moonhid/actions/runs/52137266049) | GitHub、Mooncakes、13 个 Release 正文和 13 个附加入口，共 385 处引用、170 个网址。零失败，必需的注册表链接均可访问。 |
| [发布附件](https://github.com/We1chan/moonhid/releases/tag/v0.6.7) | 从 GitHub 重新下载后，离线 ZIP 和两份 JSON 报告均通过 SHA-256 校验。解压得到 19 个文件，离线服务测试通过。 |
| [Pages 部署](https://github.com/We1chan/moonhid/actions/runs/52136886637) | 线上 `index.html`、`app.js`、`moonhid-core.js`、`styles.css`、`hid-live.js` 与下载的离线包逐字节一致。 |

离线 ZIP 的 SHA-256 为 `bc7968becad7abc0bca71f3b75142cbf68b451deefa7811be715d246655bcafa`。
