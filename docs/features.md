# MoonHID 功能范围与验收

MoonHID 为 MoonBit 提供可组合的通用 HID 报告工具库。
使用链路为：声明生成描述符 → 编译布局 → 初始化报告 → 按 Usage 或字段读写 → 编码或解码报告 → 交给设备传输层。
核心负责报告协议，CLI 和浏览器负责检查与复现，设备连接由独立适配层接入。
0.6.0 已发布，新增网页字段编辑、[结构化声明 v1](declaration.md)、[批量重放](replay.md) 和纯 MoonBit transport 帧转换。
已有 API 保持兼容；展示 JSON 保持 v2，声明是独立 v1 格式；Buffered Bytes 从 0.5.0 提供。
0.6.2 补齐第三方声明；0.6.3 改用 MoonBit 1.0.0-rc1 构建和发布；0.6.4 修复描述符局部项解析、Array 空值与多数组访问、结构化声明校验、网页检查器标注及 browser 导出声明，库接口不变；0.6.5 新增键盘逐帧诊断 `KeyboardTracker`、CLI 与网页键盘回放，修复位图与 Array 共用按键的读写，已有接口不变。0.6.6 改用 MoonBit 1.0.0-rc3，保留公开方法签名。0.6.7 精简 README 并修正验收脚本的 MSVC 检测，库代码不变。发布与安装验收见 [发布说明](release-0.6.7.md)，标准兼容目标见 [HID 1.11 兼容说明](hid-compatibility.md)。

功能范围参照三类成熟库确定：报告解析库（Windows `hidpi.h`、hid-tools）、
设备端描述符库（TinyUSB、Rust usbd-hid、Microsoft Waratah）和设备通信库（HIDAPI、node-hid）。
逐项对比见 [功能对比](comparison.md)，接口对应关系见 [编解码文档](codec.md)。

## 当前核心能力

| 模块 | 已实现范围 | 公开入口 / 验收 |
| --- | --- | --- |
| 二进制输入 | 严格 hex、诊断、短项/长项分词、小端数值 | `parse_hex`、`parse_items`；截断、零长度、uint32 |
| 原始描述符编辑 | Item 序列化，保留宽度与未知数据 | `serialize_items`；原始 bytes 无损往返 |
| 描述符创作 | Usage/范围/扩展 Usage、集合、三方向、ID、Physical/Unit、Push/Pop；Maximum 采用读法无歧义的编码 | `DescriptorBuilder`；生成后编译；模板 lint 为空 |
| 结构化声明（0.6.0 新增） | JSON v1、命名 flags、嵌套集合、显式 raw 宽度、语义验证与字节无损导入导出 | `descriptor_from_declaration` / `declaration_from_descriptor`；五模板、复合设备、七真实与九 codec 描述符回放 |
| 设备模板 | 鼠标、键盘（含 LED）、手柄、媒体键、厂商原始数据 | `@examples.*_descriptor`、CLI `generate`；三份独立 fixture、两份与 TinyUSB 0.21.0 宏展开逐字节相同（MIT，见[第三方材料声明](../THIRD_PARTY_NOTICES.md)） |
| 布局与元数据 | 每方向/ID 独立偏移、Constant、Array、集合树、String/Designator、Delimiter | `compile_descriptor`；七份真实描述符与 hid-tools 对照 |
| 报告目录与初始化 | 每个报告的长度与值数量；Null 值、Array 空值或零 | `list_reports`、`new_report`（对应 `HidP_GetCaps`、`HidP_InitializeReportForID`）；Hat/轴 Null 与模糊性质 |
| Usage 级访问 | 按钮/LED 开关、按键数组的按下/释放/列出，按 Usage 读写数值 | `set_usages`、`clear_usages`、`active_usages`、`get_usage_value`、`set_usage_value`（对应 `HidP_SetUsages` 等）；hid-tools 独立放置对照 |
| 物理量换算 | Logical 与 Physical 线性映射，应用 Unit Exponent，统一取整 | `physical_value`、`logical_from_physical`、`get/set_physical_value`（对应 `HidP_Get/SetScaledUsageValue`） |
| 报告解码 | Variable/Array、Null、有符号/无符号、跨字节、超宽原始值 | `decode_report`；真实输入、样例与模糊报告 |
| 报告编码 | 三方向、多 ID、整数/原始值、类型/范围/数量校验、零填充 | `encode_report`；独立 wire 与解码往返 |
| Buffered Bytes | HID 1.11 bit 8；整段固定字节流、字节对齐、三方向、Raw 编码与 `buffered_values` 解码 | [案例与边界](hid-compatibility.md)；CLI、JSON、浏览器与混合字段回归 |
| 字段定位与读写 | Variable Usage 全部引用、Array 选择器；单元素读写、保留相邻位 | `find_fields`、`array_selector`、`read_field`、`write_field` |
| 原始位操作 | LSB 位提取/插入，有符号整数与原始字节 | `extract_bits` / `insert_bits`、`extract_bytes` / `insert_bytes` |
| 协议检查 | 十项 lint、稳定诊断、版本化 JSON | `lint_descriptor`、JSON v2；正反例与 CLI 退出码 |
| 多后端 | 核心 wasm / wasm-gc / JS / native，CLI native / Node.js | 四后端 check/build/test 与可执行文档 |

报告类型和 Usage 由描述符驱动，布局不限制为这几种设备。
接口与前缀约定见 [编解码文档](codec.md)。

## 工具与设备接入

| 层 | 当前状态 | 后续验收目标 |
| --- | --- | --- |
| 文件 CLI | inspect / lint / decode / encode / generate；0.6.0 新增 build / declare / replay；逐帧行号、错误与 Usage 期望；encode 支持位置数组与 Usage 对象两种值文件，generate 支持五种模板；Unicode 路径、机器可读输出、退出码 | 按需增加流式采集输入 |
| 浏览器检查器 | 描述符/布局/解码/JSON 导出、WebHID Input、collections 对照；新增三方向报告初始化、字段/元素编辑与完整 HEX 导出，见 [网页报告编辑](browser-editor.md) | Output/Feature 传输适配、按 Usage 编辑 |
| 设备传输适配 | 浏览器 Input 与 Xbox 蓝牙实测；0.6.0 新增纯 MoonBit `transport` 帧转换，四后端合成字节验证 | 独立设备信息、枚举、打开/关闭、Input 订阅、Output 发送、Feature 读写；验证断开和错误 |
| 原生 HID 接入 | 适配器仍在规划；[可行性探针](hidapi.md) 已验证 Windows/Linux native 链接与初始化，Linux CI 的 UHID 虚拟设备可被 HIDAPI 枚举 | native HIDAPI FFI；至少键盘 LED 和厂商 Feature 实机验收，记录平台、权限和驱动限制 |
| Usage/单位语义 | 数字 Usage、常见名称、Unit/Physical 元数据、物理量换算 | 完整 Usage 名称数据包、单位制之间的转换 |
| 描述符便捷性 | 显式尺寸、ID、填充、集合结束，最小且无歧义的短项整数宽度 | 可选自动填充、自动 ID、冗余全局项优化；语义布局独立对照 |

后续能力未计入当前支持。每项有可运行示例、正反例测试及对应后端验收后再宣称完成。
核心保持纯 MoonBit，平台传输适配使用独立包。

## 明确边界

- 核心解析 HID Report Descriptor，不解析 USB 设备/配置描述符或独立 Physical Descriptor。
- 编译长项与保留项明确报错；原始分词/序列化仍保留它们。Buffered Bytes 已纳入编解码目标。
- 整数每元素 1..32 位；更宽 Variable 用 Raw；Data Array 限 1..32 位。
  超宽普通字段和跨越超过四字节的普通元素是超出 HID 1.11 §8.4 的宽松扩展，
  不计入标准兼容证据；布局编译与 lint 不承担完整 HID 符合性校验。
  物理量换算返回双精度值，不做单位制之间的转换（例如英寸到厘米），也不包含完整 Usage 名称数据库。
- Usage 级接口要求 Usage 在报告中唯一；共用 Usage 的元素和无空值的 Array 返回明确错误，
  可改用字段级接口。
- 报告最多 65536 位，描述符最多 65536 字节，4096 字段/集合、64 层栈，其他限额见 [支持范围与边界](limits.md)。
- 当前不操作驱动、切换 Boot Protocol、枚举原生设备或发送实际 Output/Feature；
  这些传输功能处于明确规划阶段，核心可提供所需编码数据。
- 既有真实描述符与 Xbox Input 验收不代表新生成/编码功能已通过更多硬件验收。

## 0.4.0 验收清单

1. 新公共接口出现在 `pkg.generated.mbti`，可从独立导入包使用。
2. 四后端无警告检查、构建、测试，README 示例参与测试。
3. 编码与 Usage 级写入有手工推算的独立 wire 预期，字段修改检查相邻位；固定语料增加往返、
   `new_report` 与 `active_usages` 性质。
4. native / Node.js CLI 真进程执行生成→编码→解码、LED Output / Raw Feature，以及 Usage 形式的值文件。
5. hid-tools 0.12 独立解析五个模板，独立填入位置值与 Usage 值并比较字节。
6. 原有 browser bridge、WebHID 模拟和真实布局回归通过，边界与发布状态同步记录。
7. 0.4.0 已发布；独立目录从注册表下载，四后端各 6/6 安装验收通过，56 份源码与配置匹配发布提交，见 [发布说明](release-0.4.0.md)。
