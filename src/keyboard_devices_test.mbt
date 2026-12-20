// Real descriptors D and G from real_devices_test.mbt (THIRD_PARTY_NOTICES.md).
// The following wire reports are synthetic and never sent to devices.

///|
test "Apple keyboard shares a report with Eject and has separate media/LED reports" {
  let layout = compile(real_device_d())
  let tracker = @moonhid.KeyboardTracker::new(layout)
  let wire = audit_wire("01 02 00 04 06 00 00 00 00 01")
  assert_eq(key_frame(tracker, wire).keys, Some([225, 4, 6]))
  assert_eq(
    @moonhid.active_usages(layout, @moonhid.Input, wire),
    Ok([usage(7, 225), usage(7, 4), usage(7, 6), usage(12, 184)]),
  )
  let released = ok_bytes(
    @moonhid.clear_usages(layout, @moonhid.Input, wire, [
      usage(7, 225),
      usage(7, 4),
    ]),
  )
  assert_eq(released, audit_wire("01 00 00 00 06 00 00 00 00 01"))
  assert_true(tracker.inspect(b"\x52\x01") is Err({ code: "not_keyboard", .. }))
  assert_eq(key_frame(tracker, released).released, [225, 4])
  assert_eq(
    @moonhid.set_usages(layout, @moonhid.Output, b"\x01\x00", [usage(8, 2)]),
    Ok(b"\x01\x02"),
  )
}

///|
test "VK M5 six slots and NKRO maintain independent state across rollover and media" {
  let layout = compile(real_device_g())
  let tracker = @moonhid.KeyboardTracker::new(layout, strict=true)
  let six = audit_wire("01 00 00 04 05 06 07 08 09")
  assert_eq(key_frame(tracker, six).keys, Some([4, 5, 6, 7, 8, 9]))
  assert_true(
    @moonhid.set_usages(layout, @moonhid.Input, six, [usage(7, 10)])
    is Err({ code: "array_full", .. }),
  )
  let empty = ok_bytes(@moonhid.new_report(layout, @moonhid.Input, 7))
  let bitmap = ok_bytes(
    @moonhid.set_usages(
      layout,
      @moonhid.Input,
      empty,
      [4, 5, 6, 7, 8, 9, 10, 11, 119].map(k => usage(7, k)),
    ),
  )
  assert_eq(
    bitmap,
    audit_wire("07 f0 0f 00 00 00 00 00 00 00 00 00 00 00 00 80"),
  )
  assert_eq(
    key_frame(tracker, bitmap).keys,
    Some([4, 5, 6, 7, 8, 9, 10, 11, 119]),
  )
  assert_eq(
    key_frame(tracker, audit_wire("01 00 00 01 01 01 01 01 01")).keys,
    None,
  )
  assert_true(
    tracker.inspect(b"\x02\xe9\x00") is Err({ code: "not_keyboard", .. }),
  )
  assert_eq(key_frame(tracker, empty).released, [4, 5, 6, 7, 8, 9, 10, 11, 119])
  assert_eq(key_frame(tracker, six).state, "recovered")
}

///|
test "all VK M5 NKRO positions survive raw encoding, bit writes and replay" {
  let layout = compile(real_device_g())
  let empty = ok_bytes(@moonhid.new_report(layout, @moonhid.Input, 7))
  for index in 0..<120 {
    let data : Array[@moonhid.ReportValue] = Array::make(
      120,
      @moonhid.Integer(0L),
    )
    data[index] = @moonhid.Integer(1L)
    let wire = ok_bytes(@moonhid.encode_report(layout, @moonhid.Input, 7, data))
    for offset in 1..<16 {
      let expected = if offset == 1 + index / 8 { 1 << (index % 8) } else { 0 }
      assert_eq(wire[offset].to_int(), expected)
    }
    let tracker = @moonhid.KeyboardTracker::new(layout)
    let frame = key_frame(tracker, wire)
    let field = frame.report.values[index].field_index
    assert_eq(
      @moonhid.write_field(
        layout,
        @moonhid.Input,
        empty,
        field,
        index,
        @moonhid.Integer(1L),
      ),
      Ok(wire),
    )
    assert_eq(frame.report.values.map(v => @moonhid.Integer(v.value)), data)
    if index == 0 {
      assert_eq(frame.keys, Some([]))
    } else if index <= 3 {
      assert_eq(frame.keys, None)
      assert_eq(frame.issues[0].bit_offset, index)
    } else {
      assert_eq(frame.keys, Some([index]))
      assert_eq(
        @moonhid.clear_usages(layout, @moonhid.Input, wire, [usage(7, index)]),
        Ok(empty),
      )
    }
  }
}

///|
test "hardware descriptors survive lossless declaration export and rebuild" {
  for
    source in [
      real_device_a(),
      real_device_b(),
      real_device_c(),
      real_device_d(),
      real_device_e(),
      real_device_f(),
      real_device_g(),
    ] {
    let raw = audit_wire(source)
    let declaration = match @moonhid.declaration_from_descriptor(raw) {
      Ok(value) => value
      Err(e) => fail(e.code)
    }
    assert_eq(
      @moonhid.descriptor_from_declaration(declaration.stringify()),
      Ok(raw),
    )
  }
}
