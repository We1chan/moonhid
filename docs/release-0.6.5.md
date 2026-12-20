# MoonHID 0.6.5

0.6.5 发布十二月的键盘固件诊断。新增纯 MoonBit 的 `KeyboardTracker`，修复位图与 Array 共用按键的读写和键盘空槽选择。继续使用 [`toolchain.json`](../toolchain.json) 固定的 MoonBit 1.0.0-rc1 构建与发布。
本版只新增公开接口，已有 API、展示 JSON v2 和结构化声明 v1 格式与 0.6.4 保持兼容。

## 本次变更

- **键盘逐帧诊断（[PR #74](https://github.com/We1chan/moonhid/pull/74)）**
  - 新增 `KeyboardTracker::new(layout, strict?)`、`inspect` 和 `reset`，返回 `KeyboardFrame` 与 `KeyboardIssue`。按 Report ID 独立跟踪按下、保持、释放和恢复。`ErrorRollOver`、`POSTFail`、`ErrorUndefined` 帧不给出按键集合，也不跨错误帧推断释放。
  - 普通模式保留通用回放语义。`strict=true` 把越界值和未映射选择器也视为阻断问题。
  - CLI 新增 `replay --keyboard` / `--keyboard-strict`。键盘故障帧退出 1，真实缺键退出 3。网页检查器通过新的 `keyboard_trace` 导出复用同一实现，可载入合成故障序列并定位出错槽位。
- **共用按键读写（[PR #74](https://github.com/We1chan/moonhid/pull/74)）**
  - 同一 Usage 同时出现在位图开关和 Array 中时，`set_usages` 不再重复按下，`clear_usages` 清除所有表示。只要求被修改的 Array 有空选择器。
- **键盘识别与空槽（[PR #75](https://github.com/We1chan/moonhid/pull/75)）**
  - 只按实际可到达的元素和选择范围判断键盘 Usage，避免把混合页媒体报告误判成键盘。
  - Array 有明确 No Event 选择器时，`new_report` 和 `clear_usages` 优先使用它，严格回放不再拒绝初始化或释放后的帧。
  - JS CLI 在非零退出时改用 `process.exitCode`，管道慢读不再截断末尾报告。
- **验证与示例**
  - MoonBit 四后端测试由 131 项增至 148 项，包括 120 组页解析、64 次写入检查，以及基于真实设备描述符的合成键盘报告回归。
  - JS 与 native 每端用 hid-tools 0.12 和独立 Python 集合运算复核 11,064 帧。复核步骤见 [键盘诊断](keyboard.md) 和 [十二月复核](keyboard-audit.md)。
  - 新增独立 MoonBit 应用 [`demo/keycheck`](../examples/keyboard-consumer/README.md)，四后端 CI 验证跨模块调用公开 API。

## 安装与复现

```sh
moon add We1chan/moonhid@0.6.5
```

```sh
git clone --branch v0.6.5 https://github.com/We1chan/moonhid.git
cd moonhid
moon update
node scripts/test-keyboard.mjs js
node scripts/acceptance.mjs
```

工具链与可选依赖见 [验收说明](acceptance.md)。Windows 没有 MSVC 时，完整模式会跳过 native 步骤；只复核 wasm/js 可运行 `node scripts/acceptance.mjs --quick`。

## 发布后复核

```sh
node scripts/verify-registry.mjs
node scripts/check-public-docs.mjs --urls docs/acceptance-urls.txt
```

注册表验收在仓库外新建项目，实际安装 0.6.5 并运行 [17 项公开 API 测试](registry-0.6.5-test.mbt.txt)，
其中两项覆盖本版新增的键盘诊断和共用按键读写。测试在四后端检查功能，并将源码、README、LICENSE、NOTICE 和第三方声明与发布标签逐文件比较。
机器记录默认写入 `docs/registry-0.6.5-validation.json`。

正式交付入口为 [GitHub v0.6.5](https://github.com/We1chan/moonhid/releases/tag/v0.6.5)、
[Mooncakes 0.6.5](https://mooncakes.io/docs/We1chan/moonhid@0.6.5) 和 [在线检查器](https://we1chan.github.io/moonhid/)。
Release 附件提供预构建离线检查器、`SHA256SUMS.txt` 和发布验收机器记录。
