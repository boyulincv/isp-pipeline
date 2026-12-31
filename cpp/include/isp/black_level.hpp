#pragma once

#include <cstdint>
#include <vector>

namespace isp {

// 扣掉 black level，並縮放到 [0, 1]
std::vector<float> black_level_correction(const std::vector<std::uint16_t>& raw,
                                          float black_level, float white_level);

}  // namespace isp
