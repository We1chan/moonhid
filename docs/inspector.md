# 浏览器检查器

检查器用于分析描述符与报告：解析、位布局、解码、lint 与 JSON 导出。
0.6.0 新增报告初始化、字段编辑与 HEX 导出，Input / Output / Feature 均可离线构造；
操作示例见 [网页报告编辑](browser-editor.md)。描述符生成和按 Usage 编码还可通过库与 CLI 使用。

直接打开 [在线检查器](https://we1chan.github.io/moonhid/)。
[Release](https://github.com/We1chan/moonhid/releases/latest) 提供 0.6.6 离线包，含键盘诊断。从源码自行打包的步骤见[验收说明](acceptance.md)。
解压后只需 Node.js 22+，Windows 双击 `start-inspector.cmd`，
其他系统运行 `node scripts/serve-offline.mjs`，不需要 MoonBit 或 Python。

从源码运行：

安装 MoonBit、Node.js 22+ 和 Python 3 后：

```sh
node scripts/build-web.mjs
python3 scripts/serve-web.py
```

打开 <http://127.0.0.1:8765/>。macOS 可直接双击仓库根目录的
[start-inspector.command](../start-inspector.command)，自动构建并打开浏览器；
终端中按 `Ctrl+C` 关闭服务。端口被其他程序占用时，可设置 `MOONHID_PORT=8766`。

界面分为三栏：左侧是描述符编辑器和逐项注释的 Items 列表，中间是报告选择、原始报告输入、
按字节排列的位布局和解码值表，右侧是字段编辑器、详情与 Collection 树。窄屏时按同一顺序单列排列，
浅色与深色主题跟随系统设置。

点击鼠标、键盘或手柄载入合成样例。粘贴自己的描述符后会自动解析；在报告标签中选择
Input / Output / Feature 与 Report ID，填入完整报告后自动解码，`Ctrl/⌘ + Enter` 立即执行。
每个报告的输入分别保留；键盘切换到 Output 后可点「载入样例报告」，检查 `03` 的 LED 值。
位布局、解码值表、Items 和字段详情相互关联：选择字段会在两个十六进制编辑器中标出对应的
描述符 item 与报告字节，并在解码值表中显示目标字段所在页；当前页已有该字段时保留页码。
点击 Global / Local item 或 Collection 会标出它们在描述符中的字节范围。
十六进制输入错误会在编辑器中标红，并给出字符或字节偏移；首字节 Report ID 与所选报告不一致时，
可以一键切换到对应报告。

点击「初始化报告」创建当前方向与 ID 的报告，再在值表选择数据元素，在右侧填写十进制整数或原始十六进制字节，
点击「写入报告」同步更新报告与解码结果。写入保留相邻字段、Constant、未用尾位和 Report ID；
范围、位宽或字节长度不符时保留原报告并显示错误。多元素字段可直接选择元素索引，Buffered Bytes 整段编辑。
「导出报告 HEX」保存当前完整报告，含所需 ID 前缀；「导出 JSON」同时保存描述符与解码值。
实时 Input 接收期间需先断开再编辑报告。网页构造与导出字节，设备 Output/Feature 发送仍见 [开发路线](../ROADMAP.md)。

左侧中文 lint 面板区分 Warning / Info，可筛选、分页并定位 item 与字段。
编译成功但有 Warning 时仍可解码；未产生提示不等于协议认证。
中栏「发现问题 → 修改 → 验证」案例演示 Hat Null 范围修正和同一报告的解码变化。
固件团队可复制 [完整 CI 示例](firmware-ci.md)，检查描述符及保存的报告预期值。

页面不加载外部脚本或 CDN，数据只在页面内处理。本地服务只监听 `127.0.0.1`。
解码值表每页最多 200 行，Items 每页最多 500 项，位布局最多展示前 256 个字节，Collection 树最多列出 500 个；
分页表格、报告输入和 JSON 保留完整数据。位布局每行一个字节、左侧为最高位，载荷按 HID 的 LSB 位序解释。
「导出 JSON」保存当前描述符及已成功解码的报告，格式见 [JSON v2](json-v2.md)。
生成的 `web/moonhid-core.js` 不提交，始终从仓库中的 MoonBit 源码构建。

## WebHID 实时输入

在 Chromium 中使用 HTTPS 或 `http://127.0.0.1` 打开检查器，先粘贴并解析描述符，
再点「连接 HID」选择设备。WebHID 不提供原始描述符，需要按
[读取方法](real-devices.md#自行读取描述符) 自行获取。
Chrome 会屏蔽键盘和鼠标的受保护 Collection；手柄与厂商自定义 Collection 是否可用由浏览器决定。

页面接收 Input 报告，非零 `reportId` 补回数据前缀后交给 MoonBit 解码。
每帧显示最新报告，计数包含收到的全部事件；不同 ID 自动切换到对应 Input 布局。
同一报告的刷新保留字段按钮和键盘焦点，可以在接收过程中选择字段和定位错误。
点「断开」或拔出设备会停止监听，之后可继续离线编辑。

「与浏览器 collections 对照」比较方向/ID/载荷位数，以及 Main 字段的 size、count、flags、
Logical 和 Usage。WebHID 顶层 reports 已包含嵌套集合字段，避免重复计数。
缺少报告可能来自浏览器保护规则或粘贴的描述符不匹配，不应直接视为 MoonHID 解析错误。
WebHID 不暴露完整原始项，String/Designator/Delimiter 等元数据不参与此对照。

[Xbox 蓝牙实测](xbox-bluetooth.md) 已记录 42 条实际 Input，验证 A 状态、左轴两端和回中，
并重放原始数据。检查器提供独立的「手柄实机验证」入口：浏览器可见字段生成参考布局，
逻辑范围不完整时需明确选择原始位值模式；不会冒充原始设备描述符。
自动测试用模拟 HIDDevice 覆盖前缀、DataView 子视图、连接/断开、热拔插和连接中取消；
实机验收以上述 Xbox 蓝牙记录为准。
