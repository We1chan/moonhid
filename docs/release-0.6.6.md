# MoonHID 0.6.6

本版迁移到 MoonBit 1.0.0-rc3。已有的描述符生成、报告编解码和键盘逐帧诊断调用方式不变。

## 变更

- [工具链](../toolchain.json) 固定为 `moonc v1.0.0-rc3+59b6157b9` 和 `moon 0.1.20261218`。四后端 CI 和 Windows 验收使用固定版本，另有最新版 JS 兼容检查。
- RC3 对所有字段均为私有的 `pub struct` 发出 0102 告警。将 `DescriptorBuilder` 与 `KeyboardTracker` 改为包外不透明类型，内部状态继续封装。公开构造函数、方法签名、报告 JSON v2 与结构化声明 v1 保持不变。
- 快速和完整验收检查实际运行的 `moonc`。低于 RC3 或无法识别版本时，脚本会报告失败。Windows 同时安装多套 C 编译器时，参见 [MSVC 设置](acceptance.md#环境与安装)。
- [注册表测试](registry-api-test.mbt.txt) 增加一个独立模块用例，显式声明两个类型，生成单槽键盘描述符，检查按下事件和重置后的基线。

## 安装与示例

在已有 MoonBit 模块中安装依赖。

```sh
moon add We1chan/moonhid@0.6.6
```

从发布标签复现键盘示例和验收。需要 Git、MoonBit 和 Node.js 22+。

```sh
git clone --branch v0.6.6 https://github.com/We1chan/moonhid.git
cd moonhid
moon update
moon run src/cmd/scenarios
node scripts/test-consumer.mjs js
node scripts/acceptance.mjs --quick
```

独立应用应依次输出 `pass`、`missing_C` 和 `error_rollover`。也可在[在线检查器](https://we1chan.github.io/moonhid/#keyboard)回放缺键、溢出和恢复。示例使用合成输入，无需连接键盘。

## 完整复核

安装 [验收说明](acceptance.md) 中列出的原生编译器、hid-tools 和 Chrome 后执行以下命令。

```sh
node scripts/acceptance.mjs
node scripts/verify-registry.mjs
node scripts/check-public-docs.mjs --urls docs/acceptance-urls.txt
```

注册表脚本在仓库外创建新项目，从 [Mooncakes](https://mooncakes.io/docs/We1chan/moonhid@0.6.6) 安装 0.6.6，四个后端各运行 18 项测试，再逐文件核对发布标签。离线检查器、校验和及验收记录见 [GitHub Release](https://github.com/We1chan/moonhid/releases/tag/v0.6.6)。
