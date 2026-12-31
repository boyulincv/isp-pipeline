import numpy as np
import pytest

from isp.black_level import black_level_correction
from isp.sensor import simulate_raw


def test_handout_examples():
    raw = np.array([64, 304, 1023], dtype=np.uint16)
    out = black_level_correction(raw, 64, 1023)
    np.testing.assert_allclose(out, [0.0, 240 / 959, 1.0], atol=1e-6)


def test_below_black_level_is_clipped_to_zero():
    # uint16 直接相減會繞回很大的數字，這裡確認沒有發生
    raw = np.array([0, 60], dtype=np.uint16)
    np.testing.assert_array_equal(black_level_correction(raw, 64, 1023), [0.0, 0.0])


def test_output_stays_float32():
    assert black_level_correction(np.array([100], np.uint16), 64, 1023).dtype == np.float32


def test_recovers_scene_without_noise():
    rgb = np.random.default_rng(1).random((8, 8, 3), dtype=np.float32)
    out = black_level_correction(simulate_raw(rgb, noise_std=0.0), 64, 1023)
    # 剩下的誤差只來自取整數，最多半個讀值
    assert np.abs(out[0::2, 0::2] - rgb[0::2, 0::2, 0]).max() <= 0.5 / 959 + 1e-6
    assert np.abs(out[1::2, 1::2] - rgb[1::2, 1::2, 2]).max() <= 0.5 / 959 + 1e-6


def test_rejects_invalid_levels():
    with pytest.raises(ValueError):
        black_level_correction(np.array([1], np.uint16), 64, 64)
