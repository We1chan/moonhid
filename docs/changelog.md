# 版本变更

各版本的完整说明、安装方式与验收记录见对应的发布说明，附件见 [GitHub Releases](https://github.com/We1chan/moonhid/releases)。

- [0.6.7](release-0.6.7.md)：精简 README，新增可执行示例页，修正验收脚本在 Windows 上对 MSVC 的检测。库代码与公开接口和 0.6.6 相同。
- [0.6.6](release-0.6.6.md)：使用 MoonBit 1.0.0-rc3 构建。构建器与键盘追踪器改用不透明类型，构造函数与方法签名保持不变。
- [0.6.5](release-0.6.5.md)：新增 `KeyboardTracker` 键盘逐帧诊断：按 Report ID 跟踪按下、保持、释放和错误恢复，区分键盘故障与真实缺键。CLI `replay --keyboard` 和网页检查器复用同一实现。本版还修复了位图与 Array 共用按键的读写和键盘空槽选择。已有公开接口不变。
- [0.6.4](release-0.6.4.md)：修复 HID 1.11 描述符局部项解析、Array 空选择器与多数组 Usage 读写、结构化声明校验、网页检查器标注/元素点击，并将 `src/browser` 迁移至 `pkgtype(kind: "foreign_library")` + `#export_name(...)` 以兼容最新 `moonc`；库接口与 0.6.0 相同。
- [0.6.3](release-0.6.3.md)：用 MoonBit 1.0.0-rc1 构建和发布，源码改用前置 `#derive(...)`。
- [0.6.2](release-0.6.2.md)：补齐 TinyUSB 派生模板和测试数据的版本、来源、版权与 MIT 许可全文，并把声明随发布包分发。
- [0.6.1](release-0.6.1.md)：文档与验收补丁。修复 `scripts/test-cli.mjs` 在 CRLF 检出下的失败，并新增 Windows 工作流；库代码与公开 API 和 0.6.0 相同。
- [0.6.0](release-0.6.0.md)：新增结构化声明 v1、批量报告重放、网页字段编辑和 transport 帧转换，保留已有编解码与 Usage 接口。展示 JSON schema 保持 v2；声明使用独立的 v1 格式。
- 更早版本：[0.5.2](release-0.5.2.md)、[0.5.1](release-0.5.1.md)、[0.5.0](release-0.5.0.md)、[0.4.0](release-0.4.0.md)、[0.3.0](release-0.3.0.md)、[0.2.0](release-0.2.0.md)

从 0.4.0 升级时，手工构造 `DecodedReport` 的代码需增加 `buffered_values: []`。
