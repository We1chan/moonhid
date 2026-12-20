"""Read only USB keyboard layout metadata. Never reads or sends key events.
HIDAPI 0.15.0 and the Windows HID parser: see THIRD_PARTY_NOTICES.md.
Run node scripts/test-keyboard.mjs js first. Supply an absolute HIDAPI DLL path.
"""
import argparse
import ctypes as c
from ctypes import c_ushort as U, c_uint32 as D, c_int as I, c_void_p as P
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "_build/js/release/build/cmd/moonhid/moonhid.js"


class Info(c.Structure):
    pass


IP = c.POINTER(Info)
Info._fields_ = list(zip(
    "path vid pid serial version manufacturer product page usage interface next bus".split(),
    [c.c_char_p, U, U, P, U, P, P, U, U, I, IP, I], strict=True))


def bind(lib, name, result, *args):
    fn = getattr(lib, name)
    fn.argtypes, fn.restype = args, result
    return fn


def check(status):
    if status != 0x110000:
        raise ValueError(f"Windows HID status {status:#x}")


def exercise(hid, pp, desc, directory):
    # Windows includes a leading zero for reports without an ID.
    caps = (U * 32)()
    check(hid.HidP_GetCaps(pp, caps))
    length = caps[2]
    path = Path(directory)
    (path / "device.hex").write_text(desc.hex(" "), encoding="ascii")
    def run(*args):
        out = subprocess.run(["node", CLI, *args], cwd=path, capture_output=True, text=True)
        if out.returncode:
            raise ValueError(out.stderr[:240])
        return out.stdout

    layout = json.loads(run("inspect", "device.hex"))
    ids = {f["report_id"] for f in layout["layout"]["fields"] if f["kind"] == "input"}
    if len(ids) != 1:
        raise ValueError("probe requires a single Input ID per collection")
    rid, = ids
    frames = []
    expected = []
    for keys in [[], [4], [4, 6], [6], []]:
        buf = (c.c_ubyte * length)()
        buf[0] = rid
        if keys:
            used = D(len(keys))
            check(hid.HidP_SetUsages(0, 7, 0, (U * len(keys))(*keys), c.byref(used), pp, buf, length))
        out, count = (U * 256)(), D(256)
        check(hid.HidP_GetUsages(0, 7, 0, out, c.byref(count), pp, buf, length))
        if sorted(out[:count.value]) != keys:
            raise ValueError("Windows Usage mismatch")
        wire = bytes(buf) if rid else bytes(buf[1:])
        frames.append(wire.hex(" "))
        expected.append(json.dumps({"active": [{"page": 7, "id": k} for k in keys]}))
    (path / "frames.txt").write_text("\n".join(frames), encoding="ascii")
    (path / "expected.jsonl").write_text("\n".join(expected), encoding="ascii")
    replay = run("replay", "--keyboard-strict", "device.hex", "frames.txt", "--expect", "expected.jsonl")
    rows = [json.loads(row) for row in replay.splitlines()]
    if len(rows) != len(frames) or not all(row["matched"] for row in rows):
        raise ValueError("MoonHID replay mismatch")
    if [sorted(row["keyboard"]["keys"]) for row in rows] != [[], [4], [4, 6], [6], []]:
        raise ValueError("MoonHID tracker mismatch")
    return dict(id=rid, wire_bytes=len(bytes.fromhex(frames[0])), matched=len(rows))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dll", type=Path)
    args = parser.parse_args()
    api = c.CDLL(str(args.dll.resolve(strict=True)))
    kernel, hid = c.WinDLL("kernel32"), c.WinDLL("hid")
    open_meta = bind(kernel, "CreateFileW", P, c.c_wchar_p, D, D, P, D, D, P)
    bind(kernel, "CloseHandle", I, P)
    bind(hid, "HidD_GetPreparsedData", c.c_ubyte, P, c.POINTER(P))
    bind(hid, "HidD_FreePreparsedData", c.c_ubyte, P)
    bind(hid, "HidP_GetCaps", D, P, P)
    for name in ["HidP_SetUsages", "HidP_GetUsages"]:
        bind(hid, name, D, I, U, U, P, P, P, P, D)
    bind(api, "hid_open_path", P, c.c_char_p)
    bind(api, "hid_close", None, P)
    bind(api, "hid_get_report_descriptor", I, P, P, c.c_size_t)
    bind(api, "hid_free_enumeration", None, IP)
    results = []
    ptr = root = bind(api, "hid_enumerate", IP, U, U)(0, 0)
    try:
        while ptr:
            info = ptr.contents
            ptr = info.next
            if (info.bus, info.page, info.usage) != (1, 1, 6):
                continue
            handle = open_meta(info.path.decode(), 0, 3, None, 3, 0, None)
            pp = P()
            try:
                if handle == P(-1).value or not hid.HidD_GetPreparsedData(handle, c.byref(pp)):
                    raise ValueError("metadata unavailable")
                device = api.hid_open_path(info.path)
                if not device:
                    raise ValueError("HIDAPI layout unavailable")
                try:
                    raw = c.create_string_buffer(4096)
                    size = api.hid_get_report_descriptor(device, raw, len(raw))
                    if size <= 0 or size == len(raw):
                        raise ValueError("invalid descriptor size")
                finally:
                    api.hid_close(device)
                with TemporaryDirectory(prefix="moonhid-caps-") as directory:
                    result = exercise(hid, pp, raw.raw[:size], directory)
                results.append(dict(descriptor_bytes=size, **result))
            except ValueError as error:
                results.append({"error": str(error)})
            finally:
                if pp:
                    hid.HidD_FreePreparsedData(pp)
                if handle != P(-1).value:
                    kernel.CloseHandle(handle)
    finally:
        api.hid_free_enumeration(root)
    print(json.dumps({"source": "Windows USB keyboard collections, in-memory reports only",
                      "collections": results}, indent=2))
    if not results or any("error" in entry for entry in results):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
