#include "isp/black_level.hpp"

#include <algorithm>
#include <stdexcept>

namespace isp {

std::vector<float> black_level_correction(const std::vector<std::uint16_t>& raw,
                                          float black_level, float white_level) {
    if (white_level <= black_level) {
        throw std::invalid_argument("white_level 必須大於 black_level");
    }

    const float range = white_level - black_level;
    std::vector<float> out(raw.size());

    for (std::size_t i = 0; i < raw.size(); ++i) {
        const float signal = static_cast<float>(raw[i]) - black_level;
        out[i] = std::clamp(signal / range, 0.0f, 1.0f);
    }
    return out;
}

}  // namespace isp
