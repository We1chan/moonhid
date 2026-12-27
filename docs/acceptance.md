# 验收说明与复现步骤

MoonHID 是以 MoonBit 为核心的通用 HID 描述符生成、报告编解码和字段访问工具库。
## 十二月复核（0.6.7）

从 GitHub `main` 或 `v0.6.7` 标签复现验收。执行 `moon update` 和 `node scripts/test-keyboard.mjs js`，检查 A+C、缺 C 和按键溢出的不同结果。也可[在线运行合成故障样例](https://we1chan.github.io/moonhid/#keyboard)。

- 以 11 月末 `d58d190` 为基线，12 月的 0.6.4 完成延迟页声明和反向区间修正。0.6.5 加入位图与数组共用按键的读写修复、键盘逐帧诊断、错误恢复、CLI 和网页回放。
- [键盘复核步骤](keyboard.md)给出固定输入、退出码、位置与预期变化，涵盖 120 组描述符输入、64 次读写检查与 11,064 帧独立对照。[核心实现](../src/keyboard.mbt)和[测试](../src/keyboard_test.mbt)均为 MoonBit。
- [十二月实物与固件复核](keyboard-audit.md)说明真实键盘样本、上游固件、Windows 接口和各自的验证范围。运行 `node scripts/test-consumer.mjs js` 可直接检查[独立应用](../examples/keyboard-consumer/README.md)。
- Mooncakes 与 GitHub Release 当前为 **0.6.7**，对应标签 `v0.6.7`，包含上述键盘诊断 API。

```sh
moon add We1chan/moonhid@0.6.7
```

0.6.0 加入网页字段编辑、四场景入口、结构化声明、批量重放、纯帧转换和本页验收脚本；
0.6.1 修复 Windows 默认换行下的验收测试并更新文档，库接口不变。
0.6.2 补齐 TinyUSB 模板与测试数据的版本、版权和 MIT 许可，并随发布包分发第三方声明。
0.6.3 改用 MoonBit 1.0.0-rc1 构建和发布，库接口不变；验收脚本在 Windows 未检测到 MSVC 时跳过 native 步骤并说明原因。
0.6.4 修复延迟 `Usage Page`、反转局部区间、`Delimiter` 路由、非最小 `Collection` 宽度、Array 空选择器与多数组 Usage 读写、结构化声明校验、网页检查器标注/元素点击，并迁移 `browser` 包导出声明以兼容 `moonc` 1.0.0-rc2，公开库接口不变。
0.6.5 新增 `KeyboardTracker` 键盘逐帧诊断、CLI `replay --keyboard` 与网页键盘回放，修复位图与 Array 共用按键的读写和键盘空槽选择，已有公开接口不变。
0.6.6 使用 RC3 构建，修复构建器与键盘追踪器在严格检查中的 0102 告警。
0.6.7 精简 README，把细节移入 `docs/` 与可执行示例页，并修正验收脚本在 Windows 上对 MSVC 的检测，库代码与公开接口不变。
安装与交付复核步骤见 [0.6.7 发布记录](release-0.6.7.md)，原生设备收发仍为规划范围。

## 环境与安装

基础环境为 Git、Node.js 22+ 和 [`toolchain.json`](../toolchain.json) 中固定的 MoonBit 工具链：
`moonc 1.0.0-rc3+59b6157b9` 和 `moon 0.1.20261218`。
完整模式测试 native，需要可用 C 编译器；只复核 wasm/js 可使用 `--quick`，不需要 native 工具链。
Windows 上 RC3 的 native 运行时只支持 MSVC，MinGW/MSYS2 gcc 会报 `Currently only MSVC is supported on Windows`，详见下方说明。
Python 3.13（本机 3.14 也已验证）与 hid-tools 0.12、Chrome 用于额外独立对照和 DOM 检查，缺失时显示 SKIP。

安装命令依据 [MoonBit 官方下载说明](https://www.moonbitlang.com/download/)；固定版本的使用方式也见
[仓库 CI 安装器](../.github/actions/setup-moon/action.yml)。macOS 和 Linux 分别在各自终端运行同一命令：

```sh
curl -fsSL https://cli.moonbitlang.com/install/unix.sh -o /tmp/install-moonbit.sh
bash /tmp/install-moonbit.sh '1.0.0-rc3+59b6157b9'
export PATH="$HOME/.moon/bin:$PATH"
moon version --all
```

Windows PowerShell：

```powershell
$env:MOONBIT_INSTALL_VERSION = '1.0.0-rc3+59b6157b9'
irm https://cli.moonbitlang.com/install/powershell.ps1 | iex
$env:PATH = "$HOME\.moon\bin;$env:PATH"
moon version --all
```

若工具链已安装到其他目录，设置 `MOON_HOME`，或把 `MOON_BIN` 指向 `moon` 可执行文件。
验收脚本会把找到的二进制目录传给子进程，文件路径和命令参数通过 argv 传递，不拼接 shell 命令。
完整模式的 native 编译器使用 macOS Command Line Tools 或 Linux 系统 C 工具链；Windows 需要 Visual Studio Build Tools 的 C++ 工具与 Windows SDK。
建议在 Developer PowerShell 中运行。若同时装有 MinGW 且工具链误选了 gcc，可在已配置 MSVC 和 SDK 的终端设置 `$env:MOON_CC = (Get-Command cl.exe).Source`。
验收脚本与 `moon` 的选择一致，依次检测 `MOON_CC`、Visual Studio 开发者终端（`VCINSTALLDIR` 与 `PATH` 中的 `cl.exe`）和 `vswhere`。
`PATH` 中单独的 `cl.exe`（例如 CUDA 附带的）不会被 `moon` 使用，不算检测到 MSVC。Windows 未检测到 MSVC 时，完整模式测试 wasm、wasm-gc、js，
并把 native 测试、native CLI、native 标准案例、native 键盘对照和 hid-tools 编码对照标为 SKIP，在输出开头和报告的 `native_skip_reason` 中说明原因。
[Windows 工作流](https://github.com/We1chan/moonhid/actions/workflows/windows.yml) 在 GitHub 的 Windows 环境用 MSVC 运行完整验收，要求所有步骤 PASS。

可选独立对照推荐单独创建 Python 虚拟环境并安装固定依赖：

```sh
python -m pip install hid-tools==0.12
```

`PYTHON` 可以指向该虚拟环境的解释器，`CHROME_BIN` 可指定 Chrome 二进制路径。
脚本只检测和执行可用依赖，不安装软件、不请求真实设备权限。

## 一键验收

克隆后在仓库根目录执行：

```sh
moon update
node scripts/acceptance.mjs
```

快速模式：

```sh
node scripts/acceptance.mjs --quick
```

快速和完整模式均检查 `moon version --all` 的 `moonc` 行。版本低于 1.0.0-rc3 或无法识别时，工具链步骤失败并跳过依赖它的检查。
完整模式按顺序检查文档、第三方声明与公开链接检查器反例、四后端无警告检查与测试、wasm/js 四场景演示、browser bridge、WebHID 模拟、
教学与 Xbox 42 帧回放、JS 文件 CLI、标准报告案例、固件 CI、离线打包与服务。
独立应用、JS 键盘诊断与浏览器一致性检查在快速模式和完整模式中均执行。native 文件 CLI、native 标准案例、native 键盘诊断、三项 hid-tools 对照和 Chrome DOM 依赖相应环境。
`--quick` 仅执行 wasm/js 后端，跳过 native CLI、native 标准案例、native 键盘诊断和需要 native 的 hid-tools 编码对照。

终端最后显示“步骤 / 结果 / 用时 / 是否必需”的表及汇总，例如依赖齐全的完整模式：

```text
汇总：PASS 28 / FAIL 0 / SKIP 0
报告：_build/acceptance-report.json
```

计数以实际输出为准，可选依赖缺失时对应步骤显示 SKIP，并提示安装/环境变量。
可选步骤一旦实际执行失败，同样会使本次验收失败；必需步骤未执行也不能算通过。
任一 FAIL 或必需 SKIP 导致退出码 1。完整模式在 macOS/Linux 缺 C 编译器时，四后端测试会失败，应安装编译器或明确改用快速模式；
Windows 缺 MSVC 时按上文跳过 native 步骤。

JSON 报告包含 Git 提交、工作区是否有改动、平台、工具链预期和实际版本、每步命令、状态、耗时、退出码和日志位置。
详细日志保存在 `_build/acceptance-logs/`。依赖某次失败构建的步骤会跳过，避免读取旧的生成文件。
工作区有修改时报告保留 `dirty: true`；该报告证明当次源码验证，不等同于已发布包的独立安装验收。

## Mooncakes 安装复测

2026 年 12 月 28 日，使用 RC3 在仓库外新建 Linux 项目，从 Mooncakes 下载 0.6.7。四个后端各通过 [18 项公开 API 测试](registry-api-test.mbt.txt)，78 份文件与标签原始字节一致，见 [机器记录](registry-0.6.7-validation.json) 和 [0.6.7 实际交付](release-0.6.7.md#2026-12-28-实际交付验收)。

2026 年 12 月 27 日，使用 RC3 在仓库外新建 Linux 项目，从 Mooncakes 下载 0.6.6。四个后端各通过 [18 项公开 API 测试](registry-api-test.mbt.txt)，覆盖跨模块声明、构造和复用 `DescriptorBuilder` 和 `KeyboardTracker`。77 份文件与标签原始字节一致，见 [机器记录](registry-0.6.6-validation.json) 和 [0.6.6 实际交付](release-0.6.6.md#2026-12-27-实际交付验收)。

2026 年 12 月 20 日，0.6.5 由当时固定的 RC1 从发布标签发布。仓库外全新项目从注册表安装后，wasm、wasm-gc、js 和 native 的 API 测试各通过 17 项，
77 份源码、配置和许可文件与标签原始字节一致，见 [机器记录](registry-0.6.5-validation.json) 和 [0.6.5 实际交付](release-0.6.5.md#2026-12-20-实际交付验收)。
2026 年 12 月 9 日，0.6.4 由当时固定的 RC1 从发布标签发布。仓库外全新项目从注册表安装后，wasm、wasm-gc、js 和 native 的 API 测试各通过 15 项，
73 份源码、配置和许可文件与标签原始字节一致，见 [机器记录](registry-0.6.4-validation.json) 和 [0.6.4 实际交付](release-0.6.4.md#2026-12-09-实际交付验收)。
2026 年 11 月 27 日，0.6.3 由当时固定的 RC1 从发布标签发布。仓库外全新项目从注册表安装后，wasm、wasm-gc、js 和 native 的 API 测试各通过 14 项，
73 份源码、配置和许可文件与标签原始字节一致，见 [机器记录](registry-0.6.3-validation.json) 和 [0.6.3 实际交付](release-0.6.3.md#2026-11-27-实际交付验收)。
2026 年 11 月 27 日，0.6.2 也已用 RC1 从 Mooncakes 独立安装，wasm、wasm-gc、js 和 native 的 API 测试各通过 14 项。
含 `v0.6.7` 标签的克隆可以在仓库根目录运行以下命令。脚本从注册表安装发布包，运行四后端 API 测试，并和发布标签比对源码、README 与许可声明。
四后端包括 native，Windows 上需要 MSVC。

```sh
node scripts/verify-registry.mjs
```

## 四场景演示

```sh
moon run src/cmd/scenarios
```

该入口按申报场景顺序执行：键盘与 LED、鼠标与手柄、媒体键与厂商配置、固件回归。
完整 21 行预期输出及每个操作的解释见 [四场景演示](scenarios.md)。
它由 `scenario_lines()` 实际调用核心 API 得出，完整快照在四个后端参与测试；本页通过链接复用同一份完整输出。
例如 Shift+A 为 `02 00 04 00 00 00 00 00`，媒体 Play/Pause 为 `cd 00`，Hat 90 度为带 ID 的 `09 02`。

## 文件 CLI 演示链

以下均在仓库根目录运行，使用 Node.js 后端；换成 `--target native` 也可执行。

```sh
moon run src/cmd/moonhid --target js -- generate keyboard
moon run src/cmd/moonhid --target js -- lint examples/codec/keyboard.hex
moon run src/cmd/moonhid --target js -- encode --kind input --id 0 examples/codec/keyboard.hex examples/codec/keyboard-usages.json
moon run src/cmd/moonhid --target js -- decode --kind input examples/codec/keyboard.hex examples/codec/keyboard-report.hex
```

预期：generate 输出 [键盘描述符](../examples/codec/keyboard.hex) 的相同字节；lint 无输出、退出 0；
encode 输出 `02 00 04 06 00 00 00 00`；decode 返回 JSON v2，Left Shift = 1，数组包含 A 与 C。
生成 → 检查 → 编码 → 解码的真进程连接和逐元素比较还由 `scripts/test-cli.mjs` 自动执行。

## 网页与离线演示

- [在线检查器](https://we1chan.github.io/moonhid/)：键盘 → Output → 初始化 → Caps Lock 写 1，报告 `00 → 02`；Num Lock 写 1，变为 `03`。
- 将原始报告改为 `e0`，Caps Lock 写 1 得到 `e2`；写 2 显示 `value_range`，原报告保持不变。导出 HEX 包含完整报告字节。
- [GitHub Release](https://github.com/We1chan/moonhid/releases/tag/v0.6.7) 提供含键盘诊断的离线包。也可在仓库执行
  `node scripts/build-web.mjs`、`node scripts/package-inspector.mjs`，然后在生成目录运行 `node scripts/serve-offline.mjs`。
  离线包运行仅需 Node.js，Windows 可双击 `start-inspector.cmd`。

具体步骤与已记录的浏览器环境见 [网页编辑](browser-editor.md)、[检查器验收](inspector-validation.md)。
本页的网页编辑与导出构造离线字节；它不表示已增加真实设备 Output/Feature 传输。

## 九项验收标准对照

下表整理工程证据。十二月当前要求以[赛事官网](https://moonbitlang.github.io/Hackathon2026/)和组委会通知为准。

| 要求 | 本项目的做法 | 可核验证据 |
| --- | --- | --- |
| 1. MoonBit 为主，moonc 不低于 1.0.0-rc3 | 核心协议、编解码、构建器、Usage 访问、CLI 和 bridge 使用 MoonBit；JS 负责界面、传输适配与测试编排；CI 固定 `moonc 1.0.0-rc3+59b6157b9` 并另测最新版 | [设计](design.md)、[源码统计](#源码统计)、[`toolchain.json`](../toolchain.json) |
| 2. 仓库公开，提交记录清晰 | 仓库创建于 2026-10-01，保留提交、Issue、PR、里程碑和发布历史 | [提交](https://github.com/We1chan/moonhid/commits/main/)、[PR](https://github.com/We1chan/moonhid/pulls?q=is%3Apr)、[里程碑](https://github.com/We1chan/moonhid/milestone/1) |
| 3. 结构清晰，完成核心功能 | HEX → 条目 → 布局 → 解码/编码分阶段实现，每阶段返回结构化诊断 | [设计](design.md)、[功能范围](features.md)、[HID 兼容目标](hid-compatibility.md) |
| 4. README 可复现 | README 说明目标、安装、API 示例和运行方式；本页给出安装与一键验收 | [README](../README.md)、[环境与安装](#环境与安装)、[一键验收](#一键验收) |
| 5. 持续集成 | 四后端执行无警告检查、构建、测试，另含格式、公开接口、CLI、网页、hid-tools 对照、Windows CRLF 快速验收和 MSVC 完整验收 | [CI 配置](../.github/workflows/ci.yml)、[Windows 配置](../.github/workflows/windows.yml)、[运行记录](https://github.com/We1chan/moonhid/actions) |
| 6. 可运行示例 | 样例解码、四场景入口、文件 CLI 演示链和网页检查器 | [四场景演示](#四场景演示)、[文件 CLI 演示链](#文件-cli-演示链)、[示例数据](https://github.com/We1chan/moonhid/tree/main/examples) |
| 7. 完整测试 | 148 个 MoonBit 测试在四后端运行，另有 CLI、bridge、离线包、Chrome DOM 与 hid-tools 独立对照 | [完整报告案例](report-cases.md)、[模糊测试](fuzz-validation.md)、[脚本](../scripts/acceptance.mjs) |
| 8. 发布到 mooncakes.io | 0.6.7 使用 RC3，独立安装后四后端各执行 18 项 API 测试 | [Mooncakes 0.6.7](https://mooncakes.io/docs/We1chan/moonhid@0.6.7)、[安装复测](#mooncakes-安装复测) |
| 9. OSI 许可证 | Apache-2.0，公开协议独立实现；TinyUSB 0.21.0 派生的 `consumer` / `vendor` 模板及测试数据随附 MIT 许可全文与版权声明，实机数据注明采集来源；`check-notices.mjs` 在 CI 中检查声明完整 | [LICENSE](../LICENSE)、[NOTICE](../NOTICE)、[第三方材料声明](../THIRD_PARTY_NOTICES.md)、[真实来源](real-devices.md) |

AI 工具的分工、质量控制和纠错记录见 [AI 协作说明](ai-collaboration.md)。
脚本全绿说明上述技术检查通过；各项要求是否满足由赛事评审判定。

## 源码统计

在仓库根目录执行以下 Node.js 命令，统计 Git 跟踪的 `.mbt` 文件及非空行：

```sh
node --input-type=module -e 'import {execFileSync} from "node:child_process";import {readFileSync} from "node:fs";const files=execFileSync("git",["ls-files","-z","--","*.mbt"],{encoding:"utf8"}).split("\0").filter(Boolean);console.log(files.length+" 个 .mbt 文件，"+files.reduce((n,p)=>n+readFileSync(p,"utf8").split(/\r?\n/).filter(line=>line.trim()).length,0)+" 个非空行");'
```

该统计包括实现、示例、测试与注释，不把测试行数当作独立生产功能，也不隐藏 JS/Python。
GitHub 的语言字节统计与非空行数是不同指标，应分别理解。

## 范围与证据边界

- [HID 兼容目标](hid-compatibility.md) 定义 HID 1.11 Report Protocol 离线范围；[完整报告案例](report-cases.md) 区分标准、宽松扩展和拒绝案例。
- 33 位普通 Raw 是宽松扩展，不能算作普通标准字段的符合性证据；Buffered Bytes 则按整段字节流处理。
- 合成报告和模拟 HID 适配器验证软件语义；[七份真实描述符](real-devices.md) 验证结构；[Xbox 数据](xbox-bluetooth.md) 记录实际 Input 观测及其限制。
- 原生 HIDAPI 设备收发适配器、真实键盘 LED 与厂商 Feature 收发尚未完成。纯帧转换与链接/UHID 枚举可行性已验证，见 [证据记录](hidapi-validation.md)。完整 Usage 名称库、跨单位制换算与自动描述符优化仍在规划。
- 编译、lint、独立实现对照与少数实机数据都不等同于完整 HID 认证或所有设备兼容。

## 本轮交付记录

2026-10-22，[网页编辑 PR #40](https://github.com/We1chan/moonhid/pull/40) 五项 CI 全绿后合并，
[Pages 部署](https://github.com/We1chan/moonhid/actions/runs/39803974333) 成功。
Windows / Chrome 155.0.8059.86 通过线上实际控件确认 `00 → 02 → 03`、`e0 → e2`，以及非法值 2 保持报告和显示诊断。
[四场景 PR #42](https://github.com/We1chan/moonhid/pull/42) 四后端各 113/113，五项 CI 全绿后合并。
后续运行结果以本机生成的 JSON 报告和对应提交的 CI 为准。

本机验收脚本实际运行（Windows x64，Node v24.14.0、固定 MoonBit 工具链、Python 3.14.3、hid-tools 0.12、Chrome 155）：

| 命令 | 结果 |
| --- | --- |
| `node scripts/test-acceptance.mjs` | 真实进程退出码、空格/Unicode 参数、失败后跳过依赖和可选检查结果判定通过 |
| `node scripts/acceptance.mjs --quick` | PASS 21 / FAIL 0 / SKIP 3；三项 native 检查按选定模式跳过 |
| `node scripts/acceptance.mjs` | PASS 22 / FAIL 0 / SKIP 0；四后端各 113/113 |

上述报告对应未提交工作区，`dirty: true`；发布时仍需在实际发布提交的干净克隆重新验收。
CI 的 JS 任务还会运行快速验收，保存 JSON 报告和每步日志，提供 Linux 上的可复现执行记录。
[Windows 工作流](https://github.com/We1chan/moonhid/actions/workflows/windows.yml) 按 Git for Windows 默认设置以 CRLF 检出，再运行同一快速验收。

2026-10-23，结构化声明已通过 [PR #48](https://github.com/We1chan/moonhid/pull/48) 合并；
四后端各 119/119。随后加入批量帧重放，`node scripts/test-cli.mjs` 在 JS/native 均通过
Xbox 42 帧独立期望、行号、坏帧后继续、长度与 ID、期望不匹配退出 3、资源限制等回归。
完整 `node scripts/acceptance.mjs` 再次得到 PASS 22 / FAIL 0 / SKIP 0。
固件脚本已加入三帧 Usage 断言，具体格式见 [批量重放](replay.md)。

0.6.0 已实际发布，发布提交为 `706ff87a88ae166cc627c1bc1d0ca774e00ebe57`。
在原仓库外的干净克隆重新执行完整验收，结果 PASS 23 / FAIL 0 / SKIP 0，四后端各 123/123。
另在全新项目从注册表下载，四后端各 14/14，71 份源码/配置与标签逐字节相同。
全部 6 个 Release 和 9 个技术入口纳入公开链接核验，共 296 个来源、0 失败。
重新下载的离线包校验、实际服务与 Pages 同版本文件核对均通过。
具体命令、CI/Pages 记录、校验值及未验证范围见 [0.6.0 实际交付](release-0.6.0.md#2026-10-23-实际交付验收)。

2026-10-24，0.6.1 发布（提交 `f0420829bc00b1f40b311978d41b67ff1f659c0f`）。
在默认 Windows Git（CRLF 检出）的全新克隆上完整验收 PASS 23 / FAIL 0 / SKIP 0，四后端各 123/123；
注册表全新安装四后端各 14/14，71 份文件与标签原始字节一致；公开链接 324 处 0 失败。
详见 [0.6.1 实际交付](release-0.6.1.md#2026-10-24-实际交付验收)。

2026-11-27，0.6.3 以 MoonBit 1.0.0-rc1 发布（提交 `a5a3252778434ed88c53c44d078c10b1ae098368`）。
[Windows 工作流](https://github.com/We1chan/moonhid/actions/runs/46000806938) 的 MSVC 完整验收 PASS 24 / FAIL 0 / SKIP 0；
未安装 MSVC 的默认 Windows Git 全新克隆完整验收 PASS 21 / FAIL 0 / SKIP 4，四个 SKIP 均为 native 相关步骤；
注册表全新安装四后端各 14/14，73 份文件与标签原始字节一致；[公开链接检查](https://github.com/We1chan/moonhid/actions/runs/46006478264) 346 处 0 失败。
详见 [0.6.3 实际交付](release-0.6.3.md#2026-11-27-实际交付验收)。

2026-12-09，0.6.4 以 MoonBit 1.0.0-rc1 发布（提交 `7f76a5628255870519692efcd5dc4066c83ea652`），合入 [#68](https://github.com/We1chan/moonhid/pull/68)、[#69](https://github.com/We1chan/moonhid/pull/69)、[#70](https://github.com/We1chan/moonhid/pull/70)、[#71](https://github.com/We1chan/moonhid/pull/71)。
[发布提交 CI](https://github.com/We1chan/moonhid/actions/runs/48112971227) 五项任务（含 `latest-toolchain` / `1.0.0-rc2`）各 131/131 零警告；
[Windows 工作流](https://github.com/We1chan/moonhid/actions/runs/48112971094) 的 MSVC 完整验收 PASS 24 / FAIL 0 / SKIP 0；
注册表全新安装四后端各 15/15，73 份文件与标签原始字节一致；[公开链接检查](https://github.com/We1chan/moonhid/actions/runs/48113666553) 359 处 0 失败；
[Pages 部署](https://github.com/We1chan/moonhid/actions/runs/48113311337) 与离线包逐字节一致。
详见 [0.6.4 实际交付](release-0.6.4.md#2026-12-09-实际交付验收)。

2026-12-20，0.6.5 以 MoonBit 1.0.0-rc1 发布（提交 `ddfb8c703ed008fc409cef50f8aac4d633c0dd09`），合入 [#74](https://github.com/We1chan/moonhid/pull/74)、[#75](https://github.com/We1chan/moonhid/pull/75)。
[发布提交 CI](https://github.com/We1chan/moonhid/actions/runs/50633847253) 五项任务（含 `latest-toolchain`）各 148/148 零警告，独立应用 `demo/keycheck` 四后端各 4/4；
[Windows 工作流](https://github.com/We1chan/moonhid/actions/runs/50633847306) 的 MSVC 完整验收 PASS 28 / FAIL 0 / SKIP 0；
注册表全新安装四后端各 17/17，77 份文件与标签原始字节一致；[公开链接检查](https://github.com/We1chan/moonhid/actions/runs/50634206692) 390 处 0 失败；
[Pages 部署](https://github.com/We1chan/moonhid/actions/runs/50633991768) 与离线包逐字节一致。
详见 [0.6.5 实际交付](release-0.6.5.md#2026-12-20-实际交付验收)。

2026-12-27，[PR #78](https://github.com/We1chan/moonhid/pull/78) 合入后，以 `moonc v1.0.0-rc3+59b6157b9` 发布 [0.6.6](https://github.com/We1chan/moonhid/releases/tag/v0.6.6)。
[四后端 CI](https://github.com/We1chan/moonhid/actions/runs/52130634789) 每端通过 148 项库测试和 4 项独立应用测试。
[Windows MSVC](https://github.com/We1chan/moonhid/actions/runs/52130634496) 完整验收通过 28 项，无失败或跳过。
注册表安装、离线附件和线上检查器的核对结果见 [0.6.6 实际交付](release-0.6.6.md#2026-12-27-实际交付验收)。

2026-12-28，[PR #82](https://github.com/We1chan/moonhid/pull/82) 合入后，以 `moonc v1.0.0-rc3+59b6157b9` 发布 [0.6.7](https://github.com/We1chan/moonhid/releases/tag/v0.6.7)，库代码与 0.6.6 相同。
[四后端 CI](https://github.com/We1chan/moonhid/actions/runs/52136637279)、[Windows MSVC 完整验收](https://github.com/We1chan/moonhid/actions/runs/52136637298) 与注册表独立安装均通过，核对结果见 [0.6.7 实际交付](release-0.6.7.md#2026-12-28-实际交付验收)。
