# Keycheck · 装配线组合键检查

这个独立的 MoonBit 应用把一次检查分成空闲、同时按下 A 和 C、全部释放三步。
中间帧按集合判断，允许顺序变化和重复槽位。三帧都必须可判断，末帧恢复不能抵消中途故障。
演示只使用内置测试报告，不读取设备。

在 MoonHID 仓库根目录使用 Node.js 22+ 和固定的 MoonBit RC1 工具链执行以下命令。

```sh
moon update
node scripts/test-consumer.mjs js
```

四个测试覆盖正常组合、缺键、未释放、额外键、溢出、严格模式越界、短帧、空序列和公开写入接口。
程序依次输出 `pass`、`missing_C` 和 `error_rollover`。将最后的 js 改为 wasm、wasm-gc 或 native 可换后端。

## 独立构建

也可以在干净的空目录里按下面的步骤启动。应用有自己的 moon.mod 和包，仅导入 We1chan/moonhid 的公开接口。

```sh
git clone https://github.com/We1chan/moonhid.git library
cp -R library/examples/keyboard-consumer client
moon work init library client
moon update
moon test -p demo/keycheck --target js
moon run client/src --target js
```

两个模块由临时工作区连接，用来检查当前源码。依赖约束中的 0.6.5 对应当前库的模块元数据。
注册表中的 0.6.5 已包含 KeyboardTracker，不建工作区时，在应用目录直接运行 `moon test --target js` 或 `moon run src --target js`，moon 会从 Mooncakes 下载该版本。此应用没有发布到 Mooncakes。
应用的 [源码](src/main.mbt) 和 [测试](src/cycle_wbtest.mbt) 均按根目录 Apache-2.0 许可提供。
