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
