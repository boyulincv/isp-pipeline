{
  const WL = 1023;
  const GAINS = [2, 1, 1.6];
  const MAX_SIDE = 1600;
  const HIST_MAX = 256;
  const BIN = 4;
  const $ = (id) => document.getElementById(id);
  const css = (name) => `var(--${name})`;

  let isp;            // WebAssembly 模組
  let width, height;  // raw 的大小，都是偶數
  let scene;          // 線性 RGB 依 RGGB 取樣後的單通道影像
  let truth;          // 正確答案：沒有底座和雜訊的訊號
  let raw;            // 模擬的感光元件讀值
  let unitNoise;      // 標準差為 1 的雜訊，換強度時重複使用
  let bins;
  let picked = { x: 0.56, y: 0.49 };

  // RGGB：偶數列是 R G，奇數列是 G B
  const channel = (x, y) => (y & 1) + (x & 1);

  const srgbToLinear = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
  const linearToDisplay = Uint8ClampedArray.from({ length: 4097 }, (_, i) => 255 * (i / 4096) ** (1 / 2.2));

  // 固定種子的常態分布亂數（Box-Muller），讓每次結果相同
  function makeNoise(size) {
    let s = 1;
    const random = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return Float32Array.from({ length: size }, () =>
      Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()));
  }

  function loadScene(image) {
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    width = Math.max(2, Math.floor(image.width * scale / 2) * 2);
    height = Math.max(2, Math.floor(image.height * scale / 2) * 2);
    const ctx = new OffscreenCanvas(width, height).getContext('2d');
    ctx.drawImage(image, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;

    scene = new Float32Array(width * height);
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) scene[i] = srgbToLinear[rgba[i * 4 + channel(x, y)]];
    }
    unitNoise = makeNoise(scene.length);
    for (const id of ['before', 'after']) {
      $(id).width = width / 2;
      $(id).height = height / 2;
    }
  }

  // 和 python/isp/sensor.py 相同的步驟；開啟 white balance 時，先讓 R、B 變弱，模擬偏色的光源
  function simulateRaw() {
    const trueBl = +$('trueBl').value, noise = +$('noise').value, wb = $('wb').checked;
    truth = new Float32Array(scene.length);
    raw = new Uint16Array(scene.length);
    bins = new Array(HIST_MAX / BIN).fill(0);
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) {
        truth[i] = wb ? scene[i] / GAINS[channel(x, y)] : scene[i];
        const value = truth[i] * (WL - trueBl) + trueBl + noise * unitNoise[i];
        raw[i] = Math.min(WL, Math.max(0, Math.round(value)));
        if (raw[i] < HIST_MAX) bins[Math.floor(raw[i] / BIN)]++;
      }
    }
  }

  // 呼叫 C++ 的 isp_black_level_correction
  function correct(bl) {
    const input = isp._malloc(raw.length * 2), output = isp._malloc(raw.length * 4);
    isp.HEAPU16.set(raw, input / 2);
    const status = isp._isp_black_level_correction(input, raw.length, bl, WL, output);
    // 執行時記憶體可能變大，所以呼叫完才取 HEAPF32
    const result = isp.HEAPF32.slice(output / 4, output / 4 + raw.length);
    isp._free(input);
    isp._free(output);
    if (status !== 0) throw new Error('black level 參數不合法');
    return result;
  }

  // 每 2×2 個像素合成一個 RGB 點
  function draw(id, bayer) {
    const w = width / 2, h = height / 2, gains = $('wb').checked ? GAINS : [1, 1, 1];
    const image = new ImageData(w, h);
    const show = (v) => linearToDisplay[Math.min(4096, Math.round(v * 4096))];
    for (let y = 0, o = 0; y < h; y++) {
      for (let x = 0; x < w; x++, o += 4) {
        const i = y * 2 * width + x * 2;
        image.data[o] = show(bayer[i] * gains[0]);
        image.data[o + 1] = show((bayer[i + 1] + bayer[i + width]) / 2 * gains[1]);
        image.data[o + 2] = show(bayer[i + width + 1] * gains[2]);
        image.data[o + 3] = 255;
      }
    }
    $(id).getContext('2d').putImageData(image, 0, 0);
  }

  function drawHistogram() {
    const bl = +$('bl').value, trueBl = +$('trueBl').value;
    const W = $('hist').clientWidth, H = 240, top = 44, bottom = H - 24;
    const x = (v) => v / HIST_MAX * W, peak = Math.max(...bins, 1), bw = W / bins.length;
    const bars = bins.map((n, i) => {
      const h = n / peak * (bottom - top);
      const fill = i * BIN + BIN <= bl ? css('accent') : css('bar');
      return `<rect x="${i * bw + 0.5}" y="${bottom - h}" width="${Math.max(1, bw - 1)}" height="${h}" fill="${fill}"/>`;
    });
    const line = (v, y, text, color, dash, cls) => {
      const end = x(v) > W - 130;
      return `<line x1="${x(v)}" x2="${x(v)}" y1="${y - 10}" y2="${bottom}" stroke="${color}" stroke-width="2" ${dash}/>
        <text class="${cls}" x="${x(v) + (end ? -6 : 6)}" y="${y}" ${end ? 'text-anchor="end"' : ''}>${text}</text>`;
    };
    const ticks = [0, 64, 128, 192, 255].map((v) =>
      `<text x="${x(v)}" y="${H - 6}" text-anchor="${v === 0 ? 'start' : v === 255 ? 'end' : 'middle'}">${v}</text>`);
    $('hist').setAttribute('viewBox', `0 0 ${W} ${H}`);
    $('hist').innerHTML = bars.join('') +
      `<line x1="0" x2="${W}" y1="${bottom}" y2="${bottom}" stroke="${css('line')}"/>` + ticks.join('') +
      line(trueBl, 32, `真正的 BL ${trueBl}`, css('ink'), 'stroke-dasharray="4 4"', '') +
      line(bl, 12, `你設定的 BL ${bl}`, css('accent'), '', 'set');
  }

  function showPixels(result) {
    const bl = +$('bl').value;
    const px = Math.min(width / 2 - 1, Math.floor(picked.x * width / 2)) * 2;
    const py = Math.min(height / 2 - 1, Math.floor(picked.y * height / 2)) * 2;
    $('pixels').innerHTML = [['R', 0, 0], ['G', 1, 0], ['G', 0, 1], ['B', 1, 1]].map(([name, dx, dy]) => {
      const i = (py + dy) * width + px + dx;
      const value = (raw[i] - bl) / (WL - bl);
      return `<tr><td>${name}</td><td>${raw[i]}</td>
        <td>(${raw[i]} − ${bl}) / (${WL} − ${bl}) = ${value.toFixed(3)}</td>
        <td>${result[i].toFixed(3)}</td></tr>`;
    }).join('');
  }

  function verdict(diff, wb) {
    if (diff === 0) return '剛剛好：黑色回到 0，暗部細節也保留下來。';
    if (diff < 0) return `少扣了 ${-diff}：黑色變成灰色${wb ? '，經過 white balance 後暗部偏洋紅' : ''}。`;
    return `多扣了 ${diff}：比 BL 暗的像素全部變成 0，暗部細節消失。`;
  }

  function updateResult() {
    const bl = +$('bl').value, trueBl = +$('trueBl').value;
    const result = correct(bl);
    draw('after', result);

    let error = 0, zeros = 0, min = 1;
    for (let i = 0; i < result.length; i++) {
      error += Math.abs(result[i] - truth[i]);
      if (result[i] === 0) zeros++;
      if (result[i] < min) min = result[i];
    }
    $('mae').textContent = (error / result.length).toFixed(4);
    $('zero').textContent = (zeros / result.length * 100).toFixed(1) + '%';
    $('min').textContent = min.toFixed(3);
    $('blOut').textContent = $('afterBl').textContent = bl;
    $('verdict').textContent = verdict(bl - trueBl, $('wb').checked);
    for (const button of $('presets').children) button.setAttribute('aria-pressed', +button.value === bl);
    drawHistogram();
    showPixels(result);
  }

  function updateSensor() {
    $('trueBlOut').textContent = $('trueBl').value;
    $('noiseOut').textContent = $('noise').value;
    simulateRaw();
    draw('before', correct(0));
    updateResult();
  }

  // 拖動滑桿時，每個畫面最多重算一次
  function throttled(fn) {
    let pending = false;
    return () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; fn(); });
    };
  }

  async function start() {
    isp = await createIsp();
    const image = new Image();
    image.src = 'sample.jpg';
    await image.decode();
    loadScene(image);

    $('presets').innerHTML = [0, 30, 64, 100].map((v) => `<button type="button" value="${v}">${v}</button>`).join('');
    $('presets').addEventListener('click', (e) => {
      if (e.target.value === undefined) return;
      $('bl').value = e.target.value;
      updateResult();
    });
    $('bl').addEventListener('input', throttled(updateResult));
    for (const id of ['trueBl', 'noise', 'wb']) $(id).addEventListener('input', throttled(updateSensor));
    for (const id of ['before', 'after']) {
      $(id).addEventListener('click', (e) => {
        const box = e.target.getBoundingClientRect();
        picked = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
        updateResult();
      });
    }
    $('file').addEventListener('change', async (e) => {
      if (!e.target.files[0]) return;
      try {
        loadScene(await createImageBitmap(e.target.files[0]));
        updateSensor();
      } catch {
        $('verdict').textContent = '無法讀取這個檔案，請改用 JPG 或 PNG。';
      }
    });
    $('hist').addEventListener('pointermove', (e) => {
      const box = $('hist').getBoundingClientRect();
      const ratio = Math.min(0.999, Math.max(0, (e.clientX - box.left) / box.width));
      const i = Math.floor(ratio * bins.length);
      $('tip').hidden = false;
      $('tip').style.left = Math.min(box.width - 90, Math.max(90, ratio * box.width)) + 'px';
      $('tip').textContent = `讀值 ${i * BIN}～${i * BIN + BIN - 1}：${(bins[i] / raw.length * 100).toFixed(2)}%`;
    });
    $('hist').addEventListener('pointerleave', () => { $('tip').hidden = true; });

    updateSensor();
    new ResizeObserver(drawHistogram).observe($('hist'));
  }

  start().catch((error) => {
    console.error(error);
    $('verdict').textContent = '頁面載入失敗，請重新整理或換用較新的瀏覽器。';
  });
}
