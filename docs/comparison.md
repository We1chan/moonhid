# 与成熟 HID 库的功能对比

HID 生态的成熟库分三类：根据描述符解释与构造报告的解析库（Windows `hidpi.h`、hid-tools），
在固件中生成描述符和固定报告结构的设备端库（TinyUSB、Rust usbd-hid、Microsoft Waratah），
以及只收发原始字节的通信库（HIDAPI、node-hid）。MoonHID 属于第一类，同时提供第二类的描述符生成，
不包含第三类的设备通信。

下表以 2026-10-12 查阅的公开接口为依据；“—”表示该库不提供，需要调用方自行实现。
MoonHID 的功能状态对应 0.5.0；Buffered Bytes 从此版本新增。

| 能力 | Windows HID 解析库（C，`hidpi.h`） | hid-tools（Python） | TinyUSB（C） | usbd-hid（Rust） | HIDAPI / node-hid | MoonHID（MoonBit） |
| --- | --- | --- | --- | --- | --- | --- |
| 主要用途 | Windows 驱动与应用解析报告 | Linux HID 分析、录制与重放 | 嵌入式 USB 设备栈 | 嵌入式 USB HID 设备 | 跨平台设备通信 | 通用报告模型、编解码与生成 |
| 描述符解析、位布局 | 预解析数据、按钮/数值能力表、集合节点 | 支持 | — | — | 可读取描述符，不解析 | `compile_descriptor`，Collection 树与 Unit/Physical 元数据 |
| 描述符生成 | — | 人类可读声明转字节 | `TUD_HID_REPORT_DESC_*` 宏与 10 种模板 | `gen_hid_descriptor` 宏与预定义报告 | — | 构建器、五种模板（含媒体键、厂商数据）、原始 item 序列化 |
| 报告初始化 | `HidP_InitializeReportForID`：Null 值或零 | — | 固定报告结构体 | 固定报告结构体 | — | `new_report`：Null 值、Array 空值或零 |
| 按 Usage 置位按钮与按键数组 | `HidP_SetUsages` / `UnsetUsages` / `GetUsagesEx` | 按 Usage 名称填入数组 | 调用方填写键码，如 `tud_hid_keyboard_report` | 调用方填写 `KeyboardReport` 等字段 | — | `set_usages` / `clear_usages` / `active_usages` |
| 按 Usage 读写数值 | `HidP_GetUsageValue` / `SetUsageValue` | 按字段 `get_values` / `fill_values` | 结构体字段 | 结构体字段 | — | `get_usage_value` / `set_usage_value`；按字段 `read_field` / `write_field` |
| 物理量换算 | `HidP_GetScaledUsageValue` / `SetScaledUsageValue` | — | — | — | — | `physical_value` / `logical_from_physical` 等，含 Unit Exponent |
| 报告级编解码 | `HidP_GetData` / `SetData` | `create_report`、字段提取 | 发送固定结构体 | `AsInputReport` 序列化 | 原始字节 I/O | `encode_report` / `decode_report`，三方向、多 ID、超宽原始值、Buffered Bytes |
| 实际设备传输 | 配合 `HidD_*` 与文件 I/O | Linux hidraw / UHID | 设备端 USB 栈 | 配合 usb-device | 枚举、Input / Output / Feature | 可选 WebHID Input；核心离线处理 |
| 运行形态 | Windows 系统库 | Python / Linux 工具 | MCU 固件 | 嵌入式 Rust | 原生库 / Node.js 绑定 | wasm / wasm-gc / JS / native |

依据：[Windows hidpi.h 参考](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/hidpi/)、
[hid-tools 报告与字段实现](https://github.com/bentiss/hid-tools/blob/master/hidtools/hid.py)、
[TinyUSB 0.21.0 hid_device.h](https://github.com/hathach/tinyusb/blob/0.21.0/src/class/hid/hid_device.h)、
[usbd-hid descriptor 模块](https://docs.rs/usbd-hid/latest/usbd_hid/descriptor/index.html)、
[HIDAPI 官方头文件](https://github.com/libusb/hidapi/blob/master/hidapi/hidapi.h)、
[node-hid 官方 API](https://github.com/node-hid/node-hid#complete-async-api)。
hid-tools 的 Python 内部 API 不保证稳定，见 [官方说明](https://github.com/bentiss/hid-tools#hidtools-python-module)。
各接口与 MoonHID 的逐一对应见 [编解码文档](codec.md)。

MoonHID 在一个库中同时提供解析库的报告访问和设备端库的描述符生成，并可在四种后端运行。
与这些库相比，MoonHID 目前不提供：原生设备枚举与 Output/Feature 收发（HIDAPI、node-hid），
完整 Usage 名称数据库（hid-tools、[Waratah](https://github.com/microsoft/hidtools#waratah)），
以及 Waratah 的描述符自动填充与优化。这些项目及验收条件见 [功能范围](features.md)。
