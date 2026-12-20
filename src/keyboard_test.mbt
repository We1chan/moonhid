///|
fn key_frame(
  stream : @moonhid.KeyboardTracker,
  wire : Bytes,
) -> @moonhid.KeyboardFrame raise {
  match stream.inspect(wire) {
    Ok(frame) => frame
    Err(e) => fail(e.code)
  }
}

///|
test "baseline, held, releases and recovery never synthesize transitions across an error" {
  let stream = @moonhid.KeyboardTracker::new(keyboard_layout())
  let first = key_frame(stream, b"\x00\x00\x04\x04\x00\x00\x00\x00")
  assert_eq(first.state, "baseline")
  assert_eq(first.keys, Some([4]))
  first.keys.unwrap()[0] = 99 // Returned arrays do not alias tracker history.
  let chord = key_frame(stream, b"\x02\x00\x04\x06\x00\x00\x00\x00")
  assert_eq(chord.pressed, [225, 6])
  assert_eq(chord.held, [4])
  assert_eq(chord.released, [])
  let up = key_frame(stream, b"\x00\x00\x06\x00\x00\x00\x00\x00")
  assert_eq(up.held, [6])
  assert_eq(up.released, [225, 4])
  let bad = key_frame(stream, b"\x02\x00\x01\x01\x01\x01\x01\x01")
  assert_eq(bad.state, "unreliable")
  assert_eq(bad.keys, None)
  assert_eq(bad.issues.length(), 6)
  assert_eq(bad.issues[0].code, "error_rollover")
  assert_eq(bad.issues[5].element_index, 5)
  assert_eq(bad.issues[5].bit_offset, 56)
  assert_eq(bad.released, [])
  assert_eq(bad.report.values[8].usage, Some(usage(7, 1)))
  let next = key_frame(stream, b"\x00\x00\x04\x00\x00\x00\x00\x00")
  assert_eq(next.state, "recovered")
  assert_eq(next.pressed, [])
  assert_eq(next.released, [])
  assert_eq(next.keys, Some([4]))
  stream.reset()
  assert_eq(
    key_frame(stream, b"\x00\x00\x00\x00\x00\x00\x00\x00").state,
    "baseline",
  )
}

///|
test "selector interpretation follows logical minimum, resolved page and usage, not raw byte" {
  // Index 0 is A, 1 is Consumer 1, 2 is Keyboard 1, 3 is Keyboard 3.
  let layout = compile(
    "05 07 09 04 0b 01 00 0c 00 09 01 09 03 15 01 25 04 75 08 95 02 81 00",
  )
  let stream = @moonhid.KeyboardTracker::new(layout)
  let ok = key_frame(stream, b"\x01\x02")
  assert_eq(ok.issues.length(), 0)
  assert_eq(ok.keys, Some([4]))
  let bad = key_frame(stream, b"\x03\x04")
  assert_eq(bad.issues.map(i => i.code), ["error_rollover", "error_undefined"])
  assert_eq(bad.issues[0].value, 3L)
  assert_eq(bad.issues[0].usage, Some(usage(7, 1)))
  assert_eq(bad.keys, None)
}

///|
test "interleaved report IDs keep separate baselines and undecodable wires reset them" {
  let stream = @moonhid.KeyboardTracker::new(
    compile(
      "05 07 15 00 25 65 75 08 95 01 85 01 19 00 29 65 81 00 85 02 19 00 29 65 81 00",
    ),
  )
  assert_eq(key_frame(stream, b"\x01\x04").state, "baseline")
  assert_eq(key_frame(stream, b"\x02\x06").state, "baseline")
  let fault = key_frame(stream, b"\x01\x02")
  assert_eq(fault.issues[0].code, "post_fail")
  assert_eq(key_frame(stream, b"\x02\x00").released, [6])
  assert_eq(key_frame(stream, b"\x01\x00").state, "recovered")
  assert_true(stream.inspect(b"\x02") is Err({ code: "report_length", .. }))
  assert_eq(key_frame(stream, b"\x01\x05").state, "baseline")
  assert_eq(key_frame(stream, b"\x02\x06").state, "baseline")
}

///|
test "mapped empty, Null, range errors, and missing selectors are distinct" {
  let layout = compile(
    "05 07 15 00 25 02 75 08 95 01 09 04 09 00 81 00 09 04 09 00 81 40",
  )
  let standard = @moonhid.KeyboardTracker::new(layout)
  let strict = @moonhid.KeyboardTracker::new(layout, strict=true)
  let idle = key_frame(strict, b"\x01\xff")
  assert_eq(idle.issues.length(), 0)
  assert_eq(idle.keys, Some([]))
  let normal = key_frame(standard, b"\xff\x02")
  assert_eq(normal.keys, Some([]))
  assert_eq(normal.issues.map(i => i.code), [
    "out_of_range", "unmapped_selector",
  ])
  assert_true(normal.issues.all(i => !i.blocking))
  let fault = key_frame(strict, b"\xff\x02")
  assert_eq(fault.keys, None)
  assert_true(fault.issues.all(i => i.blocking))
  assert_eq(key_frame(strict, b"\x00\x00").keys, Some([4]))
}

///|
test "keyboard tracker excludes padding, bytes and non-keyboard controls" {
  let other = @moonhid.KeyboardTracker::new(
    compile(
      "05 07 09 01 15 00 25 01 75 08 95 01 81 01 09 01 82 02 01 05 09 09 01 81 02",
    ),
  )
  assert_true(
    other.inspect(b"\x01\x01\x01") is Err({ code: "not_keyboard", .. }),
  )
  let bitmap = @moonhid.KeyboardTracker::new(
    compile("05 07 19 04 29 0b 15 00 25 01 75 01 95 08 81 02"),
  )
  let frame = key_frame(bitmap, b"\x01")
  assert_eq(frame.keys, Some([4]))
  assert_eq(frame.issues.length(), 0)
  let wide = @moonhid.KeyboardTracker::new(
    compile("05 07 09 04 15 00 25 01 75 08 95 01 81 02"),
  )
  assert_eq(key_frame(wide, b"\x02").keys, None)
}

///|
test "unreachable keyboard usages cannot turn a consumer report into a keyboard" {
  // The only reachable selectors/slots are on the Consumer page.
  for
    desc in [
      "05 0c 09 e9 0b 04 00 07 00 15 00 25 01 75 08 95 01 81 02", "05 0c 09 e9 09 ea 0b 04 00 07 00 15 00 25 01 75 08 95 01 81 00",
    ] {
    let tracker = @moonhid.KeyboardTracker::new(compile(desc), strict=true)
    assert_true(tracker.inspect(b"\x01") is Err({ code: "not_keyboard", .. }))
  }
  // An Array can select beyond Report Count; a Variable cannot.
  let mixed = @moonhid.KeyboardTracker::new(
    compile("05 0c 09 e9 09 ea 0b 04 00 07 00 15 00 25 02 75 08 95 01 81 00"),
  )
  assert_eq(key_frame(mixed, b"\x01").keys, Some([]))
  assert_eq(key_frame(mixed, b"\x02").pressed, [4])
}

///|
test "initialize and clear prefer mapped keyboard empties in strict replay" {
  for
    (desc, idle, down) in [
      ("05 07 09 04 09 00 15 00 25 02 75 08 95 01 81 00", b"\x01", b"\x00"),
      ("05 07 19 00 29 06 15 01 25 07 75 08 95 01 81 00", b"\x01", b"\x05"),
      ("05 07 09 04 09 00 15 fe 25 00 75 08 95 01 81 00", b"\xff", b"\xfe"),
    ] {
    let layout = compile(desc)
    let tracker = @moonhid.KeyboardTracker::new(layout, strict=true)
    let empty = ok_bytes(@moonhid.new_report(layout, @moonhid.Input, 0))
    assert_eq(empty, idle)
    assert_eq(key_frame(tracker, empty).keys, Some([]))
    assert_eq(
      @moonhid.set_usages(layout, @moonhid.Input, empty, [usage(7, 4)]),
      Ok(down),
    )
    assert_eq(key_frame(tracker, down).pressed, [4])
    let cleared = ok_bytes(
      @moonhid.clear_usages(layout, @moonhid.Input, down, [usage(7, 4)]),
    )
    assert_eq(cleared, idle)
    assert_eq(key_frame(tracker, cleared).released, [4])
  }
}
