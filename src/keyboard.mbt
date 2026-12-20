///|
/// A condition on a decoded Keyboard/Keypad field. Offsets exclude the ID.
pub struct KeyboardIssue {
  code : String
  field_index : Int32
  element_index : Int32
  bit_offset : Int32
  value : Int64
  usage : Usage?
  blocking : Bool
}

///|
/// Key IDs are from page 7. Only "tracked" frames have transitions.
/// On "unreliable" frames the key set is unknown, even if some slots decoded.
pub struct KeyboardFrame {
  report : DecodedReport
  state : String
  keys : Array[Int32]?
  pressed : Array[Int32]
  held : Array[Int32]
  released : Array[Int32]
  issues : Array[KeyboardIssue]
}

///|
/// Separate history for each Input report ID. Create one per device stream.
pub struct KeyboardTracker {
  priv layout : Layout
  priv strict : Bool
  priv previous : Map[Int32, Array[Int32]?]
}

///|
/// In strict mode out-of-range Array selectors and unmapped values block
/// key assertions. Explicit Null and mapped Usage 0 always mean empty.
pub fn KeyboardTracker::new(
  layout : Layout,
  strict~ : Bool = false,
) -> KeyboardTracker {
  { layout, strict, previous: Map([]), }
}

///|
/// Discard all baselines, for example after a disconnect or malformed HEX.
pub fn KeyboardTracker::reset(self : KeyboardTracker) -> Unit {
  self.previous.clear()
}

///|
/// USB-IF HID Usage Tables 1.5, Keyboard/Keypad page, IDs 1..3.
/// Classify the resolved Usage, never the raw selector or slot number.
fn keyboard_error(id : Int32) -> String? {
  match id {
    1 => Some("error_rollover")
    2 => Some("post_fail")
    3 => Some("error_undefined")
    _ => None
  }
}

///|
// A trailing Usage outside the Variable count or the Array selector range
// has no representation in this report. Walk spans without expanding them.
fn keyboard_field(field : Field) -> Bool {
  let mut remaining = if (field.flags & 2) == 0 {
    field.logical_max - field.logical_min + 1L
  } else if is_switch(field) {
    field.count.to_int64()
  } else {
    return false
  }
  for span in field.usage_spans {
    if remaining <= 0L {
      return false
    }
    if span.page == 7 {
      return true
    }
    remaining = remaining - (span.max - span.min + 1).to_int64()
  }
  false
}

///|
/// Decode one complete Input wire report. A transport error invalidates all
/// baselines. A keyboard error breaks continuity only for this report ID.
pub fn KeyboardTracker::inspect(
  self : KeyboardTracker,
  wire : Bytes,
) -> Result[KeyboardFrame, Diagnostic] {
  let report = match decode_report(self.layout, Input, wire) {
    Ok(report) => report
    Err(error) => {
      self.reset()
      return Err(error)
    }
  }
  let id = report.report_id
  let fields = self.layout.fields
  let mut last_field = -1
  let mut keyboard = false
  let mut found = false
  let mut blocked = false
  let keys : Array[Int32] = []
  let seen : Map[Int32, Bool] = Map([])
  let issues : Array[KeyboardIssue] = []
  for value in report.values {
    if value.field_index != last_field {
      last_field = value.field_index
      let field = fields[last_field]
      keyboard = keyboard_field(field)
      found = found || keyboard
    }
    if !keyboard || value.is_null {
      continue
    }
    if value.usage is Some(u) && u.page != 7 {
      continue
    }
    let mut code : String? = None
    let mut blocking = true
    if !value.in_logical_range {
      code = Some("out_of_range")
      // HID 1.11 §6.2.2.5 permits an out-of-range Array slot as empty.
      blocking = self.strict || !value.is_array
    } else if value.is_array || value.value == 1L {
      match value.usage {
        None => {
          code = Some("unmapped_selector")
          blocking = self.strict
        }
        Some(u) if u.id != 0 => {
          code = keyboard_error(u.id)
          if code is None && !seen.contains(u.id) {
            seen[u.id] = true
            keys.push(u.id)
          }
        }
        _ => ()
      }
    }
    if code is Some(code) {
      blocked = blocked || blocking
      issues.push({
        code,
        field_index: value.field_index,
        element_index: value.element_index,
        bit_offset: value.bit_offset,
        value: value.value,
        usage: value.usage,
        blocking,
      })
    }
  }
  if !found {
    return Err(
      diagnostic(
        0, "not_keyboard", "No keyboard Array or 0..1 switch in this Input report",
      ),
    )
  }
  let pressed : Array[Int32] = []
  let held : Array[Int32] = []
  let released : Array[Int32] = []
  let state = if blocked {
    self.previous[id] = None
    "unreliable"
  } else {
    let prior = self.previous.get(id)
    self.previous[id] = Some(keys.copy())
    match prior {
      None => "baseline"
      Some(None) => "recovered"
      Some(Some(previous)) => {
        let old : Map[Int32, Bool] = Map([])
        for key in previous {
          old[key] = true
          if !seen.contains(key) {
            released.push(key)
          }
        }
        for key in keys {
          if old.contains(key) {
            held.push(key)
          } else {
            pressed.push(key)
          }
        }
        "tracked"
      }
    }
  }
  Ok({
    report,
    state,
    keys: if blocked {
      None
    } else {
      Some(keys)
    },
    pressed,
    held,
    released,
    issues,
  })
}

///|
/// Keyboard part of a replay row. A null key set must not be compared to [].
pub fn KeyboardFrame::to_json(self : KeyboardFrame) -> Json {
  {
    "report_id": Json(self.report.report_id),
    "state": Json(self.state),
    "keys": match self.keys {
      None => Json::null()
      Some(keys) => Json::array(keys.map(key => Json(key)))
    },
    "pressed": Json::array(self.pressed.map(key => Json(key))),
    "held": Json::array(self.held.map(key => Json(key))),
    "released": Json::array(self.released.map(key => Json(key))),
    "issues": Json::array(
      self.issues.map(issue => {
        "code": Json(issue.code),
        "field_index": Json(issue.field_index),
        "element_index": Json(issue.element_index),
        "bit_offset": Json(issue.bit_offset),
        "value": number64(issue.value),
        "usage": usage_json(issue.usage),
        "blocking": Json(issue.blocking),
      }),
    ),
  }
}
