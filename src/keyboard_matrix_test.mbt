///|
/// Fixed IDs and wire bytes are independent of the descriptor compiler.
fn audit_wire(hex : String) -> Bytes raise {
  match @moonhid.parse_hex(hex) {
    Ok(raw) => raw
    Err(e) => fail(e.code)
  }
}

///|
test "120 keyboard cases across page positions and numbered reports" {
  let a : @moonhid.Usage = { page: 7, id: 4, }
  let c : @moonhid.Usage = { page: 7, id: 6, }
  let frames : Array[(String, Array[@moonhid.Usage])] = [
    ("00 00", []),
    ("04 00", [a]),
    ("00 06", [c]),
    ("04 06", [a, c]),
    ("06 04", [c, a]),
  ]
  let mut count = 0
  for collection in ["05 01 09 06", "09 06 05 01"] {
    for
      page_items in [
        "05 07 19 00 29 65", "19 00 29 65 05 07", "19 00 05 07 29 65", "29 65 19 00 05 07",
        "05 07 a4 05 08 19 00 29 65 b4", "1b 00 00 07 00 2b 65 00 07 00 05 08",
      ] {
      for pair in [("", ""), ("85 03", "03 ")] {
        let (id, prefix) = pair
        let layout = compile(
          collection +
          " a1 01 " +
          id +
          " 15 00 25 65 75 08 95 02 " +
          page_items +
          " 81 00 c0",
        )
        assert_eq(layout.collections[0].usage, Some({ page: 1, id: 6, }))
        for frame in frames {
          let (hex, expected) = frame
          let wire = audit_wire(prefix + hex)
          assert_eq(
            @moonhid.active_usages(layout, @moonhid.Input, wire),
            Ok(expected),
          )
          count = count + 1
        }
      }
    }
  }
  assert_eq(count, 120)
}

///|
test "32 wire states with independent expected bytes for both press and release" {
  let layout = compile(
    "05 01 09 06 a1 01 05 07 19 e0 29 e7 15 00 25 01 75 01 95 08 81 02 19 00 29 e7 26 e7 00 75 08 95 02 81 00 c0",
  )
  let shift : @moonhid.Usage = { page: 7, id: 225, }
  let slots = ["00", "04", "06", "e1"]
  let mut checks = 0
  let mut failures = 0
  for bitmap in ["00", "02"] {
    for first in slots {
      for second in slots {
        let before = audit_wire(bitmap + " " + first + " " + second)
        let first_after = if first == "e1" { "00" } else { first }
        let second_after = if second == "e1" { "00" } else { second }
        let released = audit_wire("00 " + first_after + " " + second_after)
        let pressed = if first == "e1" || second == "e1" {
          before
        } else {
          audit_wire("02 " + first + " " + second)
        }
        if @moonhid.clear_usages(layout, @moonhid.Input, before, [shift]) !=
          Ok(released) {
          failures = failures + 1
        }
        if @moonhid.set_usages(layout, @moonhid.Input, before, [shift]) !=
          Ok(pressed) {
          failures = failures + 1
        }
        checks = checks + 2
      }
    }
  }
  assert_eq(checks, 64)
  assert_eq(failures, 0)
}
