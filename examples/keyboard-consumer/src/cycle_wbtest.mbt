///|
test "key order and repeated slots don't affect a chord" {
  assert_eq(cycle(b"\x03\x06\x04\x04"), "pass")
  assert_eq(cycle(b"\x03\x04\x06\x00"), "pass")
}

///|
test "report missing, extra and stuck keys separately" {
  assert_eq(cycle(b"\x03\x00\x06\x00"), "missing_A")
  assert_eq(cycle(b"\x03\x04\x00\x00"), "missing_C")
  assert_eq(cycle(b"\x03\x04\x05\x06"), "extra_key")
  let chord = b"\x03\x04\x06\x00"
  assert_eq(check_cycle(descriptor, [idle, chord, chord]), "not_released")
}

///|
test "unreliable data cannot pass a fixture" {
  assert_eq(cycle(b"\x03\x01\x01\x01"), "error_rollover")
  assert_eq(cycle(b"\x03\x04\x06\xff"), "out_of_range")
  assert_eq(cycle(b"\x03\x04"), "report_length")
  assert_eq(check_cycle(descriptor, []), "incomplete")
}

///|
test "exercise the dependency's public write API" {
  let raw = match @hid.parse_hex(descriptor) {
    Ok(raw) => raw
    Err(e) => fail(e.code)
  }
  let layout = match @hid.compile_descriptor(raw) {
    Ok(layout) => layout
    Err(e) => fail(e.code)
  }
  let chord : Array[@hid.Usage] = [{ page: 7, id: 4, }, { page: 7, id: 6, }]
  let wire = match @hid.set_usages(layout, @hid.Input, idle, chord) {
    Ok(wire) => wire
    Err(e) => fail(e.code)
  }
  assert_eq(wire, b"\x03\x04\x06\x00")
  assert_eq(cycle(wire), "pass")
  assert_eq(@hid.clear_usages(layout, @hid.Input, wire, chord), Ok(idle))
}
