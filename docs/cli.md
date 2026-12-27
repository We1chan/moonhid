# 文件命令行工具

CLI 提供 native 与 Node.js 后端，描述符与报告文件按 UTF-8 十六进制文本读取：

```sh
moon run src/cmd/moonhid --target native -- generate keyboard
moon run src/cmd/moonhid --target native -- inspect descriptor.hex
moon run src/cmd/moonhid --target js -- inspect descriptor.hex
moon run src/cmd/moonhid --target native -- lint descriptor.hex
moon run src/cmd/moonhid --target native -- encode --kind output --id 0 examples/codec/keyboard.hex examples/codec/keyboard-led-values.json
moon run src/cmd/moonhid --target native -- encode --kind input --id 0 examples/codec/keyboard.hex examples/codec/keyboard-usages.json
moon run src/cmd/moonhid --target js -- encode --kind feature --id 7 examples/codec/vendor-feature.hex examples/codec/vendor-feature-values.json
moon run src/cmd/moonhid --target native -- decode --kind input descriptor.hex report.hex
moon run src/cmd/moonhid --target js -- replay --kind input examples/firmware-ci/descriptor.hex examples/firmware-ci/frames.txt --expect examples/firmware-ci/expected.jsonl
```

| 子命令 | 作用与输出 |
| --- | --- |
| `generate` | 从 MoonBit 构建器生成 mouse / keyboard / gamepad / consumer / vendor 描述符，stdout 为十六进制 |
| `build` / `declare`（0.6.0 新增） | 声明 JSON v1 → 描述符十六进制，或从描述符导出带原始宽度的声明；不与展示 JSON v2 混用 |
| `inspect` | 输出完整描述符 JSON v2，其中 `lints` 数组列出检查结果 |
| `lint` | 每条检查结果输出一行，例如 `warning usage_count @18: ...`；没有提示时 stdout 为空，规则见 [lint 说明](lint.md) |
| `encode` | 按值文件编码 Input / Output / Feature 报告，stdout 为十六进制 |
| `decode` | 输出带 `schema_version: 2` 的 `wire_hex` / `decoded` 组件；报告文件应包含所需的 Report ID 前缀 |
| `replay --keyboard` / `--keyboard-strict`（0.6.5 新增） | 键盘 Input 状态与逐槽故障诊断，按 ID 跟踪按下、持续、释放与恢复。见[键盘诊断](keyboard.md) |
| `replay`（0.6.0 新增） | 每行一帧 hex，允许空行与 `#` 注释；stdout 为带原文件行号的 JSONL，`--expect` 按 Usage 逐帧断言，见 [重放说明](replay.md) |

`encode` 接受两种值文件：按字段、元素顺序排列的 JSON 数组，例如 `[1, 1, 0, 0, 0]`
编码键盘 LED Output 为 `03`，超宽字段用 `{"hex": "ff ff ff ff 01"}`；或按 Usage 描述的 JSON 对象，
例如 `{"active": [{"page": 7, "id": 225}, {"page": 7, "id": 4}]}` 表示按下 Left Shift 与 A，
未提及的字段保持空闲值。示例与完整格式见 [codec 文档](codec.md)。

`--kind` 可以是 input、output、feature；`encode` 的 `--id 0` 用于不带 ID 的报告。
成功时 stdout 只含 JSON、十六进制或检查结果；错误写入 stderr，格式为 `code @offset: message`。
退出码：0 表示成功，1 表示文件、输入或诊断错误，2 表示参数错误；
`lint` 存在 Warning 或 `replay` 期望不匹配时退出 3；只有 Info 时 `lint` 仍退出 0，`inspect` 有 Warning 时也退出 0。

固件仓库的 CI 可以构建 native 可执行文件，检查导出的描述符，并根据退出码判断是否需要审阅：

```sh
moon build src/cmd/moonhid --target native --release
./_build/native/release/build/cmd/moonhid/moonhid.exe lint descriptor.hex
```

文件读取采用 [moonbitlang/x](https://github.com/moonbitlang/x) 0.5.5（Apache-2.0）。
该 fs 包具有四后端实现，但本 CLI 的进程参数与 stderr 适配限定为 native/Node JS；
核心解析库与浏览器桥接不导入 fs/sys，继续支持四后端。
`node scripts/test-cli.mjs` 会运行两个真实 CLI 进程，检查 Unicode/空格路径和退出码。
