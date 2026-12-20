# 键盘固件诊断与十二月复核

`KeyboardTracker` 与本页命令自 0.6.5 起随 Mooncakes 和 GitHub Release 发布，本页对应 0.6.5 及 GitHub `main`。演示使用原创合成数据，无需连接设备。

## 三个结果，一份按键期望

[打开在线演示](https://we1chan.github.io/moonhid/#keyboard)，或从首页展开“键盘固件诊断”，点击“载入键盘与故障样例”。观察 A 按下、C 加入、按键溢出、恢复与释放。点击红色帧，检查器会选中相应输入报告和首个阻断判断的槽位。数据只在当前页面处理。

源码复核使用 [固定工具链](../toolchain.json) 和 Node.js 22+。在仓库根目录运行以下命令。脚本构建 CLI 和浏览器模块并检查预期的非零退出码，所有断言通过时脚本退出 0。

```sh
moon update
node scripts/test-keyboard.mjs js
```

[描述符](../examples/keyboard/late-page.hex) 中，报告 ID 是 3，两个按键槽各占一字节。这里特意把 Usage Page 放在 Usage Minimum 和 Maximum 之后。所有测试都读取同一个[期望文件](../examples/keyboard/expected.jsonl)。只替换第三帧，结果如下。

| 输入 | 第三帧 | 应得结果 | CLI 退出码 |
| --- | --- | --- | --- |
| [正常](../examples/keyboard/valid.txt) | `03 04 06` | 页 7 的 A 保持，C 按下，`matched=true` | 0 |
| [真实缺键](../examples/keyboard/missing.txt) | `03 04 00` | `active: missing Usage 7:6`，`matched=false` | 3 |
| [按键溢出](../examples/keyboard/faults.txt) | `03 01 01` | `error_rollover`，两个槽位均有诊断，`matched=null` | 1 |

手工查看逐行 JSON 时，先执行上面的构建测试，再分别执行以下命令。后两条故意触发失败，适合分别运行。

```sh
node _build/js/release/build/cmd/moonhid/moonhid.js replay --keyboard examples/keyboard/late-page.hex examples/keyboard/valid.txt --expect examples/keyboard/expected.jsonl
node _build/js/release/build/cmd/moonhid/moonhid.js replay --keyboard examples/keyboard/late-page.hex examples/keyboard/missing.txt --expect examples/keyboard/expected.jsonl
node _build/js/release/build/cmd/moonhid/moonhid.js replay --keyboard examples/keyboard/late-page.hex examples/keyboard/faults.txt --expect examples/keyboard/expected.jsonl
```

11 月末的 `d58d190` 在第一组样例把 A、C 解析为页 1，通用回放误报缺 A。[12 月解析器修复](https://github.com/We1chan/moonhid/pull/68)已进入 0.6.4。可用旧命令 `replay --kind input` 对照同一份输入。当前新增的诊断进一步区分第三组键盘故障与第二组真实缺键。原有通用回放仍可读取原始选择器并比较全部 Usage。

## 诊断约定

- 范围是 Input 中含 Keyboard/Keypad 页 7 的数字 Array 和逻辑范围 0..1 的 Variable 开关。先按描述符解析，再按完整 Usage 识别错误。消费者控制页的 ID 1、修饰位的值 1 或映射到 A 的原始选择值 1 不会被当作键盘溢出。常量、Buffered Bytes 和其他页的按键不计入键盘状态。无适用字段返回 `not_keyboard`。
- [USB-IF HID Usage Tables 1.5，键盘页](https://www.usb.org/sites/default/files/hut1_5.pdf#page=90)将 1、2、3 定义为错误状态。对应 `error_rollover`、`post_fail`、`error_undefined`。本工具对任一激活的此类 Usage 保守处理，整帧按键集合不可判断。解码原值仍保存在 CLI 的 `decoded`。
- [HID 1.11 §6.2.2.5](https://www.usb.org/sites/default/files/hid1_11.pdf#page=40)允许 Array 用范围外值表示没有控件激活。默认 `--keyboard` 将非 Null 越界和没有对应 Usage 的数组选择器视为空并提示 `out_of_range` 或 `unmapped_selector`。`--keyboard-strict` 把这两类提示提升为阻断判断的错误，适用于明确要求所有空槽都映射到合法空值的固件。两种策略均接受声明的 Null 和映射到 Usage ID 0 的空值。Variable 开关的非 Null 越界始终阻断判断。
- `ok` 只表明 HEX 与报告解码成功。`keyboard.issues` 逐个记录错误码、是否阻断、字段索引、元素索引、载荷位偏移、原始整数及映射后的 Usage。三个位置均从 0 起算，位偏移不含 ID。行号从 1 起算。若一个槽位阻断判断，`keyboard.keys` 为 null，提供期望时 `matched` 也为 null，跳过该行整份断言并继续后续帧。退出码优先级为帧或输入错误 1、断言不匹配 3、通过 0，参数错误为 2。
- `keyboard.keys` 是去重后的页 7 ID 列表，空数组表示已知全部释放。可判断帧的 `--expect` 沿用[通用回放](replay.md)的 `values`、`physical` 与 `active`，包括同报告的其他页，键盘页 ID 0 除外。省略 `--expect` 仍执行诊断。
- 每个设备流使用一个跟踪器，按 Report ID 分别记忆。首帧 `baseline` 只记录当前键。连续有效帧 `tracked` 输出按下 `pressed`、持续 `held`、释放 `released`。故障帧 `unreliable` 清除该 ID 的连续性，下一有效帧 `recovered` 只重建状态。除 `tracked` 外，变化数组一律为空。无法解码的字节或非法 HEX 会重置所有 ID，设备重连时应调用 `reset()`。
- 网页桥接 `keyboard_trace(descriptorHex, frames, strict)` 每次从头回放，支持空行、行尾注释与 CRLF。每次最多 128 帧、131072 个 UTF-16 单元和 65536 个解码整数。桥接返回每一帧的键盘结果或解码错误。界面优先显示首个阻断判断的错误和总数，完整逐槽信息可从 CLI 查看。批量文件的资源边界见[回放说明](replay.md)。

## 复核读写与独立验证

| 检查 | 方法 | 能说明什么 |
| --- | --- | --- |
| [按键读写](../src/access_test.mbt) | 左 Shift 同时可由位图和数组表示，`00 e1 04` 清除后应为 `00 00 04`，重复按下保持原字节 | 不能漏清数组，不能重复写入，不能改动相邻 A。另测一个没有空值但无需改动的数组 |
| [组合测试](../src/keyboard_matrix_test.mbt) | 两种集合写法 × 六种页和区间组合 × 有无 ID × 五种固定帧。另用 32 个混合报告各做一次按下和释放 | 120 个解析输入和 64 次写操作，预期字节独立指定。0.6.4 的这 64 次操作中有 21 次不符 |
| [状态机](../src/keyboard_test.mbt) | 逐项断言重复键、交错 ID、恢复、Null、非零逻辑下界、页混合、位图、坏帧和字段位置 | 可移植 MoonBit API 的语义和边界 |
| [独立实现](../scripts/compare-keyboard.py) | hid-tools 0.12 独立编译描述符、提取字段和 Usage，Python 集合计算变化。遍历 256 个位图、32 个重叠布局状态和 72 个带 ID 的报告 | 这 360 帧和下方新增的 10,704 帧逐一检查键集合、诊断码、连续性和变化。错误策略由测试代码按手写规则判断 |
| [扩展回归](keyboard-audit.md) | 延迟 Usage Page 的双槽穷举和真实 Riitek 描述符 | 10,404 个双槽组合及 300 个合成报告 |
| [CLI 与网页](../scripts/test-keyboard.mjs) | 独立给定预期后再比对两个入口，另有 [Chrome 交互](../scripts/test-inspector.mjs) | 两入口共享同一核心，入口一致性和独立实现对照分别记录 |

安装 [验收环境](acceptance.md) 后，可在有原生编译器的环境复核全部目标。

```sh
moon test --target all
node scripts/test-keyboard.mjs native
python -m pip install hid-tools==0.12
python scripts/compare-keyboard.py js
python scripts/compare-keyboard.py native
```

固定 CI 使用合成报告。[实物键盘与固件复核](keyboard-audit.md)另外覆盖 GIGABYTE 功能键实测、QMK 和 ZMK 固件布局及 Windows 键盘集合。各类证据分开记录。
