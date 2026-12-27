# 开发说明

工具链版本与常用命令见 [README](../README.md#开发)。

## README 与发布文档

修改 `src/README.mbt.md` 后运行 `node scripts/sync-readme.mjs`，同步仓库首页并改写相对链接。
`moon.mod` 以生成的根 `README.md` 作为发布文档；Mooncakes 同时展示模块和包内可执行 README，
因此源 README 的所有跨页链接均使用 GitHub 明确地址，避免依赖展示平台的相对路径基址。
CI 检查发布文档入口、跨页链接地址、两份 README 一致及文档文件和锚点；发布后运行
`node scripts/check-public-docs.mjs`，验证线上页面实际生成的文档链接。

## CI 验证内容

CI 的 JS 任务也构建浏览器模块，并验证三个样例、LED Output、多 ID、Feature、
Physical/Unit、完整 uint32 和错误路径。CLI 进程回归额外验证五种模板的生成、编码与解码、Usage 形式的值文件、LED Output 和超宽 Feature；
hid-tools 对照还独立放置按键、按钮与轴值，检查 Usage 级编码。
独立 hid-tools 对照与 headless Chrome DOM 检查也纳入 JS CI，验证真实描述符布局与界面。
四后端还运行固定种子的随机字节、结构化有效描述符与真实描述符突变；
语料、资源边界及解码性质见 [模糊测试验收](fuzz-validation.md)。
浏览器人工和自动验收记录见
[检查器验收](inspector-validation.md)。[性能基准](performance.md) 记录实际来源
描述符与资源上限报告的 bridge/JSON 耗时，每次 CI 保存测量结果。
