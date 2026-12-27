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
