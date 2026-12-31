# 01 Black level

> **一句話重點**：感光元件的「黑」不是 0，要先扣掉這個底座，後面的乘法運算才會正確。

## 1. 全黑的畫面，讀值為什麼不是 0？

感光元件把光轉成數字。就算蓋上鏡頭蓋，讀到的也不是 0，例如 10-bit 感光元件常見約 64。原因有兩個：

- **刻意加的底座（pedestal）**：讀出電路有雜訊，會讓數值上下跳動。如果黑就是 0，往下跳的部分會被截掉。墊高一段，雜訊才能完整保留。
- **暗電流（dark current）**：沒有光時，熱也會產生少量電子。溫度越高、曝光越久就越多。

這個「黑的讀值」就是 black level。可以想成秤重時的碗：要先扣掉碗重，才是食物的重量。

## 2. 公式

$$
out = \frac{raw - BL}{WL - BL}
$$

- $BL$：black level，全黑時的讀值
- $WL$：white level，最大讀值

減法把黑歸零，除法把範圍縮放到 0～1。以 $BL = 64$、$WL = 1023$ 為例：

| raw | 計算 | out |
|---|---|---|
| 64 | 0 / 959 | 0 |
| 304 | 240 / 959 | 約 0.25 |
| 1023 | 959 / 959 | 1 |

如果雜訊讓 raw 低於 64，結果會是負數。第一版先截成 0，做到 denoise 時再談這樣做的代價。

### 問答：做完之後，值域一定在 [0, 1] 嗎？

在這個專案的版本裡會，但要靠三個動作合起來才成立（$BL = 64$、$WL = 1023$）：

| 做到哪裡 | 值域 |
|---|---|
| 只減 BL | -64～959 |
| 再除以 (WL - BL) | 約 -0.067～1 |
| 再把負數截成 0 | 0～1 |

- **下限**：雜訊會讓 raw 低於 BL，減完可能是負數，要截掉才會是 0。
- **上限**：raw 最大就是 WL，所以剛好是 1。如果 WL 設得比實際最大值低，就會超過 1，因此上限也一起截。
- **縮放到 0～1 是選擇，不是必要**：black level correction 的核心只有減法，很多硬體 ISP 會維持整數。這裡用 0～1，是因為後面的公式比較好寫，也不受 bit 數影響。
- **之後可能再超出 1**：例如 white balance 把 0.7 乘以 2 會得到 1.4，亮部的處理留到那一章。

## 3. 為什麼要最先做？

後面的 white balance 是乘法，沒扣掉的底座會跟著被放大。假設一塊灰色的真實訊號是 R=100、G=200、B=125，增益是 2、1、1.6：

| | R | G | B | 結果 |
|---|---|---|---|---|
| 先扣 BL | 100×2 = 200 | 200×1 = 200 | 125×1.6 = 200 | 正確的灰 |
| 沒扣 BL | 164×2 = 328 | 264×1 = 264 | 189×1.6 ≈ 302 | R、B 偏高，偏洋紅 |

越暗的地方，底座佔的比例越高，偏色就越明顯。

## 4. 在這個專案裡

輸入是一般圖片，沒有底座。所以先模擬感光元件，加上 BL 和少量雜訊，再用這個模組扣掉。這樣就有正確答案可以比對。

## 5. Python 逐行講解

程式：[`python/isp/black_level.py`](../../python/isp/black_level.py)

```python
def black_level_correction(raw, black_level, white_level):
    """扣掉 black level，並縮放到 [0, 1]。"""
    if white_level <= black_level:
        raise ValueError("white_level 必須大於 black_level")

    signal = raw.astype(np.float32) - black_level
    out = signal / (white_level - black_level)
    return np.clip(out, 0.0, 1.0)
```

- **`def ...`**：輸入 raw 陣列，以及 BL、WL 兩個數字。
- **`if white_level <= black_level`**：兩者相等時分母是 0，WL 較小時結果正負顛倒，所以直接報錯。
- **`raw.astype(np.float32) - black_level`**：公式的分子。raw 是 `uint16`，只能存 0～65535，直接算 60 - 64 會得到 65532，暗部雜訊就變成極大的數字。先轉成 `float32` 才能得到 -4。
- **`signal / (white_level - black_level)`**：公式的除法。NumPy 會一次對整張圖的每個像素計算，不用寫迴圈。
- **`np.clip(out, 0.0, 1.0)`**：小於 0 變成 0，大於 1 變成 1。

### 模擬感光元件

程式：[`python/isp/sensor.py`](../../python/isp/sensor.py)。它做的事和 black level correction 相反，用來產生測試用的 raw：

1. 每個像素只留一種顏色，排成 RGGB。`0::2` 是第 0、2、4… 列（或行），`1::2` 是第 1、3、5…。
2. 乘上 `(WL - BL)` 再加 `BL`，也就是把公式倒過來算。
3. 加上平均為 0 的隨機雜訊。`seed` 固定，每次結果才會一樣。
4. 四捨五入成整數，並限制在 0～WL。

### 用範例圖實測

真正的 BL 是 64，改變程式裡設定的 BL，和沒有雜訊的正確答案比較：

| 設定的 BL | 平均誤差 | 變成 0 的像素 |
|---|---|---|
| 0（等於沒扣） | 0.0492 | 0% |
| 30 | 0.0270 | 0% |
| **64** | **0.0016** | 4.3% |
| 100 | 0.0237 | 25.6% |

設對時誤差最小，剩下的來自雜訊和取整數。

## 6. C++ 逐行講解

### 標頭檔：告訴別人有什麼可以用

程式：[`cpp/include/isp/black_level.hpp`](../../cpp/include/isp/black_level.hpp)

```cpp
#pragma once

#include <cstdint>
#include <vector>

namespace isp {
std::vector<float> black_level_correction(const std::vector<std::uint16_t>& raw,
                                          float black_level, float white_level);
}
```

- **`#pragma once`**：同一個標頭檔被引用很多次時，只讀一次，避免重複定義。
- **`#include`**：`<cstdint>` 提供 `std::uint16_t`，`<vector>` 提供 `std::vector`。
- **`namespace isp`**：把名稱收在 `isp::` 底下，避免和別的函式庫撞名。
- **`std::vector<float>`**：可變長度的陣列，這裡是回傳值的型別。C++ 的型別要寫明，Python 則是執行時才決定。
- **`const std::vector<std::uint16_t>& raw`**：`&` 表示直接看原本的資料，不複製整張圖；`const` 保證函式不會改到它。

### 實作檔：真正的計算

程式：[`cpp/src/black_level.cpp`](../../cpp/src/black_level.cpp)

```cpp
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
```

- **`throw std::invalid_argument`**：等於 Python 的 `raise ValueError`。
- **`const float range`**：分母每個像素都一樣，所以在迴圈外先算好一次。
- **`std::vector<float> out(raw.size())`**：準備一個和輸入一樣長的陣列放結果。
- **`for (...)`**：從第 0 個像素走到最後一個。Python 版看不到迴圈，是因為 NumPy 在內部做掉了。`std::size_t` 是用來表示大小和索引的無號整數。
- **`static_cast<float>(raw[i])`**：明確地把 `uint16` 轉成 `float`，對應 Python 的 `astype(np.float32)`。
- **`std::clamp(x, 0.0f, 1.0f)`**：對應 `np.clip`。`0.0f` 的 `f` 表示 `float`；少了它會是 `double`，三個參數型別不同就無法編譯。
- **`return out`**：編譯器會避免複製，直接把整個陣列交出去。

### 兩版比對

[`cpp/src/c_api.cpp`](../../cpp/src/c_api.cpp) 是一層薄薄的介面，讓 Python 能呼叫 C++，之後網頁也會用到。[`test_cpp_match.py`](../../python/tests/test_cpp_match.py) 把 0～65535 每一種讀值，搭配 4 組 BL、WL 都算過一遍，兩版輸出完全相同。

## 7. 練習

可以在[互動頁面](https://boyulincv.github.io/isp-pipeline/)拖動 BL 的滑桿，親眼看到下面兩題的結果。

1. BL 真正是 64，如果設成 100，畫面暗部會怎樣？
2. 如果設成 30，暗部經過 white balance 後會怎樣？

**解答**

1. 讀值 64～100 之間原本有內容，扣掉 100 後全部變成 0，暗部細節糊成一片黑。實測有 25.6% 的像素變成 0。
2. 還剩 34 的底座沒扣掉，黑色會變成灰色。再乘上增益 2、1、1.6，R、G、B 變成 68、34、54，暗部偏洋紅。
