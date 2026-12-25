# -*- coding: utf-8 -*-
"""裁剪 GDI+ 转出的 BMP（扩展名为 .png）四周空白，输出真正的 PNG。
这些文件实际是 24bpp BMP（BITMAPINFOHEADER），用纯标准库解析。
"""
import os, glob, struct, zlib

PAD = 14


def read_bmp(path):
    d = open(path, 'rb').read()
    if d[:2] != b'BM':
        return None
    off = struct.unpack_from('<I', d, 10)[0]
    hdr = struct.unpack_from('<IiiHHIIiiII', d, 14)
    hsize, w, h, planes, bpp, comp, imgsz, xppm, yppm, clr, imp = hdr
    if bpp != 24 or comp != 0:
        return None
    stride = ((w * 3 + 3) // 4) * 4
    topdown = h < 0
    hh = abs(h)
    rows = []
    for y in range(hh):
        sy = y if topdown else (hh - 1 - y)
        start = off + sy * stride
        row = d[start:start + stride]
        rows.append(row)
    return w, hh, rows


def write_png(path, w, h, rows_bgr):
    """rows_bgr: list of bytes, 每行 w*3 字节 BGR。"""
    raw = bytearray()
    for row in rows_bgr:
        raw.append(0)  # filter none
        raw.extend(row[:w * 3])
    comp = zlib.compress(bytes(raw), 9)

    def chunk(typ, data):
        return struct.pack('>I', len(data)) + typ + data + struct.pack('>I', zlib.crc32(typ + data) & 0xffffffff)

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', comp)
    png += chunk(b'IEND', b'')
    open(path, 'wb').write(png)


def trim(path):
    r = read_bmp(path)
    if not r:
        return None
    w, h, rows = r
    l, t, rr, b = w, h, -1, -1
    for y, row in enumerate(rows):
        for x in range(w):
            p = x * 3
            # BGR: 白=255,255,255；非白（任一通道 < 245）
            if row[p] < 245 or row[p + 1] < 245 or row[p + 2] < 245:
                if x < l: l = x
                if x > rr: rr = x
                if y < t: t = y
                if y > b: b = y
    if rr < 0:
        return None
    l = max(0, l - PAD); t = max(0, t - PAD)
    rr = min(w - 1, rr + PAD); b = min(h - 1, b + PAD)
    cw, ch = rr - l + 1, b - t + 1
    if cw >= w * 0.97 and ch >= h * 0.97:
        return None
    outrows = []
    for y in range(t, b + 1):
        outrows.append(rows[y][l * 3:(rr + 1) * 3])
    tmp = path + '.out.png'
    write_png(tmp, cw, ch, outrows)
    before = os.path.getsize(path); after = os.path.getsize(tmp)
    os.replace(tmp, path)
    return w, h, cw, ch, before, after


def main():
    root = 'public/img/exams'
    targets = []
    for ext in ('*.wmf', '*.emf'):
        for m in glob.glob(os.path.join(root, '**', ext), recursive=True):
            png = os.path.splitext(m)[0] + '.png'
            if os.path.exists(png):
                targets.append(png)
    n = 0
    for f in sorted(targets):
        res = trim(f)
        if res:
            n += 1
            print('TRIM', os.path.relpath(f, root), '%dx%d->%dx%d' % res[:4],
                  '%.2f->%.2fMB' % (res[4] / 1e6, res[5] / 1e6))
        else:
            print('SKIP', os.path.relpath(f, root))
    print('trimmed', n, 'of', len(targets))


if __name__ == '__main__':
    main()
