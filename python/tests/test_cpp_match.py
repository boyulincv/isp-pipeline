import numpy as np
import pytest

from isp import black_level, native

pytestmark = pytest.mark.skipif(
    not native.LIB_PATH.exists(), reason="C++ 版尚未編譯，做法見 README"
)


@pytest.mark.parametrize("bl, wl", [(64, 1023), (0, 1023), (100, 900), (256, 4095)])
def test_same_output_for_every_uint16_value(bl, wl):
    raw = np.arange(65536, dtype=np.uint16).reshape(256, 256)
    np.testing.assert_array_equal(
        native.black_level_correction(raw, bl, wl),
        black_level.black_level_correction(raw, bl, wl),
    )


def test_cpp_rejects_invalid_levels():
    with pytest.raises(ValueError):
        native.black_level_correction(np.array([1], np.uint16), 64, 64)
