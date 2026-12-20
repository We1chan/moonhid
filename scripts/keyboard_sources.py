"""Optional offline comparisons with pinned third-party inputs (THIRD_PARTY_NOTICES.md).
Never execute upstream code. Only the specified report blocks and captures are used.
"""
import hashlib
import json
from urllib.request import urlopen
from pathlib import Path
import re
import zipfile


def verify(data, digest):
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Unexpected upstream data. Check the pinned input and line endings.")
    return data


def fetch_sources(directory):
    # Explicit opt-in only. The issue body is mutable; pin the selected report
    # bytes instead of redistributing a copy of the entire support post.
    raw = "https://raw.githubusercontent.com/"
    qmk_base = raw + "qmk/qmk_firmware/8c04f471f6ddb0aefb06230c090d297ef00cfdda/tmk_core/protocol/"
    urls = {
        "vusb.c": qmk_base + "vusb/vusb.c",
        "report.h": qmk_base + "report.h",
        "hid.h": raw + "zmkfirmware/zmk/603bc3c75759ae59ead26d7e772f91157833a2e8/app/include/zmk/hid.h",
        "rt-mwk01.sr": raw + "sigrokproject/sigrok-dumps/0ad13477abc959d37fc9a5acbd23901c371c9c76/"
                            "usb/hid/keyboard_mouse_combo/riitek_rt-mwk01/rt-mwk01.sr",
        "gigabyte.txt": "https://api.github.com/repos/blmhemu/opengigabyte/issues/17",
    }
    for name, url in urls.items():
        with urlopen(url, timeout=30) as response:
            data = response.read(1_000_001)
        if len(data) > 1_000_000:
            raise ValueError(f"Unexpected response size for {name}")
        if name == "gigabyte.txt":
            data = json.loads(data)["body"].encode()
        (directory / name).write_bytes(data)


def riitek(path):
    # Fixed offsets in sigrok's 24 MHz trace for the eight DATA packets
    # of the keyboard GET_DESCRIPTOR response. Check each USB data CRC.
    verify(path.read_bytes(), "d0dc6df6d304e7ff55bf6402f9da85571b74d43c793fb0ebd911993b26198ad4")
    with zipfile.ZipFile(path) as archive:
        samples = archive.read("logic-1")
    descriptor = bytearray()
    for i, start in enumerate([10245932, 10249804, 10253664, 10257552,
                               10261452, 10265285, 10269937, 10273959]):
        end = samples.index(bytes(16), start)
        last, ones, bits = 1, 0, []
        for level in samples[start + 8:end:16]:
            bit = int(level == last)
            last = level
            if ones == 6:
                if bit:
                    raise ValueError("Invalid bit stuffing")
                ones = 0
                continue
            bits.append(bit)
            ones = ones + 1 if bit else 0
        packet = bytes(sum(bits[k + j] << j for j in range(8)) for k in range(0, len(bits), 8))
        crc = 0xffff
        for byte in packet[2:]:
            crc ^= byte
            for _ in range(8):
                crc = (crc >> 1) ^ (0xa001 if crc & 1 else 0)
        if packet[:2] != bytes([0x80, 0x4b if i % 2 == 0 else 0xc3]) or crc != 0xb001:
            raise ValueError("Unexpected USB packet or CRC")
        descriptor.extend(packet[2:-2])
    fixture = Path(__file__).resolve().parents[1] / "examples/keyboard/riitek.hex"
    if descriptor != bytes.fromhex(fixture.read_text(encoding="ascii")):
        raise ValueError("Riitek fixture differs from capture")


def gigabyte(path):
    # Two deliberate function-key tests in the public hardware support issue.
    # Do not retain any timestamps, paths, account names or other reports.
    body = path.read_text(encoding="utf-8")
    header = re.search(r"^R: 75 (.*)", body, re.M)
    desc = bytes.fromhex(header[1])
    reports = re.findall(r"^E: \S+ 36 (.*)", body[header.end():], re.M)[:12]
    wires = [bytes.fromhex(r) for r in reports]
    verify(desc + b"".join(wires), "7d2849ab371b216ba635c8445bff191a2d49796ec554e82e9adeb5d89055bb04")
    if len(desc) != 75 or len(wires) != 12 or any(len(w) != 36 for w in wires):
        raise ValueError("Incomplete capture")
    return ("gigabyte-fn", desc.hex(" "), -1, wires)


def qmk(path, header):
    # Extract only the V-USB NKRO collection at the pinned revision.
    source = verify(path.read_bytes(), "5251f7bcadc55e4c1a586db56ff3d46391881ab6c70b1aff4cd83a79902fb480")
    defs = verify(header.read_bytes(), "752806dc7984431092d2b5079afa7cb04977ebea2120a70a2e534900b2105b3f")
    count = int(re.search(rb"#define NKRO_REPORT_BITS (\d+)", defs)[1]) * 8
    values = {"REPORT_ID_NKRO": 6, "NKRO_REPORT_BITS * 8": count, "NKRO_REPORT_BITS * 8 - 1": count - 1}
    block = source.decode().split("// NKRO report descriptor", 1)[1].split("#endif", 1)[0]
    tokens = [x.strip() for x in re.sub("//.*", "", block).split(",") if x.strip()]
    return bytes(values[x] if x in values else int(x, 16) for x in tokens)


def zmk(path, maximum):
    # Interpret the HID short items in just the keyboard collection, with
    # indicators off. This is not a Zephyr build or a general C preprocessor.
    source = verify(path.read_bytes(), "dd161a6631a9dad59f320389a0c146712b2c953215f4a97a8d0d64b0b3ffdee7")
    block = source.decode().split("zmk_hid_report_desc[] = {", 1)[1].split("HID_END_COLLECTION", 1)[0]
    block = re.sub(r"#if IS_ENABLED\(CONFIG_ZMK_HID_INDICATORS\).*?#endif[^\n]*", "", block, flags=re.S)
    block = block.split("#elif", 1)[0]
    tags = dict(USAGE_PAGE=5, USAGE=9, COLLECTION=0xa1, REPORT_ID=0x85, USAGE_MIN8=0x19,
                USAGE_MAX8=0x29, LOGICAL_MIN8=0x15, LOGICAL_MAX8=0x25,
                REPORT_SIZE=0x75, REPORT_COUNT=0x95, INPUT=0x81)
    values = dict(HID_USAGE_GEN_DESKTOP=1, HID_USAGE_GD_KEYBOARD=6, HID_COLLECTION_APPLICATION=1,
                  ZMK_HID_REPORT_ID_KEYBOARD=1, HID_USAGE_KEY=7, HID_USAGE_KEY_KEYBOARD_LEFTCONTROL=224,
                  HID_USAGE_KEY_KEYBOARD_RIGHT_GUI=231, ZMK_HID_KEYBOARD_NKRO_MAX_USAGE=maximum,
                  ZMK_HID_MAIN_VAL_DATA=0, ZMK_HID_MAIN_VAL_CONST=1, ZMK_HID_MAIN_VAL_VAR=2,
                  ZMK_HID_MAIN_VAL_ABS=0)
    def number(text):
        if " | " in text:
            flags = 0
            for term in text.split(" | "):
                flags |= values[term]
            return flags
        if text.endswith(" + 1"):
            return values[text[:-4]] + 1
        return values[text] if text in values else int(text, 0)

    descriptor = bytearray()
    for tag, arg in re.findall(r"^\s*HID_(\w+)\(([^()]+)\),", block, re.M):
        descriptor.extend((tags[tag], number(arg)))
    descriptor.append(0xc0)
    return bytes(descriptor)


def bitmap_case(name, desc, prefix, size):
    patterns = [0, 1, 2, 4, 8, 0, 0xff0, 1 << (size - 1), (1 << size) - 16, 0]
    wires = [prefix + mask.to_bytes(size // 8, "little") for mask in patterns]
    return name, desc.hex(" "), prefix[0], wires


def external_cases(directory):
    riitek(directory / "rt-mwk01.sr")
    yield gigabyte(directory / "gigabyte.txt")
    yield bitmap_case("qmk-vusb", qmk(directory / "vusb.c", directory / "report.h"), bytes([6, 2]), 240)
    for size in (104, 152):
        yield bitmap_case(f"zmk-{size}", zmk(directory / "hid.h", size - 1), bytes([1, 2, 0]), size)
