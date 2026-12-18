// The guide is self-contained so a saved drawing works without the editor or a network.
(function () {
  'use strict';

  function guideModule() {
    const shapes = {
      back: '<path d="m14 6-6 6 6 6"/>',
      save: '<path d="M12 3v12m5-5-5 5-5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
      undo: '<path d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2"/>',
      redo: '<path d="m15 5 5 5-5 5m5-5H10a6 6 0 0 0-6 6v2"/>',
      locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M2 12h3m14 0h3M12 2v3m0 14v3"/>',
      lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
      unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0m-4 7v3"/>',
      forward: '<path d="m10 6 6 6-6 6"/>',
      clear: '<path d="M3 6h18m-12 0V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
      minus: '<path d="M5 12h14"/>',
      plus: '<path d="M5 12h14M12 5v14"/>',
      fit: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
      flip: '<path d="M12 3v3m0 5v2m0 5v3M8 5 2 18h6zM16 5l6 13h-6z"/>',
      check: '<path d="m4 13 5 5L20 6"/>',
      up: '<path d="m6 15 6-6 6 6"/>',
      all: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'
    };
    function icon(name) {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + shapes[name] + '</svg>';
    }
    function button(id, shape, title, label = '') {
      return '<button id="' + id + '" title="' + title + '" aria-label="' + title + '">' + icon(shape) + (label ? '<span>' + label + '</span>' : '') + '</button>';
    }

    // Save progress against the actual pattern, including its palette, not just its file name.
    function progressKey(project) {
      const body = JSON.stringify([project.name, project.brand, project.cols, project.rows, project.grid,
        project.palette.map(c => [c.code, c.hex])]);
      let hash = 2166136261;
      for (let i = 0; i < body.length; i++) hash = Math.imul(hash ^ body.charCodeAt(i), 16777619);
      return 'douhui.guide.v1.' + (hash >>> 0).toString(36);
    }
    function validMarks(value, grid) {
      return typeof value === 'string' && value.length === grid.length && !/[^01]/.test(value) &&
        !grid.some((id, i) => id < 0 && value[i] === '1');
    }
    function storedMarks(key, grid) {
      try {
        const value = localStorage.getItem(key);
        if (validMarks(value, grid)) return value;
      } catch { /* Private file viewer */ }
      return null;
    }
    function legacy(project) {
      const grid = Array.from(project.grid);
      return storedMarks(progressKey({...project, grid}), grid);
    }

    function download(project, progress) {
      const {name, cols, rows, grid, palette, brand} = project;
      const data = {name, cols, rows, grid: Array.from(grid), palette: palette.map(({hex, code}) => ({hex, code})), brand};
      const json = JSON.stringify(data).replace(/</g, '\\u003c');
      // A supplied library state, including a new project with no progress,
      // takes precedence over any old browser record for an identical pattern.
      const marks = progress === undefined ? legacy(data) : progress;
      const saved = validMarks(marks, data.grid) ? marks : '0'.repeat(data.grid.length);
      // Each exported snapshot has its own progress. An older download of the
      // same drawing must never override a newer file with its browser cache.
      const snapshot = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
      const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>豆绘 · 拼豆助手</title></head><body>' +
        '<noscript>请用支持 JavaScript 的浏览器打开图纸。</noscript><script>(' +
        guideModule.toString() + ')().open(' + json + ',true,"' + saved + '","' + snapshot + '")<\/script></body></html>';
      const url = URL.createObjectURL(new Blob([html], {type:'text/html;charset=utf-8'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = (name || '未命名').replace(/[\\/:*?"<>|]/g, '_').slice(0, 90) + ' - 豆绘拼豆助手.html';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }

    function open(project, standalone = false, initial = '', snapshot = '', session = null) {
      if (document.querySelector('[data-bead-guide]')) return;
      const {name, palette, brand} = project;
      let cols = project.cols, rows = project.rows;
      const grid = Array.from(project.grid);
      const resume = session?.initial;
      const key = session ? null : progressKey({...project, grid}) + (snapshot ? '.' + snapshot : '');
      const marks = session ? resume?.done : storedMarks(key, grid) ?? initial;
      const done = validMarks(marks, grid) ? Uint8Array.from(marks, Number) : new Uint8Array(grid.length);
      const colors = palette.map((c, id) => {
        const rgb = parseInt(c.hex.slice(1), 16);
        const lightness = .299 * (rgb >> 16) + .587 * (rgb >> 8 & 255) + .114 * (rgb & 255);
        return {id, code: c.code, hex: c.hex, ink: lightness > 150 ? '#242334' : '#fff', cells: [], count: 0};
      });
      let total = 0, completed = 0, whole = 0, wholeDone = 0;
      grid.forEach((id, i) => {
        if (id >= 0) { whole++; wholeDone += done[i]; }
      });
      // Display coordinates are local to the current board. Progress and undo
      // always refer to the original, unmirrored drawing.
      let side = 0, board = 0, boardCount = 1, offsetX = 0, offsetY = 0;
      let used = [];
      const byCode = new Intl.Collator('zh-CN', {numeric:true, sensitivity:'base'});
      const host = document.createElement('div');
      host.setAttribute('data-bead-guide', '');
      const root = host.attachShadow({mode:'open'});
      root.innerHTML = `
        <style>
          :host{all:initial}
          *{box-sizing:border-box}
          dialog{--ink:#232339;--muted:#737584;--border:#e6e6ee;--accent:#635bdb;--soft:#f0efff;--ui:14px/1.45 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
            font:var(--ui);font-variant-numeric:tabular-nums;position:fixed;inset:0;margin:0;width:100%;max-width:none;height:100%;max-height:none;height:100dvh;overflow:hidden;color:var(--ink);background:#fff;border:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);user-select:none;-webkit-user-select:none;overscroll-behavior:none}
          dialog[open]{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
          dialog::backdrop{background:#fff}
          button{font:inherit;background:transparent;color:inherit;cursor:pointer;border:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 9px;min-width:36px;min-height:36px;border-radius:8px;touch-action:manipulation;-webkit-tap-highlight-color:transparent;flex:none}
          @media(hover:hover){button:not(:disabled):hover{background-color:#f4f4f8}}
          button:disabled{opacity:.36;cursor:default}
          button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
          button[aria-pressed=true]{color:var(--accent);background:var(--soft)}
          button:active{transform:scale(.98)}
          [hidden]{display:none!important}
          header,.line,nav,footer{display:flex;align-items:center;gap:8px}
          header{height:64px;padding:0 20px;border-bottom:1px solid var(--border)}
          .title{flex:1;min-width:0}
          h1{font-size:15px;margin:0;font-weight:650}
          h1,#info{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
          small{font-size:12px;color:var(--muted)}
          #save{font-size:13px;border:1px solid var(--border);padding:0 13px}
          .logo{display:grid;place-items:center;width:32px;height:32px;background:var(--accent);color:white;border-radius:9px;margin-right:3px}
          main{display:grid;position:relative;grid-template-columns:minmax(0,1fr) 306px;min-height:0}
          section{min-width:0;min-height:0;position:relative;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;background-color:#f5f5f9;background-image:radial-gradient(#dfdfe8 .85px,transparent 1px);background-size:18px 18px}
          select,input{font:inherit;min-height:32px;background:white;color:var(--ink);border:1px solid var(--border);border-radius:7px;padding:3px 6px;max-width:100%}
          select{cursor:pointer}
          #boards,#turn,#custom{display:flex;gap:4px;align-items:center;justify-content:center}
          #boards{padding:8px 4px 0;font-size:13px;flex-wrap:wrap}
          #turn,#custom{background:white;border:1px solid var(--border);border-radius:8px}
          #turn button{min-height:32px;min-width:31px;font-size:17px}
          #turn input,#custom input{min-width:0;width:50px;text-align:center;padding:0 2px;border:none;background:#f6f6fa;appearance:textfield}
          input::-webkit-inner-spin-button{appearance:none}
          #custom button,#next{color:var(--accent);font-weight:600}
          #sort{font-size:12px;margin-left:auto}
          #num{font-size:12px}
          #scope{font-size:12px;display:block;margin-top:5px;color:var(--muted)}
          canvas{display:block;width:100%;height:100%;cursor:crosshair;touch-action:none}
          canvas.drag{cursor:grabbing}
          #tray{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:10px 14px;margin:0 4px 16px}
          #tray nav{gap:2px;padding:4px;background:white;border-radius:12px;box-shadow:0 3px 14px #25294b12;border:1px solid var(--border)}
          #tray button{font-size:13px;gap:4px}
          #locate{background:var(--soft);color:var(--accent);font-weight:600;width:94px}
          #focusInfo{display:grid;justify-items:center;align-content:center;line-height:1.3;min-width:116px;padding:0 6px}
          #tray #focusInfo{gap:1px;font-size:12px;font-weight:600;opacity:1;cursor:default}
          #tray #focusInfo:not(:disabled){cursor:pointer}
          #focusInfo small{font-size:11px;font-weight:400}
          #focusInfo:disabled:hover{background:none}
          #lockMarks[aria-pressed=true]{color:#88480a;background:#fff0d7}
          #markOne{font-weight:600;color:#077760;background:#e0f7f0}
          #markOne:disabled{color:var(--muted);background:#f3f4f7;opacity:.76}
          #markOne.return{background:#fff0d7;color:#88480a}
          #markOne.return svg{display:none}
          #pendingBoard{background:var(--soft);color:var(--accent);font-weight:600;font-size:12px;padding:0 8px}
          canvas.locked{cursor:grab}
          nav i{width:1px;height:18px;background:var(--border);margin:0 4px}
          output{min-width:54px;text-align:center;font-size:13px}
          aside{min-height:0;display:flex;flex-direction:column;background:#fff;border-left:1px solid var(--border)}
          .summary{padding:18px 20px;border-bottom:1px solid var(--border)}
          .line{justify-content:space-between}
          #clear{color:var(--muted);font-size:12px;margin-right:-6px}
          #clear svg{width:15px}
          #percent{color:var(--accent);font-weight:650;margin-right:auto}
          .bar{margin-top:10px;border-radius:6px;height:6px;background:#ededf6;overflow:hidden}
          .bar div{background:var(--accent);height:100%;transition:width .14s}
          .line.heading{padding:16px 20px 8px}
          #expand{display:none}
          #list{flex:1;min-height:0;display:flex;flex-direction:column;gap:4px;padding:4px 12px 12px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
          #list button{padding:9px;gap:10px;min-height:46px;justify-content:flex-start;border:1px solid transparent;font-size:13px;font-weight:600}
          #list button[aria-pressed=true]{border-color:#bdb9fa}
          #list small{margin-left:auto;font-weight:400}
          #list b{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:7px;box-shadow:inset 0 0 0 1px #3534531c}
          #list b.grid{background:#f2f2f7;color:#66667b}
          footer{padding:12px 16px;border-top:1px solid var(--border);gap:9px;display:grid;grid-template-columns:minmax(0,1fr)}
          #now,#steps,#currentLabel{display:flex;align-items:center;gap:8px;min-width:0}
          #currentLabel{flex:1;flex-wrap:wrap;gap:1px 6px;font-size:13px}
          #currentLabel small{font-size:12px;white-space:nowrap}
          #nowDot,#nextDot{display:block;width:18px;height:18px;border-radius:5px;box-shadow:inset 0 0 0 1px #24243c26;flex:none}
          #steps button{font-size:13px;padding:0 10px;gap:5px;border:1px solid var(--border);font-weight:600}
          #steps #next{flex:1;background:var(--soft);border-color:transparent}
          #nextCode{font-variant-numeric:tabular-nums}
          #nextDot{width:15px;height:15px}
          #finish{background:var(--accent);color:white;font-size:13px;border-radius:8px}
          #finish:hover{background:#534ac4}
          #toast{position:absolute;z-index:1;left:50%;transform:translateX(-50%);top:52px;width:max-content;max-width:94%;text-align:center;border-radius:9px;background:#24243ceb;color:white;font-size:13px;padding:9px 15px;pointer-events:none}
          @media(max-width:760px) and (orientation:portrait), (max-width:550px){
            header{height:54px;padding:0 10px}
            #save{padding:0 8px}
            #save span{display:none}
            main{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
            aside{border-left:0;border-top:1px solid var(--border)}
            .summary{padding:6px 16px 0;border:none}
            .bar{margin-top:1px;height:5px}
            .line.heading{padding:3px 16px 1px;font-size:13px}
            #expand{display:flex;color:var(--accent);font-size:12px;padding:0 4px;margin-right:-5px}
            .heading small{margin-right:auto}
            #list{flex:none;flex-direction:row;gap:6px;padding:1px 14px 9px;scrollbar-width:none}
            #list button{flex-flow:column;align-items:center;min-width:55px;gap:2px;padding:6px 5px 4px;font-size:12px;background:#f8f8fb}
            #list button[aria-pressed=true]{background:var(--soft)}
            #list small{display:none}
            aside.expanded{position:absolute;inset:0;z-index:2}
            aside.expanded #list{flex:1;display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));align-content:start}
            aside.expanded #list small{display:block;margin:0}
            aside.expanded #expand svg{transform:rotate(180deg)}
            footer{padding:7px 14px;gap:6px}
          }
          @media(orientation:landscape) and (max-height:520px) and (min-width:551px){
            main{grid-template-columns:minmax(0,1fr) 224px}
            header{height:44px;padding:0 10px}
            h1{font-size:14px}
            .line.heading,.summary,footer{padding:4px 10px;min-height:0}
            .bar{margin-top:0}
            #list{padding:0 6px}
            #list button{min-height:38px;padding:4px}
            footer{font-size:12px}
          }
          @media(max-width:720px){#undo span,#redo span{display:none}#info{font-size:11px}header{gap:3px}}
          @media(max-width:760px){
            #boards{padding-top:4px;font-size:12px}
            #scope{margin-top:1px}
            footer{padding:6px 12px;gap:5px}
            #finish,#next{padding:0 7px;font-size:12px}
            #finish svg{display:none}
            .line.heading{gap:4px}
          }
          @media(max-width:1000px),(max-height:650px){
            #tray{margin-bottom:6px;gap:4px 10px}
            #tray nav{padding:2px}
            #tray button{padding:0 6px;font-size:12px;min-height:34px}
            #locate{width:82px}
            #tray #focusInfo{min-width:111px}
            #markOne svg{display:none}
          }
          @media(max-width:360px),(max-height:650px){
            #tray{gap:3px;margin-bottom:3px}
            #tray nav{padding:1px}
            #tray button{min-height:31px;min-width:31px;padding:0 5px}
            #tray output{min-width:42px}
            #tray nav i{margin:0 1px}
            #boards{padding-top:2px}
            #steps button,#finish{min-height:32px}
            #now,#steps{gap:5px}
            .summary{padding-top:2px}
            .line.heading{padding-top:0}
            .line.heading button{min-height:31px}
            #list button{padding-top:3px;padding-bottom:3px}
            #list{padding-bottom:3px}
            header{height:46px;padding:0 6px}
            footer{padding:4px 8px;gap:3px}
          }
          @media(orientation:landscape) and (max-height:520px) and (min-width:551px){
            #clear svg{display:none}
            #progress{font-size:12px}
            .summary .line{gap:4px}
            #scope{font-size:11px}
            #list button{gap:6px}
            #finish svg,#steps svg{display:none}
            #pendingBoard{padding:0 5px}
            #steps button,#finish{padding:0 6px;font-size:12px}
            #nowDot{display:none}
            #currentLabel{font-size:12px}
            #currentLabel small{font-size:11px}
          }
        </style>
        <dialog aria-label="豆绘拼豆助手">
          <header>
            ${standalone ? '<div class="logo">' + icon('all') + '</div>' : button('back','back','返回编辑器')}
            <div class="title"><h1></h1><small id="info"></small></div>
            ${button('undo','undo','撤销标记','撤销')}
            ${button('redo','redo','重做标记','重做')}
            ${button('save','save','下载含当前进度的离线图纸','下载离线版')}
          </header>
          <main>
            <section>
              <div id="boards">
                <select id="size" aria-label="显示整图或分板">
                  <option value="0">整图</option>
                  <option value="52">52 × 52 分板</option>
                  <option value="29">29 × 29 分板</option>
                  <option value="chosen" hidden></option>
                  <option value="custom">自定板宽…</option>
                </select>
                <form id="custom" hidden>
                  <input type="number" inputmode="numeric" aria-label="方板每边格数" min="1" max="200" required value="52">格
                  <button type="submit">应用</button><button type="button" id="cancelSize">取消</button>
                </form>
                <div id="turn" hidden>
                  <button id="prevBoard" aria-label="上一板">‹</button>
                  <input id="jump" type="number" inputmode="numeric" min="1" aria-label="跳转到第几板">
                  <span id="pages"></span>
                  <button id="nextBoard" aria-label="下一板">›</button>
                </div>
              </div>
              <canvas aria-label="拼豆图纸，点击格子标记完成，拖动平移，滚轮或双指缩放"></canvas>
              <div id="toast" role="status" hidden></div>
              <div id="tray">
                <nav aria-label="画布工具">
                  ${button('minus','minus','缩小')}<output id="zoom"></output>${button('plus','plus','放大')}
                  <i></i>${button('fit','fit','适应画布，退出定位')}${button('flip','flip','水平镜像')}
                  <i></i>${button('lockMarks','unlock','锁定完成标记','防误触')}
                </nav>
                <nav aria-label="逐格跟拼">
                  ${button('locate','locate','定位下一个未拼格 (L)','定位未拼')}
                  <button id="focusInfo" title="回到定位格"><span id="focusCoord"></span><small id="focusCode"></small></button>
                  ${button('markOne','check','标记定位格并前进 (M)','标记此格')}
                </nav>
              </div>
            </section>
            <aside>
              <div class="summary">
                <div class="line"><strong id="progress"></strong><span id="percent"></span>${button('clear','clear','清空进度','清空')}</div>
                <div class="bar"><div></div></div>
                <small id="scope"></small>
              </div>
              <div class="line heading"><strong>按色高亮</strong><small id="num"></small>
                <select id="sort" aria-label="色号排序"><option value="amount">按用量</option><option value="code">按色号</option></select>
                ${button('expand','up','展开色号列表','展开')}</div>
              <div id="list"></div>
              <footer>
                <div id="now"><i id="nowDot" hidden></i>
                  <div id="currentLabel" aria-live="polite"><strong id="status"></strong><small id="hint"></small></div>
                  ${button('finish','check','完成此色','完成此色')}
                  <button id="pendingBoard" title="跳过空板与已完成的板" hidden></button>
                </div>
                <div id="steps">
                  ${button('prev','back','上一个未完成色 (←)','上一色')}
                  <button id="next" aria-label="下一个未完成色" title="下一个未完成色 (→)">下一色<i id="nextDot" hidden></i><span id="nextCode"></span>${icon('forward')}</button>
                </div>
              </footer>
            </aside>
          </main>
        </dialog>`;
      document.body.append(host);
      const $ = selector => root.querySelector(selector);
      const dialog = $('dialog'), canvas = $('canvas'), ctx = canvas.getContext('2d');
      $('h1').textContent = name || '未命名作品';
      $('#info').textContent = '拼豆助手 · ' + (brand || 'MARD') + ' · ' + cols + ' × ' + rows;
      if (standalone) document.title = $('h1').textContent + ' · 豆绘拼豆助手';
      let active = Number.isInteger(resume?.active) ? resume.active : -1;
      let mirrored = resume?.mirrored === true, timer, frame, failedSave = false;
      $('#flip').setAttribute('aria-pressed', String(mirrored));
      $('#sort').value = resume?.sort === 'code' ? 'code' : 'amount';
      let focused = -1, inspected = -1, lockedMarks = resume?.locked === true;
      const edits = [], redos = [];
      const pointers = new Map();
      const colorButtons = new Map();
      const toast = text => {
        clearTimeout(timer);
        $('#toast').textContent = text;
        $('#toast').hidden = false;
        timer = setTimeout(() => { $('#toast').hidden = true; }, 2600);
      };
      const expand = visible => {
        $('aside').classList.toggle('expanded', visible);
        $('#expand span').textContent = visible ? '收起' : '展开';
        $('#expand').setAttribute('aria-expanded', String(visible));
        $('#expand').setAttribute('aria-label', visible ? '收起色号列表' : '展开色号列表');
        if (!visible) colorButtons.get(active).scrollIntoView({block:'nearest', inline:'nearest'});
      };
      $('#expand').onclick = () => expand(!$('aside').classList.contains('expanded'));
      function addColor(c) {
        const b = document.createElement('button');
        const chip = document.createElement('b');
        if (c.id < 0) { chip.className = 'grid'; chip.innerHTML = icon('all'); }
        else { chip.style.backgroundColor = c.hex; chip.style.color = c.ink; }
        const label = document.createElement('span');
        label.textContent = c.code;
        b.append(chip, label, document.createElement('small'));
        b.onclick = () => chooseColor(active === c.id ? -1 : c.id);
        $('#list').append(b);
        colorButtons.set(c.id, b);
      }
      function sortColors() {
        used.sort($('#sort').value === 'code' ?
          (a,b) => byCode.compare(a.code,b.code) :
          (a,b) => b.cells.length - a.cells.length || a.id - b.id);
        $('#list').replaceChildren();
        colorButtons.clear();
        addColor({id:-1, code:'全部'});
        used.forEach(addColor);
      }
      $('#sort').onchange = () => {
        sortColors();
        update();
        colorButtons.get(active).scrollIntoView({block:'nearest', inline:'nearest'});
      };
      function neighbor(direction) {
        const n = used.length;
        const current = active < 0 ? (direction > 0 ? -1 : 0) : used.findIndex(c => c.id === active);
        for (let k = 1; k <= n; k++) {
          const c = used[(current + direction * k + n) % n];
          if (c.id !== active && c.count < c.cells.length) return c;
        }
      }
      function chooseColor(id) {
        active = id;
        focused = inspected = -1;
        expand(false);
        // Keep a useful view when possible. At high zoom a colour can be
        // entirely off screen, in which case pan to its first remaining bead.
        const group = colors[id];
        if (group) {
          const complete = group.count === group.cells.length;
          const matches = i => complete || !done[i];
          if (!group.cells.some(i => matches(i) && inView(i))) reveal(group.cells.find(matches));
        }
        update();
      }
      function cycle(dir) {
        const c = neighbor(dir);
        if (c) chooseColor(c.id);
      }
      $('#next').onclick = () => cycle(1);
      $('#prev').onclick = () => cycle(-1);
      const position = (col, row) => (offsetY + row) * project.cols +
        (mirrored ? project.cols - offsetX - col - 1 : offsetX + col);

      // Stored identities are full, unmirrored indices. Display positions
      // follow the current board's left-to-right reading order, even at the edges.
      function localCell(i) {
        if (!Number.isInteger(i) || i < 0 || i >= grid.length) return null;
        const sourceCol = i % project.cols;
        const col = (mirrored ? project.cols - 1 - sourceCol : sourceCol) - offsetX;
        const row = Math.floor(i / project.cols) - offsetY;
        return col >= 0 && col < cols && row >= 0 && row < rows ? {col,row} : null;
      }
      const eligible = i => grid[i] >= 0 && !done[i] && (active < 0 || grid[i] === active);
      function findOpen(after = -1) {
        const here = localCell(after), length = cols * rows;
        const start = here ? here.row * cols + here.col + 1 : 0;
        for (let k = 0; k < length; k++) {
          const n = (start + k) % length;
          const i = position(n % cols, Math.floor(n / cols));
          if (eligible(i)) return i;
        }
        return -1;
      }
      function inView(i) {
        const cell = localCell(i);
        if (!cell) return false;
        const left = x + cell.col * scale, top = y + cell.row * scale;
        return left >= 25 && top >= 22 && left + scale <= w - 4 && top + scale <= h - 4;
      }
      function reveal(i, enlarge = false, center = false) {
        const cell = localCell(i);
        if (!cell) return;
        const needZoom = enlarge && scale < 32;
        if (!needZoom && !center && inView(i)) return;
        if (needZoom) scale = 32;
        // A nearby board edge should not leave half of the screen empty.
        function origin(coordinate, count, available) {
          const middle = available/2 - (coordinate + .5) * scale;
          if (center || available < scale + 60) return middle;
          if (count * scale <= available - 60) return (available - count * scale) / 2;
          return clamp(middle, available - count * scale - 30, 30);
        }
        x = origin(cell.col, cols, w);
        y = origin(cell.row, rows, h);
        constrain();
      }
      function focusText() {
        const i = focused >= 0 ? focused : inspected;
        const cell = localCell(i);
        const count = active < 0 ? total - completed : colors[active].cells.length - colors[active].count;
        $('#focusInfo').disabled = !cell;
        $('#focusCoord').textContent = cell ? '行 ' + (cell.row + 1) + ' · 列 ' + (cell.col + 1) :
          count ? (active >= 0 ? colors[active].code : side ? '本板' : '整图') + ' · 余 ' + count + ' 颗' :
            !total ? '暂无图案' : active < 0 ? (side ? '本板已完成' : '整图已完成') : '本色已完成';
        $('#focusCode').textContent = cell ? (colors[grid[i]]?.code || '空格') +
          (done[i] ? ' · 已标记' : focused >= 0 ? ' · 待拼' : ' · 查看') :
          lockedMarks ? '已锁定标记' : count ? '从左到右逐行找' : neighbor(1) ? '可切换下一色' : '本板无待拼格';
        $('#focusInfo').title = cell ? '重新居中 · 原图行 ' + (Math.floor(i / project.cols) + 1) + ' 列 ' + (i % project.cols + 1) : '行列从当前画面左上角开始计算';
        $('#locate span').textContent = focused >= 0 ? '下一格' : '定位未拼';
        $('#locate').disabled = !count;
        $('#markOne').disabled = lockedMarks || focused < 0 || !eligible(focused);
      }
      function updateMarkButton() {
        const button = $('#markOne');
        const outside = !button.disabled && !inView(focused);
        if (button.classList.contains('return') === outside) return;
        button.classList.toggle('return',outside);
        button.querySelector('span').textContent = outside ? '回到此格' : '标记此格';
        button.title = outside ? '先回到当前格，进度不会改变' : '标记定位格并前进 (M)';
        button.setAttribute('aria-label',button.title);
      }
      $('#locate').onclick = () => {
        focused = findOpen(focused);
        inspected = -1;
        reveal(focused, true);
        update();
      };
      $('#focusInfo').onclick = () => {
        reveal(focused >= 0 ? focused : inspected, true, true);
        requestDraw();
        publish();
      };
      $('#markOne').onclick = () => {
        if (focused < 0 || !eligible(focused)) return;
        if (!inView(focused)) { $('#focusInfo').click(); return; }
        toggle([focused]);
      };
      $('#lockMarks').onclick = () => {
        lockedMarks = !lockedMarks;
        tap = null;
        toast(lockedMarks ? '已锁定，可点格查看位置，进度不会改变' : '已解锁，可点格标记完成');
        update();
      };
      function showBoard(size, page, view = null, target = -1, save = true) {
        side = size;
        const across = side ? Math.ceil(project.cols / side) : 1;
        boardCount = across * (side ? Math.ceil(project.rows / side) : 1);
        board = clamp(page, 0, boardCount - 1);
        offsetX = board % across * side;
        offsetY = Math.floor(board / across) * side;
        cols = Math.min(project.cols - offsetX, side || project.cols);
        rows = Math.min(project.rows - offsetY, side || project.rows);
        $('#custom').hidden = true;
        $('#size').hidden = false;
        const custom = ![0,29,52].includes(side);
        $('#size option[value=chosen]').hidden = !custom;
        $('#size option[value=chosen]').textContent = side + ' × ' + side + ' 分板';
        $('#size').value = custom ? 'chosen' : String(side);
        $('#turn').hidden = !side;
        $('#jump').value = board + 1;
        $('#jump').max = boardCount;
        $('#pages').textContent = '/ ' + boardCount + ' 板';
        $('#prevBoard').disabled = !board;
        $('#nextBoard').disabled = board + 1 === boardCount;
        $('#clear').setAttribute('aria-label', side ? '清空本板进度' : '清空进度');
        $('#clear').title = side ? '清空本板进度' : '清空进度';
        total = completed = 0;
        colors.forEach(c => { c.cells.length = 0; c.count = 0; });
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++) {
            const i = position(col,row), c = colors[grid[i]];
            if (!c) continue;
            c.cells.push(i);
            c.count += done[i];
            total++;
            completed += done[i];
          }
        }
        used = colors.filter(c => c.cells.length);
        if (!colors[active]?.cells.length) active = -1;
        focused = localCell(target) && eligible(target) ? target : -1;
        inspected = -1;
        $('#num').textContent = used.length + ' 色';
        sortColors();
        expand(false);
        update(false);
        resize(view);
        if (save) publish();
      }
      $('#size').onchange = () => {
        const size = $('#size').value;
        if (size !== 'custom') return showBoard(size === 'chosen' ? side : Number(size), 0);
        $('#turn').hidden = $('#size').hidden = true;
        $('#custom').hidden = false;
        $('#custom input').focus();
        $('#custom input').select();
      };
      $('#custom').onsubmit = e => {
        e.preventDefault();
        const n = $('#custom input').valueAsNumber;
        if (Number.isInteger(n) && n > 0 && n <= 200) showBoard(n,0);
      };
      $('#cancelSize').onclick = () => showBoard(side,board,currentView(),focused);
      $('#prevBoard').onclick = () => showBoard(side,board-1);
      $('#nextBoard').onclick = () => showBoard(side,board+1);
      $('#jump').onchange = () => {
        const n = $('#jump').valueAsNumber;
        if (Number.isInteger(n) && n >= 1 && n <= boardCount) showBoard(side,n-1);
        else $('#jump').value = board + 1;
      };
      $('#jump').onkeydown = e => { if (e.key === 'Enter') $('#jump').blur(); };
      // After finishing a board, offer the nearest unfinished board in reading
      // order. Unlike moving on automatically this leaves time to double-check.
      function nextPendingBoard() {
        if (!side || completed < total || wholeDone >= whole) return -1;
        const across = Math.ceil(project.cols / side);
        let distance = boardCount;
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] < 0 || done[i]) continue;
          const col = i % project.cols;
          const page = Math.floor(i / project.cols / side) * across +
            Math.floor((mirrored ? project.cols - 1 - col : col) / side);
          distance = Math.min(distance, (page - board + boardCount) % boardCount);
          if (distance === 1) break;
        }
        return (board + distance) % boardCount;
      }
      $('#pendingBoard').onclick = () => {
        const dest = nextPendingBoard();
        if (dest < 0) return;
        active = -1;
        showBoard(side,dest);
        $('#locate').click();
      };
      function update(save = true) {
        const percentage = total ? Math.floor(completed * 100 / total) + '%' : '0%';
        $('#progress').textContent = (side ? '本板 ' : '已拼 ') + completed + ' / ' + total + ' 颗';
        $('#scope').textContent = side ?
          '第 ' + (offsetY / side + 1) + ' 行 ' + (offsetX / side + 1) + ' 列 · 整图 ' + wholeDone + ' / ' + whole + ' 颗' :
          '还剩 ' + (total - completed) + ' 颗';
        $('#percent').textContent = percentage;
        $('.bar div').style.width = percentage;
        const next = neighbor(1), previous = neighbor(-1);
        $('#next').disabled = !next;
        $('#prev').disabled = !previous;
        $('#prev').title = previous ? '上一色 ' + previous.code + ' (←)' : '暂无其他待拼色';
        $('#nextCode').textContent = next?.code || '';
        $('#nextDot').hidden = !next;
        $('#nextDot').style.backgroundColor = next?.hex || '';
        $('#next').setAttribute('aria-label', next ? '下一色 ' + next.code : '暂无其他待拼色');
        $('#clear').disabled = lockedMarks || !completed;
        $('#undo').disabled = lockedMarks || !edits.length;
        $('#redo').disabled = lockedMarks || !redos.length;
        const lock = $('#lockMarks');
        if (lock.getAttribute('aria-pressed') !== String(lockedMarks)) {
          lock.setAttribute('aria-pressed', String(lockedMarks));
          lock.title = lockedMarks ? '解锁完成标记' : '锁定完成标记';
          lock.setAttribute('aria-label',lock.title);
          lock.innerHTML = icon(lockedMarks ? 'lock' : 'unlock') + '<span>' + (lockedMarks ? '已锁定' : '防误触') + '</span>';
          canvas.classList.toggle('locked',lockedMarks);
          canvas.setAttribute('aria-label', lockedMarks ? '已锁定，可点格查看行列，拖动平移' : '拼豆图纸，点击格子标记完成，拖动平移，滚轮或双指缩放');
        }
        focusText();
        for (const [id, b] of colorButtons) {
          b.setAttribute('aria-pressed', String(active === id));
          if (id < 0) { b.lastChild.textContent = '显示全部颜色'; continue; }
          const color = colors[id];
          const finished = color.count === color.cells.length;
          if (finished !== b.firstChild.hasChildNodes()) b.firstChild.innerHTML = finished ? icon('check') : '';
          b.lastChild.textContent = '余 ' + (color.cells.length - color.count) + ' / ' + color.cells.length;
          b.setAttribute('aria-label', color.code + ' 剩余 ' + (color.cells.length - color.count) + ' 颗，共 ' + color.cells.length + ' 颗');
        }
        const color = colors[active];
        $('#nowDot').hidden = !color;
        $('#nowDot').style.backgroundColor = color?.hex || '';
        const destination = nextPendingBoard();
        $('#pendingBoard').hidden = destination < 0;
        if (destination >= 0) $('#pendingBoard').textContent = '去第 ' + (destination+1) + ' 板 ›';
        $('#finish').hidden = !color || destination >= 0;
        if (color) {
          const left = color.cells.length - color.count;
          $('#status').textContent = color.code;
          $('#hint').textContent = '余 ' + left + ' / ' + color.cells.length + ' 颗';
          $('#finish').disabled = lockedMarks || !left;
          const label = left ? (side ? '本板此色完成' : '完成此色') : '已完成';
          $('#finish span').textContent = label;
          $('#finish').setAttribute('aria-label', label);
          $('#finish').title = label;
        } else {
          $('#status').textContent = !total ? (side ? '本板为空' : '图纸为空') :
            completed === total ? (side ? '本板完成！' : '全部完成！') : lockedMarks ? '仅查看 · 标记已锁定' : '点按格子标记完成';
          $('#hint').textContent = side ? '本板还剩 ' + (total - completed) + ' 颗' :
            !total ? '请在编辑器中添加拼豆' : '拖动平移，双指或滚轮缩放';
        }
        requestDraw();
        if (save) publish();
      }
      function toggle(indices, replay = null) {
        if (lockedMarks || !indices.length) return;
        const before = focused;
        for (const i of indices) {
          done[i] ^= 1;
          const delta = done[i] ? 1 : -1;
          completed += delta;
          wholeDone += delta;
          colors[grid[i]].count += delta;
        }
        if (replay) {
          focused = replay.focus;
          if (focused >= 0 && !eligible(focused)) focused = -1;
        } else if (focused >= 0 && done[focused]) {
          focused = findOpen(focused);
        }
        inspected = focused < 0 && indices.length === 1 ? indices[0] : -1;
        if (focused >= 0) reveal(focused);
        else if (replay && inspected >= 0) reveal(inspected);
        if (!replay) {
          redos.length = 0;
          edits.push({indices, side, board, mirrored, active, before, after:focused});
          if (edits.length > 100) edits.shift();
        }
        savedMarks = done.join('');
        if (!session) {
          try { localStorage.setItem(key, savedMarks); } catch { saveError(); }
        }
        update();
      }
      function historyStep(undo) {
        const source = undo ? edits : redos;
        if (lockedMarks || !source.length) return;
        const edit = source.pop();
        (undo ? redos : edits).push(edit);
        const moved = side !== edit.side || board !== edit.board || mirrored !== edit.mirrored;
        active = edit.active;
        if (moved) {
          mirrored = edit.mirrored;
          $('#flip').setAttribute('aria-pressed', String(mirrored));
          showBoard(edit.side,edit.board,null,-1,false);
        } else expand(false);
        toggle(edit.indices, {focus:undo ? edit.before : edit.after});
        toast((moved ? (side ? '返回第 ' + (board+1) + ' 板 · ' : '返回整图 · ') : '') +
          (undo ? '已撤销 ' : '已重做 ') + edit.indices.length + ' 格');
      }
      $('#undo').onclick = () => historyStep(true);
      $('#redo').onclick = () => historyStep(false);
      $('#finish').onclick = () => {
        const group = colors[active];
        if (!group || lockedMarks) return;
        const cells = group.cells.filter(i => !done[i]);
        toggle(cells);
        toast(group.code + ' · 已标记 ' + cells.length + ' 颗，可撤销');
      };
      $('#clear').onclick = () => {
        if (!confirm(side ? '只清空本板的拼豆进度？' : '清空这张图纸的全部拼豆进度？')) return;
        toggle(used.flatMap(c => c.cells.filter(i => done[i])));
      };
      $('#save').onclick = () => download(project, savedMarks);
      $('#flip').onclick = () => {
        mirrored = !mirrored;
        $('#flip').setAttribute('aria-pressed', String(mirrored));
        toast(mirrored ? '已水平镜像整图' : '已恢复原方向');
        // Rebuild even the full board to keep navigation in display order.
        const view = currentView();
        if (!side) view.cx = 1 - view.cx;
        showBoard(side,board,side ? null : view,focused);
      };

      // Cell positions are measured in CSS pixels. Only visible cells are painted.
      let w = 0, h = 0, scale = 1, x = 0, y = 0, fitScale = 1;
      let savedMarks = done.join(''), viewTimer;
      function saveError() {
        if (!failedSave) toast('浏览器无法保留进度，请下载离线版保存');
        failedSave = true;
      }
      // Save the point under the centre of the canvas, not absolute screen
      // offsets. This also keeps the same area in view after rotation.
      function currentView() {
        return {zoom:scale / fitScale, cx:(w/2 - x) / (cols * scale), cy:(h/2 - y) / (rows * scale)};
      }
      function publish() {
        if (!session) return;
        clearTimeout(viewTimer);
        viewTimer = null;
        try {
          const state = {done:savedMarks, side, board, active, mirrored,
            sort:$('#sort').value, view:currentView()};
          if (focused >= 0) state.focus = focused;
          if (lockedMarks) state.locked = true;
          session.onSave(state);
        } catch { saveError(); }
      }
      function flushView() {
        if (viewTimer) publish();
      }
      function requestDraw() {
        if (!frame) frame = requestAnimationFrame(draw);
      }
      function fit(view) {
        const valid = view && Number.isFinite(view.zoom) && view.zoom >= 1 &&
          Number.isFinite(view.cx) && Number.isFinite(view.cy);
        scale = valid ? Math.min(88, fitScale * view.zoom) : fitScale;
        x = w/2 - cols * scale * (valid ? view.cx : .5);
        y = h/2 - rows * scale * (valid ? view.cy : .5);
        constrain();
        requestDraw();
      }
      function resize(view) {
        w = canvas.clientWidth;
        h = canvas.clientHeight;
        const ratio = Math.min(3, devicePixelRatio || 1);
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
        ctx.setTransform(ratio,0,0,ratio,0,0);
        fitScale = Math.max(0.01, Math.min(52, (w - 60) / cols, (h - 60) / rows));
        fit(view);
      }
      const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
      function constrain() {
        x = clamp(x, Math.min(35, w/2) - cols * scale, w - Math.min(35, w/2));
        y = clamp(y, Math.min(35, h/2) - rows * scale, h - Math.min(35, h/2));
      }
      function move(dx, dy, factor = 1, cx = w/2, cy = h/2) {
        const next = clamp(scale * factor, fitScale, 88);
        x = cx + dx - (cx - x) * next / scale;
        y = cy + dy - (cy - y) * next / scale;
        scale = next;
        constrain();
        requestDraw();
        if (session) {
          clearTimeout(viewTimer);
          viewTimer = setTimeout(publish, 100);
        }
      }
      function draw() {
        frame = 0;
        updateMarkButton();
        $('#zoom').textContent = Math.round(100 * scale / fitScale) + '%';
        $('#minus').disabled = scale <= fitScale;
        $('#plus').disabled = scale >= 88;
        ctx.clearRect(0,0,w,h);
        if (!w || !h) return;
        const firstCol = Math.max(0, Math.floor(-x / scale));
        const lastCol = Math.min(cols, Math.ceil((w-x) / scale));
        const firstRow = Math.max(0, Math.floor(-y / scale));
        const lastRow = Math.min(rows, Math.ceil((h-y) / scale));
        const pixelRatio = ctx.getTransform().a;
        const px = n => Math.round(n * pixelRatio) / pixelRatio;
        const sx = i => px(x + i * scale);
        const sy = i => px(y + i * scale);
        ctx.fillStyle = 'white';
        ctx.shadowColor = 'rgba(31,32,78,.10)';
        ctx.shadowBlur = 14;
        ctx.fillRect(x - 6, y - 6, cols*scale + 12, rows*scale + 12);
        ctx.shadowBlur = 0;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '600 ' + Math.min(15, Math.floor(scale*.37)) + 'px Arial';
        for (let row = firstRow; row < lastRow; row++) {
          const top = sy(row), height = sy(row+1) - top;
          for (let col = firstCol; col < lastCol; col++) {
            const i = position(col,row), c = colors[grid[i]];
            if (!c) continue;
            const left = sx(col), width = sx(col+1) - left;
            const focus = active < 0 || active === c.id;
            ctx.globalAlpha = focus ? (done[i] ? .54 : 1) : .105;
            ctx.fillStyle = c.hex;
            ctx.fillRect(left,top,width,height);
            ctx.globalAlpha = 1;
            if (!focus) continue;
            if (active >= 0 && !done[i]) {
              ctx.strokeStyle = '#635bdb';
              ctx.lineWidth = Math.min(1.5,scale*.18);
              const pad = ctx.lineWidth/2;
              ctx.strokeRect(left+pad,top+pad,width-pad*2,height-pad*2);
            }
            if (done[i] && scale >= 4) {
              ctx.beginPath();
              ctx.moveTo(left + width*.24,top + height*.51);
              ctx.lineTo(left + width*.44,top + height*.71);
              ctx.lineTo(left + width*.76,top + height*.31);
              ctx.lineWidth = Math.max(1, Math.min(3,scale*.1));
              if (scale >= 12) {
                ctx.save();
                ctx.strokeStyle = '#ffffffdc';
                ctx.lineWidth += 2;
                ctx.stroke();
                ctx.restore();
              }
              ctx.strokeStyle = '#1b2131';
              ctx.stroke();
            } else if (scale >= 25) {
              ctx.fillStyle = c.ink;
              ctx.fillText(c.code, left+width/2, top+height/2, width*.86);
            }
          }
        }
        function guides(start, end, coord, from, to, vertical) {
          const step = scale >= 26 ? 1 : scale >= 6 ? 5 : Math.max(10, Math.ceil(3 / scale)*10);
          const label = Math.max(12, from - 17);
          for (let n = start; n <= end; n++) {
            const pos = coord(n);
            if (scale >= 4 || n % step === 0) {
              ctx.fillStyle = n % 5 ? '#2828481b' : '#28284844';
              if (vertical) ctx.fillRect(pos,from,1,to-from);
              else ctx.fillRect(from,pos,to-from,1);
            }
            if (n === end || (n !== 0 && (n+1) % step)) continue;
            const mid = pos + scale/2;
            if (mid < 24) continue;
            const tx = vertical ? mid : label, ty = vertical ? label : mid;
            ctx.fillStyle = '#f5f5f9ed';
            ctx.fillRect(tx-11,ty-7,22,14);
            ctx.fillStyle = '#606278';
            ctx.fillText(n+1,tx,ty,21);
          }
        }
        ctx.font = '11px Arial';
        guides(firstCol,lastCol,sx,y,sy(rows),true);
        guides(firstRow,lastRow,sy,x,sx(cols),false);
        // Crosshair and highlighted ruler labels use board-local, displayed
        // coordinates. Keep the centre of the bead clear so its code is legible.
        const cursor = localCell(focused >= 0 ? focused : inspected);
        if (!cursor) return;
        const {col,row} = cursor;
        const left = sx(col), top = sy(row), right = sx(col+1), bottom = sy(row+1);
        if (left >= w || right <= 0 || top >= h || bottom <= 0) return;
        const cx = (left+right)/2, cy = (top+bottom)/2;
        const tx = Math.max(14, x-17), ty = Math.max(11, y-17);
        const accent = focused >= 0 ? '#4e36d7' : '#087963';
        ctx.save();
        if (focused >= 0 || lockedMarks) {
          ctx.fillStyle = '#6451dc18';
          ctx.fillRect(left, Math.max(y,0), right-left, top-Math.max(y,0));
          ctx.fillRect(Math.max(x,0), top, left-Math.max(x,0), bottom-top);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4,3]);
          ctx.beginPath();
          if (left > tx) { ctx.moveTo(tx,cy); ctx.lineTo(left,cy); }
          if (top > ty) { ctx.moveTo(cx,ty); ctx.lineTo(cx,top); }
          ctx.stroke();
          ctx.setLineDash([]);
        }
        function badge(px,py,n) {
          ctx.fillStyle = accent;
          ctx.fillRect(Math.round(px)-13,Math.round(py)-9,26,18);
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 12px Arial';
          ctx.fillText(n,px,py,24);
        }
        if (left > tx+12) badge(tx,cy,row+1);
        if (top > ty+8) badge(cx,ty,col+1);
        const frameWidth = clamp(scale*.1,1,3);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = frameWidth+2;
        ctx.strokeRect(left,top,right-left,bottom-top);
        ctx.strokeStyle = accent;
        ctx.lineWidth = frameWidth;
        ctx.strokeRect(left,top,right-left,bottom-top);
        ctx.restore();
      }
      $('#fit').onclick = () => { focused = inspected = -1; fit(); update(); };
      $('#plus').onclick = () => { move(0,0,1.42); flushView(); };
      $('#minus').onclick = () => { move(0,0,1/1.42); flushView(); };
      canvas.addEventListener('wheel', e => {
        e.preventDefault();
        move(0,0, Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1),-160,160)*.002), e.offsetX,e.offsetY);
      }, {passive:false});
      let tap;
      const point = e => {
        const r = canvas.getBoundingClientRect();
        return {x:e.clientX-r.left, y:e.clientY-r.top};
      };
      const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
      canvas.onpointerdown = e => {
        if (e.button !== 0 || pointers.size >= 2) return;
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, point(e));
        tap = pointers.size === 1 ? point(e) : null;
      };
      canvas.onpointermove = e => {
        if (!pointers.has(e.pointerId)) return;
        const prev = pointers.get(e.pointerId), curr = point(e);
        if (tap && distance(curr,tap) < 5) return;
        tap = null;
        canvas.classList.add('drag');
        pointers.set(e.pointerId, curr);
        const dx = curr.x - prev.x, dy = curr.y - prev.y;
        if (pointers.size === 1) move(dx,dy);
        else {
          const other = Array.from(pointers.values()).find(p => p !== curr);
          const factor = distance(curr,other) / Math.max(1,distance(prev,other));
          move(dx/2,dy/2,factor,(prev.x+other.x)/2,(prev.y+other.y)/2);
        }
      };
      canvas.onpointercancel = canvas.onlostpointercapture = canvas.onpointerup = e => {
        if (!pointers.delete(e.pointerId)) return;
        canvas.classList.remove('drag');
        if (tap && e.type === 'pointerup' && distance(tap,point(e)) < 5) {
          const col = Math.floor((tap.x - x)/scale), row = Math.floor((tap.y - y)/scale);
          if (col >= 0 && col < cols && row >= 0 && row < rows) {
            const i = position(col, row);
            if (lockedMarks) {
              focused = eligible(i) ? i : -1;
              inspected = i;
              focusText();requestDraw();publish();
            } else if (grid[i] >= 0 && (active < 0 || active === grid[i])) toggle([i]);
            else if (grid[i] >= 0) toast('当前仅标记 ' + colors[active].code + '，选择「全部」可解除限制');
          }
        }
        tap = null;
        if (!pointers.size) flushView();
      };
      const observer = new ResizeObserver(() => {
        if (canvas.clientWidth !== w || canvas.clientHeight !== h) resize(currentView());
      });
      observer.observe(canvas);
      window.addEventListener('pagehide', flushView, true);
      document.addEventListener('visibilitychange', flushView, true);
      const close = () => {
        publish();
        observer.disconnect();
        window.removeEventListener('pagehide', flushView, true);
        document.removeEventListener('visibilitychange', flushView, true);
        window.removeEventListener('keydown', undoShortcut, true);
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        dialog.close();
        host.remove();
      };
      if (!standalone) $('#back').onclick = close;
      dialog.oncancel = e => {
        e.preventDefault();
        if (!$('#custom').hidden) $('#cancelSize').click();
        else if ($('aside').classList.contains('expanded')) expand(false);
        else if (!standalone) close();
      };
      // Completing the last colour disables the focused button. Chrome may
      // then deliver the next shortcut to the page outside the shadow root.
      function undoShortcut(e) {
        if (!dialog.open || e.isComposing || e.composedPath()[0]?.matches?.('input,textarea')) return;
        const key = e.key.toLowerCase();
        const command = e.ctrlKey || e.metaKey;
        let id = null;
        if (command && (key === 'z' || key === 'y')) id = key === 'y' || e.shiftKey ? 'redo' : 'undo';
        else if (!command && !e.altKey && !e.shiftKey && !e.composedPath()[0]?.matches?.('select')) {
          id = {arrowleft:'prev',arrowright:'next',l:'locate',m:'markOne'}[key];
        }
        if (!id) return;
        e.stopPropagation();
        e.preventDefault();
        if (!e.repeat) $('#'+id).click();
      }
      window.addEventListener('keydown', undoShortcut, true);
      host.addEventListener('keydown', e => e.stopPropagation());
      dialog.showModal();
      const size = Number.isInteger(resume?.side) && resume.side >= 1 && resume.side <= 200 ? resume.side : 0;
      const page = size && Number.isInteger(resume?.board) ? resume.board : 0;
      showBoard(size, page, resume?.view, resume?.focus);
    }
    return {open, download, legacy};
  }
  const api = guideModule();
  globalThis.openBeadGuide = (project, session) => api.open(project, false, '', '', session);
  globalThis.downloadBeadGuide = (project, state) => api.download(project, state === undefined ? undefined : state?.done ?? null);
  globalThis.readLegacyBeadGuide = api.legacy;
})();
