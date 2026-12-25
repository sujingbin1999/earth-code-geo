# -*- coding: utf-8 -*-
"""用 Windows GDI+ 把 WMF/EMF 元文件转换为白底 PNG。
绘制到 RGB 位图（白底）后再保存，避免透明区域变黑。仅标准库 + gdiplus.dll。
"""
import os, glob, ctypes
from ctypes import wintypes

g = ctypes.WinDLL('gdiplus.dll')

class SI(ctypes.Structure):
    _fields_ = [('GdiplusVersion', wintypes.ULONG), ('DebugEventCallback', ctypes.c_void_p),
                ('SuppressBackgroundThread', wintypes.BOOL), ('SuppressExternalCodecs', wintypes.BOOL)]
class CLSID(ctypes.Structure):
    _fields_ = [('Data1', wintypes.ULONG), ('Data2', wintypes.WORD),
                ('Data3', wintypes.WORD), ('Data4', ctypes.c_ubyte * 8)]
PNG = CLSID(0x557CF400, 0x1A04, 0x11D3, (ctypes.c_ubyte * 8)(0x9A, 0x73, 0, 0, 0xF8, 0x1E, 0xF3, 0x2E))

g.GdiplusStartup.argtypes = [ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(SI), ctypes.c_void_p]
g.GdipLoadImageFromFile.argtypes = [ctypes.c_wchar_p, ctypes.POINTER(ctypes.c_void_p)]; g.GdipLoadImageFromFile.restype = ctypes.c_int
g.GdipGetImageWidth.argtypes = [ctypes.c_void_p, ctypes.POINTER(wintypes.UINT)]
g.GdipGetImageHeight.argtypes = [ctypes.c_void_p, ctypes.POINTER(wintypes.UINT)]
g.GdipCreateBitmapFromScan0.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
g.GdipGetImageGraphicsContext.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
g.GdipGraphicsClear.argtypes = [ctypes.c_void_p, wintypes.DWORD]
g.GdipDrawImage.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_float, ctypes.c_float, ctypes.c_float, ctypes.c_float]
g.GdipSaveImageToFile.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.POINTER(CLSID), ctypes.c_void_p]; g.GdipSaveImageToFile.restype = ctypes.c_int
g.GdipDisposeImage.argtypes = [ctypes.c_void_p]
g.GdipDeleteGraphics.argtypes = [ctypes.c_void_p]

PixelFormat24bppRGB = 137224
MAXW = 1400

si = SI(); si.GdiplusVersion = 1; tok = ctypes.c_ulong()
g.GdiplusStartup(ctypes.byref(tok), ctypes.byref(si), None)


def convert(src, dst):
    img = ctypes.c_void_p()
    if g.GdipLoadImageFromFile(src, ctypes.byref(img)) != 0 or not img.value:
        return False, 'load fail'
    w = wintypes.UINT(); h = wintypes.UINT()
    g.GdipGetImageWidth(img, ctypes.byref(w)); g.GdipGetImageHeight(img, ctypes.byref(h))
    ow, oh = w.value, h.value
    scale = min(1.0, MAXW / ow)
    nw = max(1, round(ow * scale)); nh = max(1, round(oh * scale))
    bmp = ctypes.c_void_p()
    g.GdipCreateBitmapFromScan0(nw, nh, 0, PixelFormat24bppRGB, None, ctypes.byref(bmp))
    gr = ctypes.c_void_p()
    g.GdipGetImageGraphicsContext(bmp, ctypes.byref(gr))
    g.GdipGraphicsClear(gr, 0xFFFFFFFF)
    g.GdipDrawImage(gr, img, 0.0, 0.0, float(nw), float(nh))
    g.GdipDeleteGraphics(gr)
    st = g.GdipSaveImageToFile(bmp, dst, ctypes.byref(PNG), None)
    g.GdipDisposeImage(bmp); g.GdipDisposeImage(img)
    return (st == 0), '%dx%d->%dx%d' % (ow, oh, nw, nh)


def main():
    root = 'public/img/exams'
    files = sorted(glob.glob(os.path.join(root, '**', '*.wmf'), recursive=True) +
                   glob.glob(os.path.join(root, '**', '*.emf'), recursive=True))
    ok = fail = 0
    for f in files:
        dst = os.path.splitext(f)[0] + '.png'
        good, info = convert(os.path.abspath(f), os.path.abspath(dst))
        size = os.path.getsize(dst) if good and os.path.exists(dst) else 0
        print(('OK  ' if good else 'FAIL'), os.path.relpath(f, root), info, '%.1fMB' % (size / 1e6))
        ok += good; fail += (not good)
    print('converted', ok, 'failed', fail)
    g.GdiplusShutdown(tok.value)


if __name__ == '__main__':
    main()
