#!/usr/bin/env bash
# 把 C++ 編譯成 WebAssembly，產生 web/isp.js（需要先安裝 Emscripten）
set -euo pipefail
cd "$(dirname "$0")/.."
em++ -std=c++17 -O3 -fexceptions -Icpp/include \
  cpp/src/black_level.cpp cpp/src/c_api.cpp -o web/isp.js \
  -sMODULARIZE -sEXPORT_NAME=createIsp -sSINGLE_FILE -sALLOW_MEMORY_GROWTH -sENVIRONMENT=web \
  -sEXPORTED_FUNCTIONS=_isp_black_level_correction,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=HEAPU16,HEAPF32
