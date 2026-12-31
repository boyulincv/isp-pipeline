import numpy as np


def simulate_raw(rgb, black_level=64, white_level=1023, noise_std=2.0, seed=0):
    """把線性 RGB（0～1）變成模擬的 RGGB raw 整數讀值。"""
    # 每個像素只留一種顏色，排成 RGGB
    bayer = np.empty(rgb.shape[:2], dtype=np.float32)
    bayer[0::2, 0::2] = rgb[0::2, 0::2, 0]  # R
    bayer[0::2, 1::2] = rgb[0::2, 1::2, 1]  # G
    bayer[1::2, 0::2] = rgb[1::2, 0::2, 1]  # G
    bayer[1::2, 1::2] = rgb[1::2, 1::2, 2]  # B

    # 0～1 的亮度換成讀值，並墊上 black level 這個底座
    raw = bayer * (white_level - black_level) + black_level

    # 讀出雜訊：平均為 0 的隨機跳動，固定 seed 讓結果可重現
    rng = np.random.default_rng(seed)
    raw += rng.normal(0.0, noise_std, raw.shape)

    # 感光元件只會輸出整數，且不會超過 white level
    return np.clip(np.round(raw), 0, white_level).astype(np.uint16)
