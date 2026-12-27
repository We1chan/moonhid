# 十二月键盘验收与复现

核对日期为 2026-12-20。使用当时的 GitHub 源码和[0.6.5 固定工具链](https://github.com/We1chan/moonhid/blob/v0.6.5/toolchain.json)。键盘追踪器自 0.6.5 起随 Mooncakes 与 GitHub Release 发布；独立应用只在仓库中提供，不发布到 Mooncakes。无需真实设备即可走完前两组检查。

## 先看结果

[在线检查器](https://we1chan.github.io/moonhid/#keyboard)中，正常组合键会显示按下和保持，溢出帧不产生缺键结论，下一帧恢复时也不补造释放事件。[三组样例](keyboard.md)固定同一份期望，只改变第三帧。

```sh
moon update
node scripts/test-keyboard.mjs js
node scripts/test-consumer.mjs js
```

第二个脚本在临时目录创建独立 MoonBit 工作区，运行[下游质检应用](../examples/keyboard-consumer/README.md)。它通过公开 API 验证从全部释放到按下 A+C、再全部释放的一轮操作，演示输出依次为 `pass`、`missing_C` 和 `error_rollover`。CI 在四个后端分别检查应用的四个测试和实际输出。

## 独立核对按键与变化

在 Python 3.13 环境中安装对照工具。已有 hid-tools 0.12 时只需运行最后两行。native 需要 C 编译器。

```sh
python -m pip install hid-tools==0.12
python scripts/compare-keyboard.py js
python scripts/compare-keyboard.py native
```

[对照脚本](../scripts/compare-keyboard.py)以 hid-tools 独立编译描述符并读取位值。Python 根据集合运算计算按下、保持、释放，按预先定义的错误规则检查故障与恢复。MoonHID CLI 只负责产生待检查的结果。两端必须同时满足逐帧期望、错误槽位、行号和进程退出码。故障样本的 CLI 退出 1 是预期行为，对照脚本本身应退出 0。

| CI 固定输入 | 每个后端的帧数 | 验证内容 |
| --- | ---: | --- |
| 位图、位图与数组重叠、带编号报告 | 360 | 按键去重、变化及错误处理 |
| [延迟页声明](../examples/keyboard/late-page.hex) | 10,404 | 两个槽各枚举 0–101。直接断言两槽的页与 ID，检查 9,801 帧正常匹配、603 帧不可判断和 100 次恢复 |
| [Riitek RT-MWK01](../examples/keyboard/riitek.hex) | 300 | 真实设备的 63 字节描述符，合成 0–149 选择值和两种修饰键状态 |
| 合计 | **11,064** | JS 和 native 分开比较，共用相同输入 |

[设备回归测试](../src/keyboard_devices_test.mbt)还会对七份已采集描述符逐字节往返，检查 Apple 键盘同报告的弹出键、LED 和独立媒体报告，检查 VK M5 的六键数组和 120 个位图位置。另用 ID 255、偏移 3 位的有符号字段，在有无 Null 两种配置下各测试全部 256 个字节。这些是 MoonBit 测试，不重复计入上表。

## 实物键盘记录和固件对照

以下扩展命令联网读取[已登记的上游材料](../THIRD_PARTY_NOTICES.md)，存放在临时目录，运行完成即清理。不执行下载的代码。固定 CI 不依赖论坛可用性。

```sh
python scripts/compare-keyboard.py js --upstream
python scripts/compare-keyboard.py native --upstream
```

| 材料 | 验证内容 | 证据边界 |
| --- | --- | --- |
| Riitek 逻辑分析仪采样 | 从键盘接口的 8 个 USB 数据包提取描述符，校验包类型、CRC 和全部 63 字节 | 只采信描述符，未把轮询应答当作按键 |
| [GIGABYTE Aorus 16X ASG](https://github.com/blmhemu/opengigabyte/issues/17) | 使用作者公开的 75 字节描述符和前 12 帧 36 字节功能键测试报告，核对修饰键、组合和全释放 | 来自他人的真实设备测试，无本机输入采集 |
| QMK V-USB | 从指定提交读取 NKRO 集合，Report ID 6，240 位按键区 | 合成 10 帧，覆盖高位、密集按键、修饰键重叠与错误 |
| ZMK | 按头文件解释未启用指示灯的两个 NKRO 配置，Report ID 1，104 位和 152 位 | 两种布局各 10 帧，未编译或烧写完整固件 |

扩展对照每后端 **11,106 帧**，包含上述固定的 11,064 帧。若已有本地材料，改用 `--sources <目录>`。目录需包含 `rt-mwk01.sr`、帖子正文 `gigabyte.txt`、`vusb.c`、`report.h` 和 `hid.h`。[输入校验与提取逻辑](../scripts/keyboard_sources.py)核对二进制和头文件的 SHA-256，并对帖子选定的描述符及报告字节单独校验。源文件变化会报错。

## 本机 Windows 接口验证

先运行本页的 JS 测试，然后使用与 Python 架构一致的 HIDAPI 0.15.0 DLL。将示例中的 DLL 路径改为本机的绝对路径。

```powershell
python scripts/probe-windows-keyboard.py C:/tools/hidapi/x64/hidapi.dll
```

[探测脚本](../scripts/probe-windows-keyboard.py)只匹配 USB 的 Generic Desktop / Keyboard 集合。它用 HIDAPI 重建 Windows 布局，通过系统 HID 解析器在内存中构造空闲、A、A+C、C、空闲，再以严格模式交给 MoonHID。没有 Report ID 时去掉 Windows 缓冲区的前导零。脚本限每集合单个 Input ID，缺少匹配接口或有任一失败时退出非零。设备不必上报实际按键。

本机 5 个 USB 键盘集合共 25 帧符合预期。五份重建布局分别为 25、40、80、62 和 66 字节。集合可能来自同一复合设备，不能按五台独立键盘计数。没有监听用户输入、注入按键或向设备写入报告。该验证不涵盖实时 USB 收发、LED 硬件反馈或协议认证。

## 审计修复

- 只有 Variable 实际元素或 Array 逻辑选择范围内可到达的键盘用途才参与识别。一个只有媒体键的报告即使在末尾多写了键盘 Usage，也应返回 `not_keyboard`。
- 初始化和清空 Array 优先选用声明中可表示的 Usage ID 0。此前在合法空槽为 1 的样例上写出了 255，严格模式会把它当作范围外值。已加入带符号下界和非零下界的[回归测试](../src/keyboard_test.mbt)。
- [命令行与浏览器对照](../scripts/test-keyboard.mjs)交错回放 ID 1 和 255。键盘状态只列页 7，整帧断言还检查媒体键。键盘故障只中断一个 ID，长度错误会重置所有基线。
- [慢速管道测试](../scripts/test-keyboard.mjs)分别向 CLI 输入 2,048 帧溢出和 2,048 帧不匹配数据，延迟读取输出。逐行核对序号、JSON 和匹配状态，保留退出码 1 和 3。
