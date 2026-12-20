///|
// A three-step fixture asks for all released, A+C together, then all released.
// Reject bad data even if the next report re-establishes a clean baseline.
fn check_cycle(descriptor : String, frames : Array[Bytes]) -> String {
  let raw = match @hid.parse_hex(descriptor) {
    Ok(bytes) => bytes
    Err(e) => return e.code
  }
  let layout = match @hid.compile_descriptor(raw) {
    Ok(layout) => layout
    Err(e) => return e.code
  }
  if frames.length() != 3 {
    return "incomplete"
  }
  let tracker = @hid.KeyboardTracker::new(layout, strict=true)
  for i, wire in frames {
    let frame = match tracker.inspect(wire) {
      Ok(frame) => frame
      Err(e) => return e.code
    }
    if frame.report.report_id != 3 {
      return "wrong_report"
    }
    guard frame.keys is Some(keys) else { return frame.issues[0].code }
    if i == 1 {
      if !keys.contains(4) {
        return "missing_A"
      }
      if !keys.contains(6) {
        return "missing_C"
      }
      if keys.length() != 2 {
        return "extra_key"
      }
    } else if !keys.is_empty() {
      return "not_released"
    }
  }
  "pass"
}

///|
let descriptor : String = "05 01 09 06 a1 01 85 03 05 07 19 00 29 65 15 00 25 65 75 08 95 03 81 00 c0"

///|
let idle : Bytes = b"\x03\x00\x00\x00"

///|
fn cycle(chord : Bytes) -> String {
  check_cycle(descriptor, [idle, chord, idle])
}

///|
fn main {
  println(cycle(b"\x03\x04\x06\x00"))
  println(cycle(b"\x03\x04\x00\x00"))
  println(cycle(b"\x03\x01\x01\x01"))
}
