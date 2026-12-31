// 給 Python（之後還有網頁）呼叫用的薄介面，演算法都在 isp:: 裡
#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <exception>
#include <vector>

#include "isp/black_level.hpp"

// 成功回傳 0，參數不合法回傳 1
extern "C" int isp_black_level_correction(const std::uint16_t* raw, std::size_t size,
                                          float black_level, float white_level, float* out) {
    try {
        const std::vector<std::uint16_t> input(raw, raw + size);
        const auto result = isp::black_level_correction(input, black_level, white_level);
        std::copy(result.begin(), result.end(), out);
        return 0;
    } catch (const std::exception&) {
        return 1;
    }
}
