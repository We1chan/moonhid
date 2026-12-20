"""Independent reference: see THIRD_PARTY_NOTICES.md for captures and tools."""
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
    ("late-page", (ROOT / "examples/keyboard/late-page.hex").read_text(encoding="ascii"),
     3, [bytes((3, a, b)) for a, b in product(range(102), repeat=2)]),
    ("riitek", (ROOT / "examples/keyboard/riitek.hex").read_text(encoding="ascii"),
     -1, [bytes([mask, 0, key, 0, 0, 0, 0, 0]) for mask, key in product([0, 2], range(150))]),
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
    assertions = tmp / "expected.jsonl"
    assertions.write_text("\n".join(json.dumps({"active": [{"page": 7, "id": k}
        for k in sorted(keys or [])]}) for keys, _ in expected), encoding="ascii")
    result = run([*cli, "replay", "--keyboard", str(path), str(frames), "--expect", str(assertions)],
                 cwd=ROOT, capture_output=True, text=True)
    rows = result.stdout.splitlines()
    exit_code = 1 if any(issues for _, issues in expected) else 0
    if result.returncode != exit_code or len(rows) != len(wires):
        raise AssertionError(f"{name}: exit {result.returncode}/{exit_code}, "
                             f"rows {len(rows)}/{len(wires)}: {result.stderr}")
    previous = None
    if name == "late-page" and sum(keys is None for keys, _ in expected) != 603:
        raise AssertionError("Expected 603 error pairs out of 102 squared")
    for index, ((keys, issues), line) in enumerate(zip(expected, rows, strict=True)):
        row = json.loads(line)
        current = row["keyboard"]
        if name == "late-page":
            a, b = divmod(index, 102)
            usages = [v["usage"] for v in row["decoded"]["values"]]
            slots = [i for i, key in enumerate((a, b)) if key in STATUS]
            if (usages != [{"page": 7, "id": a}, {"page": 7, "id": b}]
                    or [i["element_index"] for i in current["issues"]] != slots
                    or [i["bit_offset"] for i in current["issues"]] != [8 * i for i in slots]):
                raise AssertionError(f"Bad selector or fault position for ({a}, {b})")
        state = ("unreliable" if keys is None else "baseline" if index == 0
                 else "recovered" if previous is None else "tracked")
        transitions = [[], [], []]
        if keys is not None and previous is not None:
            transitions = [sorted(keys - previous), sorted(keys & previous), sorted(previous - keys)]
        observed = [sorted(current[k]) for k in ("pressed", "held", "released")]
        if (row["line"] != index + 1 or not row["ok"]
                or row["matched"] is not (None if issues else True)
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
    extra = parser.add_mutually_exclusive_group()
    extra.add_argument("--sources", type=Path, help="local pinned upstream files, see docs/keyboard-audit.md")
    extra.add_argument("--upstream", action="store_true", help="download extra comparisons into a temporary directory")
    args = parser.parse_args()
    backend = args.backend
    run(["moon", "build", "src/cmd/moonhid", "--target", backend, "--release"], cwd=ROOT, check=True)
    folder = ROOT / "_build" / backend / "release/build/cmd/moonhid"
    binary, = folder.glob("*.js" if backend == "js" else "*.exe")
    cli = ["node", str(binary)] if backend == "js" else [str(binary)]
    with TemporaryDirectory(prefix="moonhid-keyboard-") as directory:
        cases = CASES.copy()
        if args.sources or args.upstream:
            from keyboard_sources import external_cases, fetch_sources
            if args.upstream:
                fetch_sources(Path(directory))
            cases.extend(external_cases(args.sources or Path(directory)))
        counts = {case[0]: check_case(cli, Path(directory), *case) for case in cases}
    print(json.dumps({"backend": backend, "hid-tools": version("hid-tools"),
                      "cases": counts, "frames": sum(counts.values())}))


if __name__ == "__main__":
    main()
