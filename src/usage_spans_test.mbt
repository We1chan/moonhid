///|
test "full 16-bit usage ranges stay compact and map both endpoints" {
  let layout = compile("05 07 19 00 2a ff ff 15 00 26 ff ff 75 10 95 02 81 00")
  let field = layout.fields[0]
  assert_eq(field.usage_spans, [{ page: 7, min: 0, max: 65535, }])
  assert_eq(@moonhid.field_usage(field, 65535), Some({ page: 7, id: 65535, }))
  assert_eq(@moonhid.field_usage(field, 65536), None)
  assert_eq(@moonhid.field_usage(field, -1), None)
  assert_eq(
    decode(layout, @moonhid.Input, b"\x00\x00\xff\xff").values.map(v => v.usage),
    [Some({ page: 7, id: 0, }), Some({ page: 7, id: 65535, })],
  )
  assert_true(
    @moonhid.layout_to_json(layout)
    is {
      "fields": [
        {
          "usage_count": 65536,
          "usage_spans": [{ "page": 7, "min": 0, "max": 65535, .. }],
          ..
        },
      ],
      ..
    },
  )
}

///|
test "mixed single and range usages retain sequence and Variable repetition" {
  let layout = compile(
    "05 09 09 01 19 04 29 06 09 09 15 00 25 01 75 01 95 07 81 02",
  )
  let field = layout.fields[0]
  assert_eq(Array::makei(7, i => @moonhid.field_usage(field, i)), [
    Some({ page: 9, id: 1, }),
    Some({ page: 9, id: 4, }),
    Some({ page: 9, id: 5, }),
    Some({ page: 9, id: 6, }),
    Some({ page: 9, id: 9, }),
    Some({ page: 9, id: 9, }),
    Some({ page: 9, id: 9, }),
  ])
}

///|
test "Usage limits count spans and caller-created invalid ranges are rejected" {
  assert_true(
    @moonhid.compile_descriptor(b"\x09\x01".repeat(1025))
    is Err({ code: "usage_limit", .. }),
  )
  assert_true(
    @moonhid.compile_descriptor(b"\x19\x03\x29\x01")
    is Err({ code: "usage_range", .. }),
  )
  assert_true(
    @moonhid.compile_descriptor(b"\x1b\x00\x00\x01\x00\x2b\x01\x00\x02\x00")
    is Err({ code: "usage_range", .. }),
  )
  let layout = compile("75 08 95 01 81 02")
  let invalid : @moonhid.Layout = {
    ..layout,
    fields: [
      { ..layout.fields[0], usage_spans: [{ page: 1, min: 0, max: 65536, }], },
    ],
  }
  assert_true(
    @moonhid.report_length(invalid, @moonhid.Input, 0)
    is Err({ code: "invalid_layout", .. }),
  )
}

///|
test "valid keyboard descriptors with late Usage Page decode to Keyboard usages" {
  // Valid HID 1.11 §6.2.2.8 ordering: Usage / Usage Minimum / Usage Maximum
  // declared before Usage Page on Collection, Modifiers, LEDs and 6-key Array.
  let keyboard_late_page = compile(
    "09 06 05 01 a1 01 19 e0 29 e7 05 07 15 00 25 01 75 01 95 08 81 02 95 01 75 08 81 01 95 05 75 01 19 01 29 05 05 08 91 02 95 01 75 03 91 01 95 06 75 08 15 00 25 65 19 00 29 65 05 07 81 00 c0",
  )
  assert_eq(keyboard_late_page.collections[0].usage, Some({ page: 1, id: 6, }))
  assert_eq(keyboard_late_page.fields[0].usage_spans, [
    { page: 7, min: 0xe0, max: 0xe7, },
  ])
  assert_eq(keyboard_late_page.fields[2].usage_spans, [
    { page: 8, min: 1, max: 5, },
  ])
  assert_eq(keyboard_late_page.fields[4].usage_spans, [
    { page: 7, min: 0, max: 0x65, },
  ])
  let report = decode(
    keyboard_late_page,
    @moonhid.Input,
    b"\x02\x00\x04\x06\x00\x00\x00\x00",
  )
  assert_eq(report.values[1].usage, Some({ page: 7, id: 0xe1, }))
  assert_eq(report.values[8].usage, Some({ page: 7, id: 4, }))
  assert_eq(report.values[9].usage, Some({ page: 7, id: 6, }))
  assert_eq(
    @moonhid.active_usages(
      keyboard_late_page,
      @moonhid.Input,
      b"\x02\x00\x04\x06\x00\x00\x00\x00",
    ),
    Ok([{ page: 7, id: 0xe1, }, { page: 7, id: 4, }, { page: 7, id: 6, }]),
  )
  let idle = match @moonhid.new_report(keyboard_late_page, @moonhid.Input, 0) {
    Ok(bytes) => bytes
    Err(error) => fail(error.code)
  }
  assert_eq(
    @moonhid.set_usages(keyboard_late_page, @moonhid.Input, idle, [
      { page: 7, id: 0xe1, },
      { page: 7, id: 4, },
      { page: 7, id: 6, },
    ]),
    Ok(b"\x02\x00\x04\x06\x00\x00\x00\x00"),
  )

  // Usage Page between short Usage Minimum and Usage Maximum binds the range.
  let split_range = compile(
    "05 08 19 01 29 05 15 00 25 01 75 01 95 05 91 02 75 08 95 06 15 00 25 65 19 00 05 07 29 65 81 00",
  )
  assert_eq(split_range.fields[1].usage_spans, [{ page: 7, min: 0, max: 0x65, }])
  assert_eq(
    @moonhid.active_usages(
      split_range,
      @moonhid.Input,
      b"\x04\x00\x00\x00\x00\x00",
    ),
    Ok([{ page: 7, id: 4, }]),
  )

  // Pop restoring Usage Page after Local usages binds trailing short usages.
  let pop_page = compile(
    "05 07 15 00 25 65 75 08 95 06 a4 05 08 19 01 29 05 15 00 25 01 75 01 95 05 91 02 19 00 29 65 b4 81 00",
  )
  assert_eq(pop_page.fields[1].usage_spans, [{ page: 7, min: 0, max: 0x65, }])
}

///|
test "late Usage Page preserves multi-page Main items, extended Usages and Delimiters" {
  // Distinct pages each followed by short Usages keep their own pages.
  let multi_page = compile(
    "05 09 09 01 05 01 09 30 15 00 25 01 75 01 95 02 81 02",
  )
  assert_eq(multi_page.fields[0].usage_spans, [
    { page: 9, min: 1, max: 1, },
    { page: 1, min: 0x30, max: 0x30, },
  ])

  // A trailing unused Usage Page concatenates onto preceding short Usages.
  let trailing = compile(
    "05 09 09 01 05 01 09 30 05 07 15 00 25 01 75 01 95 02 81 02",
  )
  assert_eq(trailing.fields[0].usage_spans, [
    { page: 7, min: 1, max: 1, },
    { page: 7, min: 0x30, max: 0x30, },
  ])

  // Extended 4-byte Usages (including explicit page 0 and extended ranges)
  // are never overwritten by a trailing Usage Page, while short Usages before
  // them still receive the trailing Usage Page.
  let extended = compile(
    "05 08 0b 04 00 00 00 09 05 1b 00 00 07 00 2b 02 00 07 00 05 07 15 00 25 01 75 01 95 05 81 02",
  )
  assert_eq(extended.fields[0].usage_spans, [
    { page: 0, min: 4, max: 4, },
    { page: 7, min: 5, max: 5, },
    { page: 7, min: 0, max: 2, },
  ])

  // Explicit Usage Page 0 after a short Usage overrides a prior non-zero page.
  let page_zero = compile("05 07 09 04 04 15 00 25 01 75 01 95 01 81 02")
  assert_eq(page_zero.fields[0].usage_spans, [{ page: 0, min: 4, max: 4, }])

  // Delimiter branches inherit a trailing Usage Page, while a page switch
  // used by an alternate branch does not overwrite the primary branch.
  let delim_trailing = compile(
    "05 08 a9 01 19 00 29 65 a9 00 a9 01 09 04 a9 00 05 07 15 00 25 65 75 08 95 01 81 00",
  )
  assert_eq(delim_trailing.fields[0].usage_spans, [
    { page: 7, min: 0, max: 0x65, },
  ])
  assert_eq(delim_trailing.fields[0].alternate_usages, [
    [{ page: 7, min: 4, max: 4, }],
  ])

  let delim_split = compile(
    "05 09 a9 01 09 01 a9 00 a9 01 05 07 09 04 a9 00 15 00 25 01 75 01 95 01 81 02",
  )
  assert_eq(delim_split.fields[0].usage_spans, [{ page: 9, min: 1, max: 1, }])
  assert_eq(delim_split.fields[0].alternate_usages, [
    [{ page: 7, min: 4, max: 4, }],
  ])
}

///|
test "Usage Maximum before Minimum and mixed extended ranges resolve with late Usage Page" {
  // Keyboard with Usage Maximum declared before Usage Minimum, including late Usage Page.
  let reversed_keyboard = compile(
    "05 01 09 06 a1 01 05 07 29 e7 19 e0 15 00 25 01 75 01 95 08 81 02 95 01 75 08 81 01 95 06 75 08 15 00 25 65 29 65 19 00 05 07 81 00 c0",
  )
  assert_eq(reversed_keyboard.fields[0].usage_spans, [
    { page: 7, min: 0xe0, max: 0xe7, },
  ])
  assert_eq(reversed_keyboard.fields[2].usage_spans, [
    { page: 7, min: 0, max: 0x65, },
  ])
  assert_eq(
    @moonhid.active_usages(
      reversed_keyboard,
      @moonhid.Input,
      b"\x02\x00\x04\x06\x00\x00\x00\x00",
    ),
    Ok([{ page: 7, id: 0xe1, }, { page: 7, id: 4, }, { page: 7, id: 6, }]),
  )

  // Mixed 4-byte extended and short endpoints resolve against a late Usage Page.
  let ext_min_late = compile(
    "05 01 1b 01 00 09 00 29 03 05 09 15 00 25 01 75 01 95 03 81 02",
  )
  assert_eq(ext_min_late.fields[0].usage_spans, [{ page: 9, min: 1, max: 3, }])
  let ext_max_late = compile(
    "05 01 19 01 2b 03 00 09 00 05 09 15 00 25 01 75 01 95 03 81 02",
  )
  assert_eq(ext_max_late.fields[0].usage_spans, [{ page: 9, min: 1, max: 3, }])
  let ext_reversed = compile(
    "05 01 2b 03 00 09 00 19 01 05 09 15 00 25 01 75 01 95 03 81 02",
  )
  assert_eq(ext_reversed.fields[0].usage_spans, [{ page: 9, min: 1, max: 3, }])

  // Mismatched pages, nested maxima, reversed IDs, or crossing Delimiter still fail.
  for
    hex in [
      "05 01 1b 01 00 09 00 29 03 15 00 25 01 75 01 95 03 81 02", "05 09 1b 01 00 09 00 29 03 05 07 15 00 25 01 75 01 95 03 81 02",
      "05 07 29 05 29 06 19 01 15 00 25 01 75 01 95 01 81 02", "05 07 29 01 19 03 15 00 25 01 75 01 95 01 81 02",
      "05 07 29 05 a9 01 19 01 a9 00 15 00 25 01 75 01 95 01 81 02", "05 07 29 05 15 00 25 01 75 01 95 01 81 02",
      "29 05",
    ] {
    let bytes = match @moonhid.parse_hex(hex) {
      Ok(bytes) => bytes
      Err(_) => fail("bad hex")
    }
    assert_true(
      @moonhid.compile_descriptor(bytes) is Err({ code: "usage_range", .. }),
    )
  }
}
