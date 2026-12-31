"""從 Python 呼叫 C++ 版，用來比對兩版的輸出。"""
import ctypes
import sys
from pathlib import Path

import numpy as np

_SUFFIX = ".dylib" if sys.platform == "darwin" else ".so"
LIB_PATH = Path(__file__).resolve().parents[2] / "cpp" / "build" / f"libisp{_SUFFIX}"


def black_level_correction(raw, black_level, white_level):
    fn = ctypes.CDLL(str(LIB_PATH)).isp_black_level_correction
    fn.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_float, ctypes.c_float,
                   ctypes.c_void_p]
    fn.restype = ctypes.c_int

    raw = np.ascontiguousarray(raw, dtype=np.uint16)
    out = np.empty(raw.shape, dtype=np.float32)
    if fn(raw.ctypes.data, raw.size, black_level, white_level, out.ctypes.data) != 0:
        raise ValueError("white_level 必須大於 black_level")
    return out
