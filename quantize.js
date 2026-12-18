// Local RGBA → row-major palette indices and chart samples for review.
(() => {
  'use strict';

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const linear = Float64Array.from({ length: 256 }, (_, i) => {
    const s = i / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });

  // Oklab makes a Euclidean nearest-neighbour search practical at interactive sizes.
  function lab(r, g, b) {
    r = linear[r]; g = linear[g]; b = linear[b];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    ];
  }

  function dist(a, b) {
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  }

  function nearest(c, colors) {
    let best = 0, error = Infinity;
    for (let i = 0; i < colors.length; i++) {
      const e = dist(c, colors[i]);
      if (e < error) {
        best = i;
        error = e;
        if (e === 0) break;
      }
    }
    return best;
  }

  function isFlat({ width, height, data }) {
    const n = width * height;
    const step = Math.max(1, Math.floor(n / 2048));
    let flat = 0, total = 0;
    for (let p = 0; p < n - 1; p += step) {
      const i = p * 4;
      if (data[i+3] < 128 || data[i+7] < 128) continue;
      total++;
      if (Math.abs(data[i] - data[i+4]) + Math.abs(data[i+1] - data[i+5])
          + Math.abs(data[i+2] - data[i+6]) <= 4) flat++;
    }
    return flat >= total * 0.55;
  }

  // Detect a consistent matte around the perimeter, then only erase pixels
  // reachable from the outside. Enclosed regions of the same color survive.
  function background({ width: w, height: h, data }) {
    const border = [];
    for (let x = 0; x < w; x++) border.push(x, x + (h - 1) * w);
    for (let y = 1; y < h - 1; y++) border.push(y * w, (y + 1) * w - 1);
    const counts = new Uint32Array(4096);
    let max = 0, sample = 0, clear = 0;
    for (const p of border) {
      const i = p * 4;
      if (data[i+3] < 96) { clear++; continue; }
      const key = ((data[i] >> 4) << 8) | ((data[i+1] >> 4) << 4) | (data[i+2] >> 4);
      if (++counts[key] > max) { max = counts[key]; sample = i; }
    }
    if (clear > border.length * 0.5 || !max) return null;
    const r = data[sample], g = data[sample+1], b = data[sample+2];
    const matches = i => (data[i] - r) ** 2 + (data[i+1] - g) ** 2 + (data[i+2] - b) ** 2 <= 38 ** 2;
    if (border.filter(p => data[4*p+3] >= 96 && matches(4*p)).length < border.length * 0.35) return null;

    const mask = new Uint8Array(w * h);
    const queue = new Uint32Array(w * h);
    let tail = 0;
    function visit(p) {
      if (mask[p] || (data[4*p+3] >= 96 && !matches(4*p))) return;
      mask[p] = 1;
      queue[tail++] = p;
    }
    for (const p of border) visit(p);
    for (let head = 0; head < tail; head++) {
      const p = queue[head];
      if (p % w) visit(p - 1);
      if (p % w !== w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p + w < mask.length) visit(p + w);
    }
    return mask;
  }

  // A chart must be cropped to the outer grid, with its exact column/row count.
  // Sample a ring inside each cell. Keeping clear of both the borders and the
  // center avoids most grid lines and printed codes, without trying to OCR them.
  function readGrid({ width, height, data }, cols, rows, blankHex, inspect=false) {
    const blank = /^#[0-9a-f]{6}$/i.test(blankHex) ? blankHex.slice(1).match(/../g).map(x=>parseInt(x,16)) : null;
    const mixed = inspect ? new Uint8Array(cols*rows) : null;
    const dx = width / cols, dy = height / rows;
    const coords = [0.16, 0.22, 0.36, 0.5, 0.64, 0.78, 0.84];
    function offsets(size) {
      const margin = Math.min(size / 2, 1.1);
      return coords.map(t => clamp(t * size, margin, size - margin));
    }
    const xs = offsets(dx), ys = offsets(dy);
    const points = [];
    for (let j = 0; j < ys.length; j++) for (let i = 0; i < xs.length; i++) {
      if (Math.abs(i - 3) >= 2 || Math.abs(j - 3) >= 2) points.push([xs[i], ys[j]]);
    }
    const bytes = new Uint8ClampedArray(cols * rows * 4);
    const r = new Uint8Array(points.length), g = r.slice(), b = r.slice();
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let n = 0;
      for (const [sx, sy] of points) {
        const pos = 4 * (Math.floor(y * dy + sy) * width + Math.floor(x * dx + sx));
        if (data[pos+3] < 128) continue;
        r[n] = data[pos]; g[n] = data[pos+1]; b[n] = data[pos+2];
        n++;
      }
      if (n < points.length / 2) continue;
      const dst = 4 * (y * cols + x);
      bytes[dst] = r.subarray(0, n).sort()[n >> 1];
      bytes[dst+1] = g.subarray(0, n).sort()[n >> 1];
      bytes[dst+2] = b.subarray(0, n).sort()[n >> 1];
      if (mixed) {
        // Use the four corners here. Text inside the cell frequently crosses
        // the middle of the sample ring even when alignment is perfect.
        let outliers=0;
        for(const j of [0,1,5,6])for(const i of [0,1,5,6]){
          const p=4*(Math.floor(y*dy+ys[j])*width+Math.floor(x*dx+xs[i]));
          if(data[p+3]<128||[0,1,2].some(k=>Math.abs(data[p+k]-bytes[dst+k])>30))outliers++;
        }
        if(outliers>=4)mixed[dst/4]=1;
      }
      // Only erase uniform cells matching the chosen paper. A printed code
      // inside a same-coloured cell is evidence that a bead belongs there.
      if (blank && blank.every((v,i)=>Math.abs(v-bytes[dst+i])<=2)) {
        let ink=false;
        for (let j=2; j<=8 && !ink; j++) for (let i=2; i<=8; i++) {
          const pos=4*(Math.floor((y+j/10)*dy)*width+Math.floor((x+i/10)*dx));
          if (blank.some((v,k)=>Math.abs(v-data[pos+k])>28)) { ink=true; break; }
        }
        if (!ink) continue;
      }
      bytes[dst+3] = 255;
    }
    return { data: bytes, width: cols, height: rows, mixed };
  }
  globalThis.readBeadGrid=readGrid;

  function sampleImage(image, cols, rows, opts) {
    if (opts.mode === 'grid') image = readGrid(image, cols, rows, opts.blankHex);
    const { width: w, height: h, data } = image;
    const dx = w / cols, dy = h / rows;
    const pixel = opts.mode === 'pixel' || (w === cols && h === rows);
    const art = !pixel && (opts.mode === 'art' || (opts.mode === 'auto' && isFlat(image)));
    const mask = opts.removeBg ? background(image) : null;
    const gain = 2 ** (clamp(+opts.contrast || 0, -50, 50) / 50);
    const offset = 127.5 * (1 - gain) + clamp(+opts.brightness || 0, -50, 50) * 2.55;
    const tone = n => clamp(Math.round(n * gain + offset), 0, 255);
    const cells = new Array(cols * rows).fill(null);
    const bins = new Float64Array(512 * 4), active = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const idx = x + y * cols;
      if (pixel) {
        const p = Math.floor((y + 0.5) * dy) * w + Math.floor((x + 0.5) * dx);
        const i = 4 * p;
        if (!mask?.[p] && data[i+3] >= 128) cells[idx] = lab(tone(data[i]), tone(data[i+1]), tone(data[i+2]));
        continue;
      }

      // Integrate fractional pixel coverage and alpha. Ignore RGB hidden under transparency.
      const x0 = x * dx, x1 = Math.min(w, (x + 1) * dx);
      const y0 = y * dy, y1 = Math.min(h, (y + 1) * dy);
      let sum = 0, r = 0, g = 0, b = 0;
      for (let j = Math.floor(y0); j < y1; j++) {
        const overlapY = Math.min(j + 1, y1) - Math.max(j, y0);
        for (let k = Math.floor(x0); k < x1; k++) {
          const p = j * w + k, i = p * 4;
          if (mask?.[p] || !data[i+3]) continue;
          const a = overlapY * (Math.min(k + 1, x1) - Math.max(k, x0)) * data[i+3];
          sum += a;
          r += a * data[i]; g += a * data[i+1]; b += a * data[i+2];
          if (art) {
            const bin = ((data[i] >> 5) * 64 + (data[i+1] >> 5) * 8 + (data[i+2] >> 5)) * 4;
            if (!bins[bin]) active.push(bin);
            bins[bin] += a;
            bins[bin+1] += a * data[i]; bins[bin+2] += a * data[i+1]; bins[bin+3] += a * data[i+2];
          }
        }
      }
      if (art) {
        // Give dark ink a modest advantage over paper when both occupy a cell.
        let best = 0, mass = 0, red, green, blue;
        for (const t of active) {
          const weight = bins[t];
          const score = 2.6 * weight - 1.6 * (0.21 * bins[t+1] + 0.72 * bins[t+2] + 0.07 * bins[t+3]) / 255;
          if (score > best) {
            best = score; mass = weight;
            red = bins[t+1]; green = bins[t+2]; blue = bins[t+3];
          }
          bins[t] = bins[t+1] = bins[t+2] = bins[t+3] = 0;
        }
        active.length = 0;
        if (mass && mass >= 0.25 * sum) {
          r = red * sum / mass; g = green * sum / mass; b = blue * sum / mass;
        }
      }
      if (sum >= dx * dy * (art ? 85 : 127.5)) cells[idx] = lab(tone(r / sum), tone(g / sum), tone(b / sum));
    }
    return cells;
  }

  // Cluster occupied palette entries instead of every source pixel. The sublinear
  // weights give small, distinctive accents a chance alongside large flat areas.
  function limitColors(cells, palette, limit, codeMatches) {
    const counts = new Uint32Array(palette.length);
    // Use verified positions from the same grid before reducing the palette.
    const labels = codeMatches?.length ? new Map(codeMatches) : null;
    const indices = cells.map((c, i) => {
      if (!c) return -1;
      const id = labels?.get(i) ?? nearest(c, palette);
      if (labels?.has(i)) cells[i] = palette[id];
      counts[id]++;
      return id;
    });
    const ids = palette.map((_, i) => i).filter(i => counts[i]);
    if (ids.length <= limit) return indices;
    const weights = counts.map(n => Math.round(100 * n ** 0.7));
    const chosen = [], errors = new Float64Array(palette.length).fill(Infinity);
    let next = ids.reduce((a, b) => counts[b] > counts[a] ? b : a);
    while (chosen.length < limit) {
      const center = palette[next];
      chosen.push(next);
      let best = 0;
      for (const i of ids) {
        errors[i] = Math.min(errors[i], dist(palette[i], center));
        const score = weights[i] * errors[i];
        if (score > best) { best = score; next = i; }
      }
      if (!best) break;
    }
    // Lloyd updates constrained to real bead colors. Avoid collapsing distinct centers.
    for (let pass = 0; pass < 5; pass++) {
      const centers = chosen.map(i => palette[i]);
      const sums = chosen.map(() => [0, 0, 0, 0]);
      for (const i of ids) {
        const sum = sums[nearest(palette[i], centers)], weight = weights[i];
        for (let j = 0; j < 3; j++) sum[j] += weight * palette[i][j];
        sum[3] += weight;
      }
      let changed = false;
      for (let j = 0; j < sums.length; j++) {
        const [l, a, b, n] = sums[j];
        if (!n) continue;
        const id = nearest([l/n, a/n, b/n], palette);
        if (!chosen.includes(id)) { chosen[j] = id; changed = true; }
      }
      if (!changed) break;
    }
    const reduced = chosen.map(i => palette[i]);
    return cells.map(c => c ? chosen[nearest(c, reduced)] : -1);
  }

  function clean(grid, cols, rows, palette, amount) {
    if (amount <= 0) return grid;
    const threshold = 12 - Math.floor(6 * amount / 100);
    const tolerance = (0.035 + 1.2 * (amount / 100) ** 1.6) ** 2;
    const result = grid.slice(), votes = new Uint8Array(palette.length), used = [];
    for (let p = 0; p < grid.length; p++) {
      const id = grid[p];
      if (id < 0) continue;
      const x = p % cols, y = Math.floor(p / cols);
      let best = id, score = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        if ((!i && !j) || x+i < 0 || x+i >= cols || y+j < 0 || y+j >= rows) continue;
        const c = grid[p + j * cols + i];
        if (c < 0) continue;
        if (!votes[c]) used.push(c);
        votes[c] += i && j ? 1 : 2;
        if (votes[c] > score) { score = votes[c]; best = c; }
      }
      // Preserve continuous one-bead lines and never paint over transparent cells.
      if (!votes[id] && score >= threshold && dist(palette[id], palette[best]) <= tolerance) result[p] = best;
      for (const c of used) votes[c] = 0;
      used.length = 0;
    }
    return result;
  }

  globalThis.quantizeBeads = function quantizeBeads(imageData, cols, rows, palette, options = {}, codeMatches) {
    const { width, height, data } = imageData;
    if (![cols, rows, width, height].every(n => Number.isSafeInteger(n) && n > 0)
        || data?.length !== width * height * 4) throw new RangeError('图像或图纸尺寸无效');
    if (!Array.isArray(palette) || !palette.length) throw new RangeError('色卡为空');
    const colors = palette.map(({ hex }) => {
      if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new TypeError('色卡应使用 #RRGGBB 格式');
      const rgb = parseInt(hex.slice(1), 16);
      return lab(rgb >> 16, (rgb >> 8) & 255, rgb & 255);
    });
    const opts = { mode: 'auto', ...options };
    const limit = clamp(Math.round(+opts.limit || colors.length), 1, colors.length);
    const cells = sampleImage(imageData, cols, rows, opts);
    return clean(limitColors(cells, colors, limit, opts.mode === 'grid' ? codeMatches : null), cols, rows, colors, clamp(+opts.cleanup || 0, 0, 100));
  };
})();
