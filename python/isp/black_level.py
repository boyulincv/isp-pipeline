import numpy as np


def black_level_correction(raw, black_level, white_level):
    """扣掉 black level，並縮放到 [0, 1]。"""
    if white_level <= black_level:
        raise ValueError("white_level 必須大於 black_level")

    signal = raw.astype(np.float32) - black_level
    out = signal / (white_level - black_level)
    return np.clip(out, 0.0, 1.0)
