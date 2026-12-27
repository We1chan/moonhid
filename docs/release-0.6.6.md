# MoonHID 0.6.6

本版迁移到 MoonBit 1.0.0-rc3。已有的描述符生成、报告编解码和键盘逐帧诊断调用方式不变。

## 变更

- [工具链](../toolchain.json) 固定为 `moonc v1.0.0-rc3+59b6157b9` 和 `moon 0.1.20261218`。四后端 CI 和 Windows 验收使用固定版本，另有最新版 JS 兼容检查。
- RC3 对所有字段均为私有的 `pub struct` 发出 0102 告警。将 `DescriptorBuilder` 与 `KeyboardTracker` 改为包外不透明类型，内部状态继续封装。公开构造函数、方法签名、报告 JSON v2 与结构化声明 v1 保持不变。
- 快速和完整验收检查实际运行的 `moonc`。低于 RC3 或无法识别版本时，脚本会报告失败。Windows 同时安装多套 C 编译器时，参见 [MSVC 设置](acceptance.md#环境与安装)。
- [注册表测试](registry-api-test.mbt.txt) 增加一个独立模块用例，显式声明两个类型，生成单槽键盘描述符，检查按下事件和重置后的基线。

## 安装与示例

在已有 MoonBit 模块中安装依赖。

```sh
moon add We1chan/moonhid@0.6.6
```

从发布标签复现键盘示例和验收。需要 Git、MoonBit 和 Node.js 22+。

```sh
git clone --branch v0.6.6 https://github.com/We1chan/moonhid.git
cd moonhid
moon update
moon run src/cmd/scenarios
node scripts/test-consumer.mjs js
node scripts/acceptance.mjs --quick
```

独立应用应依次输出 `pass`、`missing_C` 和 `error_rollover`。也可在[在线检查器](https://we1chan.github.io/moonhid/#keyboard)回放缺键、溢出和恢复。示例使用合成输入，无需连接键盘。

## 完整复核

安装 [验收说明](acceptance.md) 中列出的原生编译器、hid-tools 和 Chrome 后执行以下命令。

```sh
node scripts/acceptance.mjs
node scripts/verify-registry.mjs
node scripts/check-public-docs.mjs --urls docs/acceptance-urls.txt
```

注册表脚本在仓库外创建新项目，从 [Mooncakes](https://mooncakes.io/docs/We1chan/moonhid@0.6.6) 安装 0.6.6，四个后端各运行 18 项测试，再逐文件核对发布标签。离线检查器、校验和及验收记录见 [GitHub Release](https://github.com/We1chan/moonhid/releases/tag/v0.6.6)。

## 2026-12-27 实际交付验收

[PR #78](https://github.com/We1chan/moonhid/pull/78) 的七项检查通过后合入主分支。[发布提交](https://github.com/We1chan/moonhid/commit/0e3e2a968f722b29426745f2492589f32de2e7bb) 与 `v0.6.6` 指向同一版本。使用 `core.autocrlf=false` 重新克隆标签，RC3 在打包前和解包后均通过检查，Mooncakes 返回 `200 OK`。

| 检查 | 实际结果 |
| --- | --- |
| [发布提交 CI](https://github.com/We1chan/moonhid/actions/runs/52130634789) | wasm、wasm-gc、js、native 严格检查与构建通过。四后端和最新工具链 JS 各 148/148。独立应用四后端各 4/4。JS 与 native 各独立对照 11,064 帧。 |
| [Windows 验收](https://github.com/We1chan/moonhid/actions/runs/52130634496) | CRLF 快速模式通过。MSVC 完整模式 `dirty: false`，28 项通过，零失败、零跳过。 |
| [注册表安装记录](registry-0.6.6-validation.json) | Linux x64、Node.js 22、RC3，仓库外新项目，无路径覆盖。四后端各 18/18。77 份源码、配置和许可文件与标签逐字节一致。 |
| [独立应用](../examples/keyboard-consumer/README.md) | 在工作区外单独解析 0.6.6 依赖，四后端各 4/4，依次输出 `pass`、`missing_C` 和 `error_rollover`。 |
| [公开文档](https://github.com/We1chan/moonhid/actions/runs/52131008749) | GitHub、Mooncakes、12 个 Release 正文和 13 个附加入口，共 399 处引用、172 个网址。零失败，必需的注册表链接均可访问。 |
| [发布附件](https://github.com/We1chan/moonhid/releases/tag/v0.6.6) | 从 GitHub 重新下载后，离线 ZIP 和两份 JSON 报告均通过 SHA-256 校验。解压得到 19 个文件，包含三份许可与来源声明，离线服务测试通过。 |
| [Pages 部署](https://github.com/We1chan/moonhid/actions/runs/52130890131) | 线上 `index.html`、`app.js`、`moonhid-core.js`、`styles.css`、`hid-live.js` 均返回 HTTP 200，内容与下载的离线包逐字节一致。 |

离线 ZIP 的 SHA-256 为 `a0db456c5fdba6d1746a3a45d2c6d9fc101d01f5c54721177151b18ca4acbeae`。
