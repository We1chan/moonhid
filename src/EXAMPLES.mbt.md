# MoonHID 可执行示例

本页的 `mbt check` 代码块都作为测试运行，`moon test` 会逐项验证。入门示例见 [README](https://github.com/We1chan/moonhid/blob/main/README.md#api-示例)，接口一览见 [主要接口](https://github.com/We1chan/moonhid/blob/main/docs/api.md)。

## 生成和编辑键盘 LED 报告

生成 LED 描述符，编码报告，再按 Usage 定位并修改字段：

```mbt check
///|
test "EXAMPLES: generate encode and edit keyboard LEDs" {
  let descriptor = match
    @moonhid.DescriptorBuilder::new()
    .usage_page(1)
    .usage(6)
    .collection(1)
    .usage_page(8)
    .usage_range(1, 5)
    .logical_range(0L, 1L)
    .report_size(1)
    .report_count(5)
    .output(2)
    .report_size(3)
    .report_count(1)
    .output(1)
    .end_collection()
    .build() {
    Ok(bytes) => bytes
    Err(_) => fail("generated descriptor rejected")
  }
  let layout = match @moonhid.compile_descriptor(descriptor) {
    Ok(layout) => layout
    Err(_) => fail("layout rejected")
  }
  let wire = match
    @moonhid.encode_report(
      layout,
      @moonhid.Output,
      0,
      [1L, 1L, 0L, 0L, 0L].map(value => @moonhid.Integer(value)),
    ) {
    Ok(bytes) => bytes
    Err(_) => fail("encoding rejected")
  }
  assert_eq(wire, b"\x03")
  let caps_lock = match
    @moonhid.find_fields(layout, @moonhid.Output, 0, { page: 8, id: 2, }) {
    Ok([reference]) => reference
    _ => fail("LED Usage not found")
  }
  assert_eq(
    @moonhid.read_field(
      layout,
      @moonhid.Output,
      wire,
      caps_lock.field_index,
      caps_lock.element_index,
    ),
    Ok(@moonhid.Integer(1L)),
  )
  assert_eq(
    @moonhid.write_field(
      layout,
      @moonhid.Output,
      wire,
      caps_lock.field_index,
      caps_lock.element_index,
      @moonhid.Integer(0L),
    ),
    Ok(b"\x01"),
  )
}
```

## 按 Usage 按键并设置 Hat 角度

不必知道字段位置：从空闲报告开始，按 Usage 按下、释放按键，按物理量写入 Hat 角度：

```mbt check
///|
test "EXAMPLES: press keys and set a hat angle by Usage" {
  let keyboard = match
    @moonhid.DescriptorBuilder::new()
    .usage_page(1)
    .usage(6)
    .collection(1)
    .usage_page(7)
    .usage_range(0xe0, 0xe7)
    .logical_range(0L, 1L)
    .report_size(1)
    .report_count(8)
    .input(2)
    .usage_range(0, 0x65)
    .logical_range(0L, 0x65L)
    .report_size(8)
    .report_count(6)
    .input(0)
    .end_collection()
    .build() {
    Ok(bytes) => @moonhid.compile_descriptor(bytes)
    Err(error) => Err(error)
  }
  let keyboard = match keyboard {
    Ok(layout) => layout
    Err(_) => fail("keyboard rejected")
  }
  let idle = match @moonhid.new_report(keyboard, @moonhid.Input, 0) {
    Ok(bytes) => bytes
    Err(_) => fail("no Input report")
  }
  let shift_a = match
    @moonhid.set_usages(keyboard, @moonhid.Input, idle, [
      { page: 7, id: 0xe1, },
      { page: 7, id: 4, },
    ]) {
    Ok(bytes) => bytes
    Err(_) => fail("keys rejected")
  }
  assert_eq(shift_a, b"\x02\x04\x00\x00\x00\x00\x00")
  assert_eq(
    @moonhid.active_usages(keyboard, @moonhid.Input, shift_a),
    Ok([{ page: 7, id: 0xe1, }, { page: 7, id: 4, }]),
  )
  assert_eq(
    @moonhid.clear_usages(keyboard, @moonhid.Input, shift_a, [
      { page: 7, id: 4, },
    ]),
    Ok(b"\x02\x00\x00\x00\x00\x00\x00"),
  )
  // Hat switch: 0..7 maps to 0..315 degrees, with a Null State for "centred".
  let hat = match
    @moonhid.DescriptorBuilder::new()
    .usage_page(1)
    .usage(5)
    .collection(1)
    .usage(0x39)
    .logical_range(0L, 7L)
    .physical_range(0L, 315L)
    .unit(0x14)
    .report_size(4)
    .report_count(1)
    .input(0x42)
    .input(1)
    .end_collection()
    .build() {
    Ok(bytes) => @moonhid.compile_descriptor(bytes)
    Err(error) => Err(error)
  }
  let hat = match hat {
    Ok(layout) => layout
    Err(_) => fail("hat rejected")
  }
  let centred = match @moonhid.new_report(hat, @moonhid.Input, 0) {
    Ok(bytes) => bytes
    Err(_) => fail("no Input report")
  }
  assert_eq(centred, b"\x0f")
  let east = match
    @moonhid.set_physical_value(
      hat,
      @moonhid.Input,
      centred,
      { page: 1, id: 0x39, },
      90.0,
    ) {
    Ok(bytes) => bytes
    Err(_) => fail("angle rejected")
  }
  assert_eq(east, b"\x02")
  assert_eq(
    @moonhid.get_physical_value(hat, @moonhid.Input, east, {
      page: 1,
      id: 0x39,
    }),
    Ok(90.0),
  )
}
```

## Buffered Bytes（0.5.0 起）

```mbt check
///|
test "EXAMPLES: Buffered Bytes remain one application stream" {
  let descriptor = match
    @moonhid.DescriptorBuilder::new()
    .report_id(5)
    .report_size(8)
    .report_count(4)
    .input(0x102)
    .build() {
    Ok(bytes) => bytes
    Err(_) => fail("descriptor rejected")
  }
  let layout = match @moonhid.compile_descriptor(descriptor) {
    Ok(layout) => layout
    Err(_) => fail("layout rejected")
  }
  assert_eq(
    @moonhid.encode_report(layout, @moonhid.Input, 5, [@moonhid.Raw(b"MOON")]),
    Ok(b"\x05MOON"),
  )
  let report = match
    @moonhid.decode_report(layout, @moonhid.Input, b"\x05MOON") {
    Ok(report) => report
    Err(_) => fail("report rejected")
  }
  assert_eq(report.values, [])
  assert_eq(report.buffered_values[0].bytes, b"MOON")
}
```
