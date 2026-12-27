<!-- Generated from src/README.mbt.md by node scripts/sync-readme.mjs. -->

# MoonHID

[![CI](https://github.com/We1chan/moonhid/actions/workflows/ci.yml/badge.svg)](https://github.com/We1chan/moonhid/actions/workflows/ci.yml)

MoonHID 是用 MoonBit 编写的通用 HID 报告工具库，用于生成、解析 HID 描述符，以及编码、解码设备报告。

HID 描述符告诉程序一段设备数据中的哪些位表示按键、鼠标位移或手柄摇杆。
MoonHID 把描述符编译成可复用的字段布局，之后可以直接按“按下 A 键”“X 轴设为 -1”“Hat 指向 90 度”这样的 Usage 语义读写报告，不必手算位偏移。
核心为纯 MoonBit，支持 wasm / wasm-gc / JS / native 四种后端，运行时不依赖 USB 权限、真实设备或网络服务。

- **在线试用**：[浏览器检查器](https://we1chan.github.io/moonhid/) 直接运行 MoonBit 编译的 JS 模块，粘贴描述符即可查看字段布局并解码报告。
- **安装**：`moon add We1chan/moonhid@0.6.7`，见 [安装](#安装) 与 [API 示例](#api-示例)。
- **协议范围**：[HID 1.11 兼容目标](#hid-111-兼容目标) 与 [完整报告案例](https://github.com/We1chan/moonhid/blob/main/docs/report-cases.md)。
- **一键验收**：在仓库根目录运行 `moon update`，再运行 `node scripts/acceptance.mjs`（快速模式加 `--quick`），见 [验收说明](https://github.com/We1chan/moonhid/blob/main/docs/acceptance.md)。
- **十二月新增**：[键盘固件诊断](#十二月新增键盘固件诊断)，区分真实缺键与键盘溢出。

## HID 1.11 兼容目标

目标为 **HID 1.11 Report Descriptor 驱动的离线 Report Protocol 编解码**：
Input / Output / Feature、Report ID、Variable、Array、Constant、Null State，
以及 Main item bit 8 的 **Buffered Bytes 固定长度字节流**。
整段字节流以一个 `Raw(Bytes)` 编码，解码放入 `buffered_values`，不套用整数范围、Array 选择器或物理量换算。
“完整报告”指一个方向和 Report ID 下的全部 Data 字段，以及 ID、Constant 和尾部填充组成的完整字节序列。
标准条款、逐项支持与限制见 [标准兼容目标](https://github.com/We1chan/moonhid/blob/main/docs/hid-compatibility.md)；
[完整报告案例](https://github.com/We1chan/moonhid/blob/main/docs/report-cases.md) 附描述符、编码输入、固定报告字节、解码预期与执行命令。

```sh
node scripts/test-compatibility.mjs
```

安装 MoonBit 与 Node.js 后，在仓库根目录执行即可复核 10 个标准范围案例、1 个宽松扩展案例和 7 个错误案例，
覆盖键盘 Input、LED Output、鼠标、带 ID 手柄、媒体键、普通 Feature、Hat Null 和三方向 Buffered Bytes。
HID 1.11 §8.4 要求普通数据字段不得跨越超过四个字节；33 位 Raw 仅作为宽松扩展回归，
不计入标准兼容证据。编译成功也不表示通过所有 HID 符合性检查。

Buffered Bytes 从 **0.5.0** 提供；0.4.0 不含此支持。报名补充说明见 [初审反馈回复](https://github.com/We1chan/moonhid/blob/main/docs/hackathon-review-response.md)。

## 安装

安装已发布的稳定版时，在现有 MoonBit 模块目录中执行以下命令。

```sh
moon add We1chan/moonhid@0.6.7
```

在使用库的包的 `moon.pkg` 中声明导入，别名与下方 API 示例一致：

```text
import {
  "We1chan/moonhid" @moonhid,
}
```

若只在 blackbox 测试中调用，导入声明后加 `for "test"`。

0.6.7 使用 MoonBit 1.0.0-rc3 构建，库代码与 0.6.6 相同，见 [0.6.7 发布说明](https://github.com/We1chan/moonhid/blob/main/docs/release-0.6.7.md)；历史版本与升级注意事项见 [版本变更](https://github.com/We1chan/moonhid/blob/main/docs/changelog.md)。

## API 示例

以下代码也参与自动测试。解码一个相对轴，再编码回同样的字节：

```mbt check
///|
test "README: decode and encode one relative axis" {
  let descriptor = b"\x05\x01\x09\x30\x15\x81\x25\x7f\x75\x08\x95\x01\x81\x06"
  let layout = match @moonhid.compile_descriptor(descriptor) {
    Ok(layout) => layout
    Err(_) => fail("descriptor rejected")
  }
  let report = match @moonhid.decode_report(layout, @moonhid.Input, b"\xff") {
    Ok(report) => report
    Err(_) => fail("report rejected")
  }
  assert_eq(report.values[0].value, -1L)
  assert_eq(report.values[0].usage, Some({ page: 1, id: 0x30, }))
  assert_eq(
    @moonhid.encode_report(layout, @moonhid.Input, 0, [@moonhid.Integer(-1L)]),
    Ok(b"\xff"),
  )
}
```

### 检查键盘故障与恢复（0.6.5 新增）

下面的键盘使用 Report ID 3。设备报告按键溢出时，按键集合不可判断。下一帧可以重新确认 A 键状态，不推断丢失区间内发生过什么。

```mbt check
///|
test "README: keyboard rollover and recovery" {
  let descriptor = match
    @moonhid.parse_hex(
      "09 06 05 01 a1 01 85 03 19 00 29 65 15 00 25 65 75 08 95 02 05 07 81 00 c0",
    ) {
    Ok(bytes) => bytes
    Err(e) => fail(e.code)
  }
  let layout = match @moonhid.compile_descriptor(descriptor) {
    Ok(layout) => layout
    Err(e) => fail(e.code)
  }
  let stream = @moonhid.KeyboardTracker::new(layout)
  let fault = match stream.inspect(b"\x03\x01\x01") {
    Ok(frame) => frame
    Err(e) => fail(e.code)
  }
  assert_eq(fault.keys, None)
  assert_eq(fault.issues[0].code, "error_rollover")
  let next = match stream.inspect(b"\x03\x04\x00") {
    Ok(frame) => frame
    Err(e) => fail(e.code)
  }
  assert_eq(next.state, "recovered")
  assert_eq(next.keys, Some([4]))
  assert_eq(next.pressed, [])
}
```

生成描述符、按 Usage 按键、设置 Hat 角度和 Buffered Bytes 的示例见 [可执行示例](https://github.com/We1chan/moonhid/blob/main/src/EXAMPLES.mbt.md)。
全部接口见 [主要接口](https://github.com/We1chan/moonhid/blob/main/docs/api.md)，完整类型签名见 [pkg.generated.mbti](https://github.com/We1chan/moonhid/blob/main/src/pkg.generated.mbti)。

## 快速运行

安装 [MoonBit 官方工具链](https://www.moonbitlang.com/download/) 与 Node.js 22+ 后：

```sh
git clone https://github.com/We1chan/moonhid.git
cd moonhid
moon update
moon run src/cmd/main
moon run src/cmd/scenarios
moon run src/cmd/moonhid --target js -- generate keyboard
moon run src/cmd/moonhid --target js -- build examples/declarations/keyboard.json
moon run src/cmd/moonhid --target js -- declare examples/codec/keyboard.hex
moon run src/cmd/moonhid --target js -- encode --kind input --id 0 examples/codec/keyboard.hex examples/codec/keyboard-usages.json
```

文件 CLI 用 JS 后端运行，需要 Node.js；有可用的 C 编译器时可改为 `--target native`（Windows 需要 MSVC）。

`src/cmd/main` 打印三个设备样例的字段偏移、数字 Usage 和原始整数值。其中鼠标样例
`05 ff 02 fe` 表示按钮 1 和 3 按下，X/Y/滚轮变化分别为 `-1 / 2 / -2`；
手柄样例带 Report ID `7`，两个 16 位轴分别为 `-32768 / 32767`。
`generate keyboard` 输出带 LED Output 的键盘描述符，与 `examples/codec/keyboard.hex` 逐字节相同；
`encode` 读取值文件，按 Usage 按下 Left Shift、A 和 C，输出 Input 报告 `02 00 04 06 00 00 00 00`。

`moon run src/cmd/scenarios` 按顺序演示键盘、鼠标与手柄、媒体键与厂商配置、固件回归四个场景。
全部业务操作由 MoonBit 实际执行，完整固定输出与各场景说明见 [四场景演示](https://github.com/We1chan/moonhid/blob/main/docs/scenarios.md)。
该入口不依赖文件、设备或网络，wasm / wasm-gc / JS / native 均可运行，输出快照参与四后端测试。

## 已实现功能

| 能力 | 内容与入口 |
| --- | --- |
| 描述符生成 | 链式构建器 `DescriptorBuilder`；鼠标、键盘（含 LED）、手柄、媒体键、厂商数据五种模板；原始 item 序列化 `serialize_items`；CLI `generate` |
| 结构化声明（0.6.0 新增） | 独立 JSON 声明 v1，支持命名 flags、嵌套集合、显式 item 宽度和字节无损往返；`descriptor_from_declaration` / `declaration_from_descriptor`，CLI `build` / `declare`；见 [格式说明](https://github.com/We1chan/moonhid/blob/main/docs/declaration.md) |
| 描述符解析 | 十六进制输入、短项/长项分词、布局编译 `compile_descriptor`、Collection 树、Physical/Unit 元数据、版本化 JSON v2；CLI `inspect` |
| 报告编码 | `encode_report`：Input / Output / Feature、多 Report ID、整数与超宽原始值、数量/范围/Null 校验、自动写 ID 与零填充；CLI `encode` |
| 报告解码 | `decode_report`：Variable / Array、Null State、有符号与无符号、跨字节与超宽字段；CLI `decode` |
| 批量重放（0.6.0 新增） | CLI `replay` 按行解码、保留错误行号；`--expect` 比较 Usage 数值、Raw、物理量和活跃集合；[42 帧与固件示例](https://github.com/We1chan/moonhid/blob/main/docs/replay.md) |
| 帧转换（0.6.0 新增） | `transport` 纯 MoonBit 包在核心 wire、HIDAPI 缓冲区和 WebHID `(reportId, payload)` 之间转换并验证 ID/长度；[可行性与范围](https://github.com/We1chan/moonhid/blob/main/docs/hidapi.md) |
| 字段读写 | `find_fields` 按 Usage 定位字段，`read_field` / `write_field` 读写单个值并保留相邻位 |
| Usage 级访问 | 参照 Windows `hidpi.h`：`new_report` 初始化报告，`set_usages` / `clear_usages` 按下、释放按键与按钮，`get/set_usage_value`、`get/set_physical_value` 读写数值与物理量；CLI `encode` 接受按 Usage 描述的值文件 |
| 描述符检查 | `lint_descriptor` 十项规则，CLI `lint`，网页中文提示 |

验证包括合成的鼠标、键盘和手柄样例、[七份真实设备描述符回归](https://github.com/We1chan/moonhid/blob/main/docs/real-devices.md)、
hid-tools 0.12 独立对照（[0.4.0 验收记录](https://github.com/We1chan/moonhid/blob/main/docs/codec-validation.md)）和 [固定种子模糊测试](https://github.com/We1chan/moonhid/blob/main/docs/fuzz-validation.md)。
接口约定见 [编解码与生成](https://github.com/We1chan/moonhid/blob/main/docs/codec.md)，完整功能范围见 [功能范围](https://github.com/We1chan/moonhid/blob/main/docs/features.md)，后续计划见 [开发路线](https://github.com/We1chan/moonhid/blob/main/ROADMAP.md)。

## 十二月新增：键盘固件诊断

同一份按键期望，三种结果。A 和 C 同时按下时通过，只有 A 时准确报告缺 C，键盘溢出时暂停判断并定位出错槽位。
本功能自 0.6.5 起随 Mooncakes 与 GitHub Release 发布。可[在线查看按键溢出和恢复](https://we1chan.github.io/moonhid/#keyboard)，说明见 [回放样例与独立验证](https://github.com/We1chan/moonhid/blob/main/docs/keyboard.md)。

```sh
git clone https://github.com/We1chan/moonhid.git
cd moonhid
moon update
node scripts/test-keyboard.mjs js
```

上述脚本用 Node.js 22+ 和 MoonBit 构建 CLI 与网页核心，验证三种退出码和逐帧结果。无需键盘硬件。

[十二月验收与实物键盘复核](https://github.com/We1chan/moonhid/blob/main/docs/keyboard-audit.md)列出了每个后端的 11,064 帧独立对照、上游实测与本机 Windows 布局验证。
[独立组合键检查应用](https://github.com/We1chan/moonhid/blob/main/examples/keyboard-consumer/README.md)可用 `node scripts/test-consumer.mjs js` 单独运行。

## 使用场景

1. 自制键盘：生成按键数组和 LED 描述符，按 Usage 按下/释放按键得到 Input 报告，读取主机发来的 LED Output。
   见 [Usage 级访问](https://github.com/We1chan/moonhid/blob/main/docs/codec.md#报告初始化与-usage-级访问)。
2. 鼠标与手柄：生成并解释按钮、相对位移、摇杆轴、Hat 和带 Report ID 的报告，按物理量读写角度等数值。
   见 [物理量换算](https://github.com/We1chan/moonhid/blob/main/docs/codec.md#物理量换算)。
3. 媒体键与自定义设备：用 Consumer Control 模板生成音量、播放键报告；读写厂商 Usage、Feature 配置和超过 32 位的原始数据。
   见 [模板与值文件样例](https://github.com/We1chan/moonhid/blob/main/docs/codec.md#文件-cli-与样例)。
4. 固件与设备工具：在 CI 检查描述符、验证报告往返，在浏览器查看字段布局和真实设备输入。
   见 [固件 CI 示例](https://github.com/We1chan/moonhid/blob/main/docs/firmware-ci.md)。

## 与成熟 HID 库的功能对比

HID 生态的成熟库分三类：根据描述符解释与构造报告的解析库（Windows `hidpi.h`、hid-tools），
在固件中生成描述符和固定报告结构的设备端库（TinyUSB、Rust usbd-hid、Microsoft Waratah），
以及只收发原始字节的通信库（HIDAPI、node-hid）。MoonHID 属于第一类，同时提供第二类的描述符生成，
不包含第三类的设备通信。

MoonHID 在一个库中同时提供解析库的报告访问和设备端库的描述符生成，并可在四种后端运行。
与这些库相比，MoonHID 目前不提供：原生设备枚举与 Output/Feature 收发（HIDAPI、node-hid），
完整 Usage 名称数据库（hid-tools、[Waratah](https://github.com/microsoft/hidtools#waratah)），
以及 Waratah 的描述符自动填充与优化。这些项目及验收条件见 [功能范围](https://github.com/We1chan/moonhid/blob/main/docs/features.md)。
与 `hidpi.h`、hid-tools、TinyUSB、usbd-hid、HIDAPI / node-hid 的逐项对比及依据见 [功能对比](https://github.com/We1chan/moonhid/blob/main/docs/comparison.md)。

## 文件命令行工具

CLI 提供 native 与 Node.js 后端，描述符与报告文件按 UTF-8 十六进制文本读取：

```sh
moon run src/cmd/moonhid --target js -- inspect examples/codec/keyboard.hex
moon run src/cmd/moonhid --target js -- lint examples/codec/keyboard.hex
moon run src/cmd/moonhid --target js -- encode --kind output --id 0 examples/codec/keyboard.hex examples/codec/keyboard-led-values.json
moon run src/cmd/moonhid --target js -- replay --kind input examples/firmware-ci/descriptor.hex examples/firmware-ci/frames.txt --expect examples/firmware-ci/expected.jsonl
```

子命令包括 `generate`、`build`、`declare`、`inspect`、`lint`、`encode`、`decode` 和 `replay`。
退出码：0 表示成功，1 表示文件、输入或诊断错误，2 表示参数错误，3 表示 `lint` 存在 Warning 或 `replay` 期望不匹配，可直接用于固件仓库的 CI。
各子命令的输出、值文件格式见 [命令行工具说明](https://github.com/We1chan/moonhid/blob/main/docs/cli.md)。

## 浏览器检查器

检查器用于分析描述符与报告：解析、位布局、解码、lint、报告编辑与 JSON 导出，也可通过 WebHID 接收真实设备的 Input 报告。
页面不加载外部脚本或 CDN，数据只在页面内处理。

- 在线：打开 [检查器](https://we1chan.github.io/moonhid/)。
- 离线：下载 [Release](https://github.com/We1chan/moonhid/releases/latest) 中的离线包，解压后只需 Node.js 22+，Windows 双击 `start-inspector.cmd`，其他系统运行 `node scripts/serve-offline.mjs`。
- 从源码运行：安装 MoonBit、Node.js 22+ 和 Python 3 后执行以下命令，再打开 <http://127.0.0.1:8765/>。

```sh
node scripts/build-web.mjs
python3 scripts/serve-web.py
```

界面操作、WebHID 连接方法与浏览器限制见 [检查器说明](https://github.com/We1chan/moonhid/blob/main/docs/inspector.md)。

## 支持范围与边界

- 支持 Input / Output / Feature、Report ID、Variable / Array / Constant、Null State、Buffered Bytes、Physical / Unit 与 Global Push / Pop。
- 不支持的描述符语义返回明确的诊断码，错误通过 `Result[..., Diagnostic]` 返回。长项仅支持原始分词，布局编译会拒绝。
- 编码不会截断、钳制或自动补齐缺少的数据；解码要求报告长度精确匹配，并包含描述符要求的 ID 前缀。
- 描述符最多 65536 字节、4096 个 Main 报告字段，每报告最多 65536 位。
- 核心库处理离线字节；网页可选 WebHID 只接收 Input，不发送 Output/Feature，不提供驱动安装或 Boot Protocol 切换。合成样例测试不能代表已兼容所有 HID 设备。

完整规则与资源上限见 [支持范围与边界](https://github.com/We1chan/moonhid/blob/main/docs/limits.md)。

## 项目目录

```text
moonhid/
├── moon.mod                 # 模块配置，source = "src"
├── src/                     # MoonBit 源码根目录
│   ├── *.mbt、*_test.mbt    # 核心库及同包测试
│   ├── moon.pkg             # 核心包依赖
│   ├── pkg.generated.mbti   # 核心包公开接口
│   ├── README.mbt.md        # 本文，API 示例参与自动测试
│   ├── EXAMPLES.mbt.md      # 更多可执行 API 示例
│   ├── browser/             # 浏览器 JS 桥接
│   ├── cmd/                 # 文件 CLI 与演示入口
│   └── examples/            # MoonBit 合成设备样例包
├── examples/                # 设备回归数据与固件 CI 示例
├── web/                     # 检查器页面
├── scripts/                 # 构建、验收与打包脚本
├── docs/                    # 协议说明与验收记录
├── LICENSE                  # Apache-2.0 许可证
├── NOTICE                   # 项目版权与 TinyUSB 归属声明
├── THIRD_PARTY_NOTICES.md   # 第三方材料来源、版权与许可
└── README.md                # 从可执行 README 生成，链接按仓库根目录改写
```

包名仍为 `We1chan/moonhid`；`src/` 是源码根目录，不属于导入路径。
MoonBit 按目录组织包，因此 `*_test.mbt` 与被测源码保留在同一个包目录中。
以下开发命令均在仓库根目录执行；指定文件或入口包时使用实际路径，
例如 `moon test src/layout_test.mbt` 和 `moon run src/cmd/main`。

## 开发

当前源码要求 `moonc` 1.0.0-rc3 或更高版本。[`toolchain.json`](https://github.com/We1chan/moonhid/blob/main/toolchain.json)
固定 `moon 0.1.20261218` 和 `moonc v1.0.0-rc3+59b6157b9`。
四后端 CI 使用固定版，JS 兼容任务使用官方最新版，日志均记录完整版本。
Windows 上 RC3 的 native 后端只支持 MSVC（Visual Studio Build Tools 的 C++ 工具与 Windows SDK），MinGW/MSYS2 gcc 会编译失败；
未检测到 MSVC 时验收脚本跳过 native 步骤并说明原因，[Windows 工作流](https://github.com/We1chan/moonhid/actions/workflows/windows.yml) 用 MSVC 运行完整验收。

```sh
moon check --target all --deny-warn
moon build
moon test
moon test --target native
moon test --target js # 需要 Node.js
node scripts/build-web.mjs
node scripts/test-web.mjs
node scripts/test-usability.mjs
node scripts/test-compatibility.mjs
node scripts/firmware-ci.mjs
moon info
moon fmt --check
node scripts/sync-readme.mjs --check
```

修改 `src/README.mbt.md` 后运行 `node scripts/sync-readme.mjs` 重新生成根目录 README。
文档维护规则与 CI 验证内容见 [开发说明](https://github.com/We1chan/moonhid/blob/main/docs/development.md)。

## 协议与参考

- [USB-IF HID 1.11](https://www.usb.org/document-library/device-class-definition-hid-111)
- [Linux 内核：HID report descriptors](https://docs.kernel.org/hid/hidintro.html)

本项目按公开协议独立实现。仓库内的合成设备样例用于测试声明的支持范围。
采用 Apache-2.0 许可证，见 [LICENSE](https://github.com/We1chan/moonhid/blob/main/LICENSE) 与 [NOTICE](https://github.com/We1chan/moonhid/blob/main/NOTICE)。

`consumer`、`vendor` 两个模板及其测试数据与 TinyUSB 0.21.0 的
`TUD_HID_REPORT_DESC_CONSUMER()`、`TUD_HID_REPORT_DESC_GENERIC_INOUT()` 宏展开逐字节相同，
这部分按 MIT 许可保留 TinyUSB 版权声明（Copyright (c) 2019 Ha Thach (tinyusb.org)）。
七份真实描述符和 Xbox 手柄报告是参赛者从自己设备采集的数据。
各项材料的版本、提交、版权、许可全文和涉及文件见
[第三方材料声明](https://github.com/We1chan/moonhid/blob/main/THIRD_PARTY_NOTICES.md)。

代码、测试与文档在 AI 编程工具协助下完成，分工与质量控制见 [AI 协作说明](https://github.com/We1chan/moonhid/blob/main/docs/ai-collaboration.md)。

## 比赛验收对照

下表按九项工程检查整理证据。

| 要求 | 本项目的做法与证据 |
| --- | --- |
| 1. MoonBit 为主，moonc 不低于 1.0.0-rc3 | 核心解析、编解码、lint、构建器、CLI、场景逻辑和浏览器桥接使用 MoonBit；JS 处理界面、设备适配和验收编排。CI 按 [`toolchain.json`](https://github.com/We1chan/moonhid/blob/main/toolchain.json) 安装 `moonc 1.0.0-rc3+59b6157b9`，另测最新版。[设计说明](https://github.com/We1chan/moonhid/blob/main/docs/design.md)、[源码行数统计命令](https://github.com/We1chan/moonhid/blob/main/docs/acceptance.md#源码统计) |
| 2. 仓库公开，提交记录清晰 | 仓库创建于 2026-10-01，新增工作通过 Issue/PR 跟踪并经 CI 后合并。[提交历史](https://github.com/We1chan/moonhid/commits/main/)、[PR](https://github.com/We1chan/moonhid/pulls?q=is%3Apr)、[Issues 与里程碑](https://github.com/We1chan/moonhid/milestone/1)、[Release](https://github.com/We1chan/moonhid/releases) |
| 3. 结构清晰，完成核心功能 | 核心按 HEX → 条目 → 布局 → 解码/编码分阶段实现，每阶段返回结构化诊断。[项目目录](#项目目录)、[已实现功能](#已实现功能)、[设计说明](https://github.com/We1chan/moonhid/blob/main/docs/design.md) |
| 4. README 可复现 | 本页说明目标、安装、API 示例、快速运行和命令行工具；一键验收脚本复现全部检查。[安装](#安装)、[API 示例](#api-示例)、[快速运行](#快速运行)、[验收说明](https://github.com/We1chan/moonhid/blob/main/docs/acceptance.md) |
| 5. 持续集成 | [CI](https://github.com/We1chan/moonhid/actions/workflows/ci.yml) 在 wasm、wasm-gc、js、native 上执行 `moon check --deny-warn`、`moon build`、`moon test`，并检查格式、公开接口、CLI、网页和 hid-tools 对照；[Windows 工作流](https://github.com/We1chan/moonhid/actions/workflows/windows.yml) 以 CRLF 检出运行快速验收和 MSVC 完整验收 |
| 6. 可运行示例 | `moon run src/cmd/main` 解码鼠标、键盘、手柄样例，`moon run src/cmd/scenarios` 运行四场景；本页 `mbt check` 代码块作为测试执行。[四场景示例](https://github.com/We1chan/moonhid/blob/main/docs/scenarios.md)、[示例数据](https://github.com/We1chan/moonhid/tree/main/examples) |
| 7. 完整测试 | 148 个 MoonBit 测试在四后端运行，覆盖 HEX、条目、布局、解码、编码、Usage 访问、lint、构建器、声明、资源上限、模糊输入和七份真实描述符；Node 脚本测试 CLI、浏览器桥接与离线包，hid-tools 独立对照布局和编解码。[完整报告案例](https://github.com/We1chan/moonhid/blob/main/docs/report-cases.md)、[模糊测试](https://github.com/We1chan/moonhid/blob/main/docs/fuzz-validation.md) |
| 8. 发布到 mooncakes.io | [Mooncakes 0.6.7](https://mooncakes.io/docs/We1chan/moonhid@0.6.7) 使用 RC3。注册表复测从仓库外安装，四个后端各运行 18 项公开 API 测试。[复现步骤](https://github.com/We1chan/moonhid/blob/main/docs/acceptance.md#mooncakes-安装复测) |
| 9. OSI 许可证 | Apache-2.0；核心按公开协议独立实现。TinyUSB 0.21.0 派生的两个模板及测试数据随附 MIT 许可全文与版权声明，实机数据注明采集来源。[LICENSE](https://github.com/We1chan/moonhid/blob/main/LICENSE)、[NOTICE](https://github.com/We1chan/moonhid/blob/main/NOTICE)、[第三方材料声明](https://github.com/We1chan/moonhid/blob/main/THIRD_PARTY_NOTICES.md)、[真实设备来源](https://github.com/We1chan/moonhid/blob/main/docs/real-devices.md) |

AI 工具的分工、质量控制和纠错记录见 [AI 协作说明](https://github.com/We1chan/moonhid/blob/main/docs/ai-collaboration.md)。
