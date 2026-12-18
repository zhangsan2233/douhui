// Quoting CSV delimiters alone cannot stop spreadsheet formula evaluation.
function csvField(value) {
  let s = String(value).replace(/[\x00-\x1f\x7f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ').trim();
  if (/^[=+\-@＝＋－＠]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

// Local exports. A cell holds a palette index, or -1 for an empty position.
(function () {
  'use strict';

  const purple = '#6855e6', ink = '#242535', muted = '#62667d';
  const font = '"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';

  function summarize({cols, rows, grid, palette}) {
    if (![cols, rows].every(n => Number.isInteger(n) && n >= 1 && n <= 200) ||
        grid.length !== cols * rows) throw new Error('图纸尺寸有误');
    const counts = new Uint32Array(palette.length);
    let total = 0;
    for (const id of grid) {
      if (id === -1) continue;
      if (!Number.isInteger(id) || !palette[id]) throw new Error('图纸包含未知色号');
      counts[id]++;
      total++;
    }
    const items = palette.map((color, id) => ({...color, count: counts[id]})).filter(c => c.count);
    return {items, total};
  }

  function materials(brand, items) {
    const rows = ['色卡,色号,参考色 HEX,用量（颗）'];
    for (const {code, hex, count} of items) {
      rows.push([csvField(brand), csvField(code), csvField(hex), count].join(','));
    }
    return new Blob(['\ufeff', rows.join('\r\n'), '\r\n'], {type:'text/csv;charset=utf-8'});
  }

  function drawing(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width);
    canvas.height = Math.ceil(height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法生成图片，请尝试缩小图纸');
    return ctx;
  }

  function artwork({cols, rows, grid, palette}) {
    const cell = Math.floor(2048 / Math.max(cols, rows));
    const ctx = drawing(cell * cols, cell * rows);
    grid.forEach((id, i) => {
      if (id === -1) return;
      ctx.fillStyle = palette[id].hex;
      ctx.fillRect((i % cols) * cell, Math.floor(i / cols) * cell, cell, cell);
    });
    return ctx.canvas;
  }

  function contrast(hex) {
    const [r,g,b] = hex.match(/[\da-f]{2}/ig).map(pair => {
      const c = parseInt(pair, 16) / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    });
    return .2126*r + .7152*g + .0722*b > .179 ? '#080813' : '#ffffff';
  }

  function logo(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.3, 1.3);
    ctx.strokeStyle = purple;
    ctx.lineWidth = 5;
    for (const [cx,cy] of [[8,9],[8,24],[23,24]]) {
      ctx.beginPath();
      ctx.arc(cx,cy,4.5,0,2*Math.PI);
      ctx.stroke();
    }
    ctx.fillStyle = '#8976ff';
    ctx.fill(new Path2D('M23 0c1.4 5 3 6.5 8 8-5 1.5-6.6 3-8 8-1.5-5-3-6.5-8-8 5-1.5 6.5-3 8-8'));
    ctx.restore();
  }

  function pattern({name, cols, rows, grid, palette, brand}, {items, total}) {
    // Use a 40-unit grid, then choose whole physical pixels per cell. Limit peak
    // canvas area even for 200×200 sheets with every palette entry represented.
    const cell = 40, w = cols * cell, h = rows * cell;
    const ui = Math.max(1, Math.min(1.5, cols / 80));
    const margin = 42 * ui;
    const width = Math.max(1080, w + 2*margin + 104, Math.ceil(Math.sqrt(items.length / 3))*216 + 84);
    const inner = width - 2*margin;
    const perRow = Math.max(1, Math.floor(inner / (216 * ui)));
    const lines = Math.max(1, Math.ceil(items.length / perRow));
    const x0 = Math.round((width - w) / 2), y0 = Math.round(128*ui + 52);
    const legend = y0 + h + 52 + 112*ui;
    const bottom = legend + lines * 60*ui;
    const height = bottom + 90*ui;
    const scale = Math.floor(cell * Math.min(2, 5120 / width, 5120 / height,
      Math.sqrt(15500000 / (width * height)))) / cell;
    const ctx = drawing(width*scale, height*scale);
    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';

    function box(x,y,w,h,color) {
      ctx.fillStyle = color;
      ctx.fillRect(x,y,w,h);
    }
    function text(value,x,y,size,color,align='left',weight=600,max=width) {
      ctx.font = weight + ' ' + size + 'px ' + font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(value,x,y,max);
    }
    function heading(value,x,y,size,limit) {
      ctx.font = '700 ' + size + 'px ' + font;
      let title = Array.from(value).slice(0,100).join('');
      if (ctx.measureText(title).width > limit) {
        const chars = Array.from(title);
        while (chars.length && ctx.measureText(chars.join('')+'…').width > limit) chars.pop();
        title = chars.join('')+'…';
      }
      text(title,x,y,size,ink,'left',700,limit);
    }

    box(0,0,width,height,'#ffffff');
    box(0,0,width,108*ui,'#f3f1ff');
    ctx.save();
    ctx.scale(ui,ui);
    logo(ctx,42,33);
    text('豆绘',96,55,34,ink,'left',700);
    box(189,37,2,34,'#d2cef5');
    heading(name || '未命名作品',217,55,32,width/ui - 630);
    text(cols+' × '+rows+' 格     '+items.length+' 色     '+total+' 颗',width/ui-42,55,25,purple,'right',600,355);
    ctx.restore();

    // Keep empty positions distinguishable from white beads, including in print.
    ctx.save();
    ctx.translate(x0,y0);
    box(0,0,w,h,'#f7f8fc');
    const inks = palette.map(c => contrast(c.hex));
    ctx.textAlign = 'center';
    ctx.font = '600 19px ' + font;
    grid.forEach((id, i) => {
      if (id === -1) return;
      const x = i%cols * cell, y = Math.floor(i/cols)*cell;
      const {code, hex} = palette[id];
      box(x,y,cell,cell,hex);
      ctx.fillStyle = inks[id];
      if (code.length <= 3) {
        ctx.fillText(code,x+20,y+20,35);
      } else {
        const split = Math.ceil(code.length/2);
        ctx.font = '600 15px ' + font;
        ctx.fillText(code.slice(0,split),x+20,y+12,35);
        ctx.fillText(code.slice(split),x+20,y+28,35);
        ctx.font = '600 19px ' + font;
      }
    });

    function axis(n, vertical) {
      for (let i=0; i<=n; i++) {
        const at = i*cell;
        const edge = i===0 || i===n;
        const line = edge ? 2.6 : i%5 === 0 ? 2.1 : 1;
        const stroke = edge ? '#77798f' : i%5 === 0 ? '#444860a8' : '#44486042';
        if (vertical) box(at-line/2,0,line,h,stroke);
        else box(0,at-line/2,w,line,stroke);
        if (!i) continue;
        const v = at-cell/2, color = i%5===0 ? purple : muted;
        if (vertical) {
          text(i,v,-23,17,color,'center',600,35);
          text(i,v,h+23,17,color,'center',600,35);
        } else {
          text(i,-25,v,17,color,'center',600,39);
          text(i,w+25,v,17,color,'center',600,39);
        }
      }
    }
    axis(cols,true);
    axis(rows,false);
    ctx.restore();

    box(margin,legend-88*ui,inner,2*ui,'#e5e2f5');
    text('用豆清单',margin,legend-43*ui,30*ui,ink,'left',700);
    text('色卡  '+brand,width-margin,legend-43*ui,23*ui,purple,'right',600,inner-200*ui);
    const stride = inner / perRow;
    for (let row=0; row<lines; row+=2) {
      box(margin,legend+row*60*ui,inner,60*ui,'#f6f5fc');
    }
    if (!items.length) text('未放置拼豆',margin+20,legend+30*ui,22*ui,muted);
    items.forEach(({code,hex,count},i) => {
      const x = margin + i%perRow * stride;
      const y = legend + (Math.floor(i/perRow)*60+30)*ui;
      if (i%perRow) box(x,y-15*ui,ui,30*ui,'#d7d5e7');
      box(x+14*ui,y-14*ui,28*ui,28*ui,hex);
      ctx.strokeStyle = '#15153640';
      ctx.lineWidth = ui;
      ctx.strokeRect(x+14*ui,y-14*ui,28*ui,28*ui);
      text(code,x+54*ui,y,22*ui,ink,'left',600,stride-155*ui);
      text('× '+count,x+stride-14*ui,y,21*ui,muted,'right',500,82*ui);
    });
    text('每格放 1 颗，空格留空。粗线每 5 格一条。',margin,bottom+43*ui,20*ui,muted,'left',400);
    text('颜色仅供参考，请以实物色卡为准。',width-margin,bottom+43*ui,20*ui,muted,'right',400);
    return ctx.canvas;
  }

  async function png(canvas) {
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('图片导出失败，请尝试缩小图纸');
      return blob;
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  globalThis.exportPattern = async function exportPattern(project, type) {
    const summary = summarize(project);
    const name = (project.name || '未命名作品').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0,80);
    let data, suffix;
    switch (type) {
      case 'pattern': data = await png(pattern(project, summary)); suffix = '拼豆图纸.png'; break;
      case 'art': data = await png(artwork(project)); suffix = '像素画.png'; break;
      case 'csv': data = materials(project.brand, summary.items); suffix = '用豆清单.csv'; break;
      default: throw new Error('不支持的导出格式');
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(data);
    link.download = name + '-' + suffix;
    document.body.append(link);
    try { link.click(); }
    finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }
  };
})();
