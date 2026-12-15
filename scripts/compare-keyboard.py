"""Differential offline checks. Build fixed wires without using MoonHID."""
import argparse
import json
from importlib.metadata import version
from itertools import product
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from hidtools.hid import ReportDescriptor

ROOT = Path(__file__).resolve().parent.parent
KEYBOARD = "05 01 09 06 a1 01 05 07 "
MODIFIERS = "19 e0 29 e7 15 00 25 01 75 01 95 08 81 02 "
SLOTS = "19 00 29 e7 15 00 26 e7 00 75 08 95 02 81 00 c0"
CASES = [
    # A bitmap, the two-slot overlap regression, and a numbered keyboard.
    ("bitmap", KEYBOARD + "19 04 29 0b 15 00 25 01 75 01 95 08 81 02 c0",
     -1, [bytes([mask]) for mask in range(256)]),
    ("overlap", KEYBOARD + MODIFIERS + SLOTS, -1,
     [bytes(parts) for parts in product([0, 2], [0, 4, 6, 225], [0, 4, 6, 225])]),
    ("numbered", KEYBOARD + "85 03 " + MODIFIERS + SLOTS, 3,
     [bytes([3, mask, a, b]) for mask, a, b in
      product([0, 1, 2, 128], [0, 1, 2, 3, 4, 6], [0, 4, 6])]),
]
STATUS = {1: "error_rollover", 2: "post_fail", 3: "error_undefined"}


def reference(report, wire):
    # hid-tools does layout, extraction, and Usage mapping. Derive state
    # changes below from Python sets, independent of the MoonBit tracker.
    keys, issues = set(), []
    for field in report.fields:
        if field.is_const:
            continue
        for value in field.get_values(list(wire)):
            if field.is_array:
                usage = field.usages[value - field.logical_min]
            elif value == 1:
                usage = field.usage
            else:
                continue
            if usage >> 16 != 7:
                raise AssertionError(f"Unexpected reference page: {usage}")
            key = usage & 0xffff
            if key in STATUS:
                issues.append(STATUS[key])
            elif key:
                keys.add(key)
    return (None if issues else keys), issues


def check_case(cli, tmp, name, descriptor, report_id, wires):
    parsed = ReportDescriptor.from_bytes(bytes.fromhex(descriptor))
    report = parsed.input_reports[report_id]
    expected = [reference(report, wire) for wire in wires]
    path = tmp / "descriptor.hex"
    frames = tmp / "frames.txt"
    path.write_text(descriptor, encoding="ascii")
    frames.write_text("\n".join(w.hex(" ") for w in wires), encoding="ascii")
    result = run([*cli, "replay", "--keyboard", str(path), str(frames)],
                 cwd=ROOT, capture_output=True, text=True)
    rows = [json.loads(line) for line in result.stdout.splitlines()]
    exit_code = 1 if any(issues for _, issues in expected) else 0
    if result.returncode != exit_code or len(rows) != len(wires):
        raise AssertionError(f"{name}: bad exit or frame count: {result.stderr}")
    previous = None
    for index, ((keys, issues), row) in enumerate(zip(expected, rows, strict=True)):
        current = row["keyboard"]
        state = ("unreliable" if keys is None else "baseline" if index == 0
                 else "recovered" if previous is None else "tracked")
        transitions = [[], [], []]
        if keys is not None and previous is not None:
            transitions = [sorted(keys - previous), sorted(keys & previous), sorted(previous - keys)]
        observed = [sorted(current[k]) for k in ("pressed", "held", "released")]
        if (row["line"] != index + 1 or not row["ok"]
                or current["report_id"] != max(0, report_id)
                or current["state"] != state
                or (None if current["keys"] is None else sorted(current["keys"]))
                != (None if keys is None else sorted(keys))
                or [issue["code"] for issue in current["issues"]] != issues
                or observed != transitions):
            raise AssertionError(f"{name} frame {index + 1}: expected {keys}, {issues}, {state}, {transitions}, got {current}")
        previous = keys
    return len(rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("backend", choices=["js", "native"], default="js", nargs="?")
    backend = parser.parse_args().backend
    run(["moon", "build", "src/cmd/moonhid", "--target", backend, "--release"], cwd=ROOT, check=True)
    folder = ROOT / "_build" / backend / "release/build/cmd/moonhid"
    binary, = folder.glob("*.js" if backend == "js" else "*.exe")
    cli = ["node", str(binary)] if backend == "js" else [str(binary)]
    with TemporaryDirectory(prefix="moonhid-keyboard-") as directory:
        counts = {case[0]: check_case(cli, Path(directory), *case) for case in CASES}
    print(json.dumps({"backend": backend, "hid-tools": version("hid-tools"),
                      "cases": counts, "frames": sum(counts.values())}))


if __name__ == "__main__":
    main()
