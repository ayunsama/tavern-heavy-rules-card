# -*- coding: utf-8 -*-
"""
通用 PNG 角色卡双块烧录器：
  读取源码 JSON（或 bundle 产出的中间 .json.png），先写入 .tmp 临时文件（同步写入 chara 与 ccv3 两个 tEXt 块），
  强制调用 validate_card.mjs 执行 6 项门禁校验，全部通过后才原子替换成品 PNG 并导出快照 JSON。

用法：
  python pack_png.py --input card_bundle.json --base-png cover.png --out-png dist/mycard.png --out-json dist/mycard.json --validator validate_card.mjs [--gate-config gate_config.json]
"""
import argparse
import base64
import json
import os
import struct
import subprocess
import sys
import zlib


def read_chunks(path):
    with open(path, "rb") as f:
        data = f.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        sys.exit(f"[ERROR] {path} 不是合法 PNG 文件")
    chunks, pos = [], 8
    while pos < len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        ctype = data[pos + 4:pos + 8]
        cdata = data[pos + 8:pos + 8 + length]
        chunks.append([ctype, cdata])
        if ctype == b"IEND":
            break
        pos += 12 + length
    return chunks


def write_chunks(path, chunks):
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        for ctype, cdata in chunks:
            f.write(struct.pack(">I", len(cdata)))
            f.write(ctype)
            f.write(cdata)
            f.write(struct.pack(">I", zlib.crc32(ctype + cdata) & 0xFFFFFFFF))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True, help="角色卡 JSON 文件路径")
    ap.add_argument("--base-png", required=True, help="卡面底图或现有成品 PNG 路径")
    ap.add_argument("--out-png", required=True, help="输出成品 PNG 路径")
    ap.add_argument("--out-json", default="", help="可选：同步输出格式化快照 JSON")
    ap.add_argument("--validator", required=True, help="validate_card.mjs 路径")
    ap.add_argument("--gate-config", default="", help="可选：gate_config.json 路径")
    args = ap.parse_args()

    card = json.loads(open(args.input, "rb").read())
    compact_json = json.dumps(card, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    b64 = base64.b64encode(compact_json)

    chunks = read_chunks(args.base_png)
    replaced = set()
    for ch in chunks:
        if ch[0] == b"tEXt":
            kw = ch[1].split(b"\x00", 1)[0]
            if kw in (b"chara", b"ccv3"):
                ch[1] = kw + b"\x00" + b64
                replaced.add(kw)
    for kw in (b"chara", b"ccv3"):
        if kw not in replaced:
            chunks.insert(-1, [b"tEXt", kw + b"\x00" + b64])

    os.makedirs(os.path.dirname(os.path.abspath(args.out_png)), exist_ok=True)
    tmp = args.out_png + ".tmp"
    write_chunks(tmp, chunks)

    cmd = ["node", args.validator, tmp]
    if args.gate_config and os.path.exists(args.gate_config):
        cmd += ["--config", args.gate_config]
    if os.path.exists(args.out_png):
        cmd += ["--compare", args.out_png]

    ret = subprocess.run(cmd)
    if ret.returncode != 0:
        os.remove(tmp)
        sys.exit("[门禁拦截] 校验未通过，已销毁临时文件，原成品卡未被覆盖！")

    os.replace(tmp, args.out_png)
    if args.out_json:
        os.makedirs(os.path.dirname(os.path.abspath(args.out_json)), exist_ok=True)
        with open(args.out_json, "w", encoding="utf-8") as jf:
            json.dump(card, jf, ensure_ascii=False, indent=2)
    print(f"✅ 已生成成品卡 {args.out_png} ({os.path.getsize(args.out_png)} B)")


if __name__ == "__main__":
    main()
