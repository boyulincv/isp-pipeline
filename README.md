# isp-pipeline

從 0 開始實作的 ISP（Image Signal Processing）pipeline，邊學原理邊寫程式。
每個模組先寫 Python 版，再寫 C++ 版，並比對兩者的輸出。

目前進度：重建架構中，第一個模組是 black level。

## 專案結構

- `data/`：輸入影像
- `docs/handout/`：[講義](docs/handout/README.md)，一個模組一章
- `python/`：Python 版；在這個資料夾執行 `python -m pytest` 跑測試
- `legacy/`：重寫前的 Python 版，保留作為對照，用法見 [legacy/README.md](legacy/README.md)
