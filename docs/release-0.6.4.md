# MoonHID 0.6.4

0.6.4 修复 HID 1.11 描述符局部项解析、Array 空值与多数组 Usage 读写、结构化声明校验、网页检查器标注及 `browser` 包导出声明，继续使用 [`toolchain.json`](../toolchain.json) 固定的 MoonBit 1.0.0-rc1 构建与发布。
公开 API、展示 JSON v2 和结构化声明 v1 格式与 0.6.3 保持兼容。

## 本次变更

- **HID 1.11 描述符解析（[PR #68](https://github.com/We1chan/moonhid/pull/68)）**
  - 按 HID 1.11 §6.2.2.8 修复延迟 `Usage Page`：遇到 Main 项时将最后声明的 `Usage Page` 拼接到尾随非扩展局部 Usage / Usage 区间，同时保留多页 Main 项内先声明的页、4 字节扩展 Usage（含 page 0）和 `Push`/`Pop` 恢复的页。
  - 支持 `Usage` / `String` / `Designator` 的 `Maximum` 先于 `Minimum` 声明，以及单侧 4 字节扩展 Usage 区间配合延迟 `Usage Page` 校验。
  - 修复第 2 个及以上 `Delimiter` 关闭后普通 `Usage` 被误写入备用分支的问题。
  - 允许 2/4 字节非最小宽度但值在 `0..255` 内的 `Collection`，并修正带负载 `End Collection` 的错误提示。
- **Array 空选择器与多 Array 字段 Usage 访问（[PR #69](https://github.com/We1chan/moonhid/pull/69)）**
  - `array_empty_value` 在 `0` 和范围外值均不可用时，回退选用逻辑范围内超出 Usage 列表尾部的选择器或映射到 `Usage ID 0`（"no event"）的选择器。
  - `set_usages` / `clear_usages` 跨同一报告内全部匹配 Array 字段统一判重、选槽和清除，并按解码语义匹配同一 Array 内重复列出的 Usage。
- **结构化声明编译器校验（[PR #70](https://github.com/We1chan/moonhid/pull/70)）**
  - 修正 `unit_exponent` 校验，避免 `Int64 -> Int32` 截断导致非法大整数被误判通过。
  - 补齐显式 `size` 下 `logical_range` 的有符号/无符号位宽检查。
  - 支持 `logical_maximum` / `physical_maximum` 声明在负 `logical_minimum` / `physical_minimum` 之前，并在 Data Main 项与文档末尾校验符号与 32 位范围一致性。
- **Web Inspector 与 `browser` 包导出声明（[PR #71](https://github.com/We1chan/moonhid/pull/71)）**
  - `web/app.js` 同步延迟 `Usage Page`、反转 Usage 区间和先于负 `Minimum` 的 `Maximum` 项标注，并修复点击位图分段时同步选中对应元素索引。
  - `src/browser` 从已废弃的 `link.js.exports` 迁移为 `pkgtype(kind: "foreign_library")` + `#export_name(...)`，消除 `1.0.0-rc1` 构建告警并修复 `latest-toolchain`（`1.0.0-rc2`）的 `Error [0027]`。
- **测试与文档**：MoonBit 四后端测试由 123 项增至 131 项；补充 CLI、browser bridge 与 Chrome DOM 回归测试，README 与验收文档更新至 0.6.4。

## 安装与复现

```sh
moon add We1chan/moonhid@0.6.4
```

```sh
git clone --branch v0.6.4 https://github.com/We1chan/moonhid.git
cd moonhid
moon update
node scripts/acceptance.mjs
```

工具链与可选依赖见 [验收说明](acceptance.md)。Windows 没有 MSVC 时，完整模式会跳过 native 步骤；只复核 wasm/js 可运行 `node scripts/acceptance.mjs --quick`。

## 发布后复核

```sh
node scripts/verify-registry.mjs
node scripts/check-public-docs.mjs --urls docs/acceptance-urls.txt
```

注册表验收在仓库外新建项目，实际安装 0.6.4 并运行 [15 项公开 API 测试](registry-0.6.4-test.mbt.txt)，
在四后端检查功能，并将源码、README、LICENSE、NOTICE 和第三方声明与发布标签逐文件比较。
机器记录默认写入 `docs/registry-0.6.4-validation.json`。

正式交付入口为 [GitHub v0.6.4](https://github.com/We1chan/moonhid/releases/tag/v0.6.4)、
[Mooncakes 0.6.4](https://mooncakes.io/docs/We1chan/moonhid@0.6.4) 和 [在线检查器](https://we1chan.github.io/moonhid/)。
Release 附件提供预构建离线检查器、`SHA256SUMS.txt` 和发布验收机器记录。

## 2026-12-09 实际交付验收

发布提交为 `7f76a5628255870519692efcd5dc4066c83ea652`，Mooncakes 返回 `200 OK`，
[GitHub v0.6.4](https://github.com/We1chan/moonhid/releases/tag/v0.6.4) 已公开。
Mooncakes 包用 `moonc v1.0.0-rc1+3c0520448` 从 `core.autocrlf=false` 的标签克隆发布，`moon publish` 在打包前后各运行一次 `moon check` 且零告警通过。

| 检查 | 实际结果 |
| --- | --- |
| 发布前 PR 与发布提交 CI | [PR #72](https://github.com/We1chan/moonhid/pull/72) 七项检查全绿；[发布提交 CI](https://github.com/We1chan/moonhid/actions/runs/48112971227) 的 wasm、wasm-gc、js、native 和最新工具链（`1.0.0-rc2`）任务各 131/131 |
| Windows MSVC 完整验收 | [Windows 验收](https://github.com/We1chan/moonhid/actions/runs/48112971094)，GitHub Windows 环境，CRLF 检出，`dirty: false`；PASS 24 / FAIL 0 / SKIP 0，native 测试、native CLI、native 标准案例和 hid-tools 编码对照均实际执行 |
| 注册表独立安装 | Linux x64、rc1，仓库外新项目实际下载 0.6.4，无本地覆盖；四后端各 15/15，73 份源码、配置和许可文件与标签原始字节一致，见 [机器记录](registry-0.6.4-validation.json) |
| 公开交付链接 | GitHub/Mooncakes 0.6.4、全部 10 个 Release 正文与 9 个额外入口，共 359 个来源、150 个不同 URL，0 失败、无缺失的注册表链接；本机与 [自动触发的公开文档 CI](https://github.com/We1chan/moonhid/actions/runs/48113666553) 均通过 |
| 离线包 | 从 `v0.6.4` 标签构建，19 个文件，包含 `LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES.md`；从 GitHub 重新下载后 SHA-256 与 `SHA256SUMS.txt` 一致，离线服务检查通过 |
| 线上检查器 | [Pages 部署](https://github.com/We1chan/moonhid/actions/runs/48113311337) 成功；线上 `index.html`、`app.js`、`moonhid-core.js` 均 HTTP 200，与离线包对应文件逐字节相同 |

离线 ZIP SHA-256：

```text
3179f6b90083ea127e4f62a7619cc3503bdb8ae390070268526ac3a31f038921
```
