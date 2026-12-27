# 主要接口

用法见 [可执行示例](../src/EXAMPLES.mbt.md) 与 [编解码文档](codec.md)。

| 类别 | 接口 | 用途 |
| --- | --- | --- |
| 描述符生成 | `DescriptorBuilder` | 生成描述符；Usage、范围、集合、ID、三方向、Physical/Unit、Push/Pop；`build()` 校验 |
| | `serialize_items` | 原始短项/长项序列化，保留宽度与数据，可与分词无损往返 |
| 描述符解析 | `parse_hex` | 严格解析连续或 ASCII 空白分隔的十六进制字节对 |
| | `parse_items` | 保留 item 类型、tag、原始数据和字节位置 |
| | `unsigned_value` / `signed_value` | 小端短项数值，完整保留 32 位范围 |
| | `compile_descriptor` | 计算 Main 字段、集合树、元数据、报告 ID 与位偏移 |
| | `field_usage` | 按序查询 Usage；Variable 越界重复最后一项，Array 越界返回 None |
| 报告编码 | `list_reports` | 列出每个报告的方向、ID、字节长度与编码所需值数量 |
| | `new_report` | 生成空闲报告：写入 ID，Null State 字段取 Null 值，Array 取空值，其余为零 |
| | `encode_report` | 根据布局编码 `Integer` / `Raw` 值，校验数量、类型、范围，自动写 ID 与零填充 |
| 报告解码 | `report_length` | 查询指定方向和 ID 的完整报告字节长度 |
| | `decode_report` | 校验长度并返回变量值、数组 Usage、Null State、超宽值与 Buffered Bytes |
| 字段读写 | `find_fields` / `array_selector` | 查询 Variable Usage 的全部字段引用，或把 Array Usage 转为逻辑选择器 |
| | `read_field` / `write_field` | 按字段和元素索引读写单个值，包含报告长度与归属校验 |
| Usage 级访问 | `set_usages` / `clear_usages` / `active_usages` | 按 Usage 按下、释放、列出按钮与按键；自动处理按键数组的空位 |
| | `get_usage_value` / `set_usage_value` | 按 Usage 读写单个数值控件，例如摇杆轴 |
| | `get_physical_value` / `set_physical_value` | 按 Usage 读写物理量，例如 Hat 角度 |
| 物理量与单位 | `physical_value` / `logical_from_physical` | Logical 值与物理量互换，应用 Physical 范围和 Unit Exponent |
| | `decode_unit` / `effective_physical_range` | 展开单位维度，并应用 HID 物理范围缺省规则 |
| 描述符检查 | `lint_descriptor` | 检查可编译描述符的映射与结构风险，规则见 [lint 说明](lint.md) |
| JSON 导出 | `descriptor_to_json` / `layout_to_json` / `report_to_json` | 导出版本化描述符与布局、解码组件 |
| | `lint_to_json` | 导出含级别、item 偏移与可选字段索引的 lint 组件 |
| 位操作 | `extract_bits` | 提取跨字节、带符号或无符号的位字段 |
| | `extract_bytes` | 按 LSB 位序提取原始字节，支持非字节对齐 |
| | `insert_bits` / `insert_bytes` | 在副本中写入整数或原始位字段，保留其他位 |

完整类型签名见 [pkg.generated.mbti](../src/pkg.generated.mbti)。
