(function () {
  'use strict';
  var core = window.CalcCore;

  /* ------------------------------------------------------------------ state */
  var expr = '';
  var lastValue = null;
  var justEvaluated = false;
  var lastShown = '0';

  var elExpr = document.getElementById('expr');
  var elResult = document.getElementById('result');

  function pretty(s) {
    return s.replace(/-/g, '\u2212');
  }

  function fit(el) {
    el.style.fontSize = '';
    var size = parseFloat(getComputedStyle(el).fontSize);
    var guard = 0;
    while (el.scrollWidth > el.clientWidth + 1 && size > 20 && guard < 60) {
      size -= 2;
      el.style.fontSize = size + 'px';
      guard++;
    }
  }

  function render() {
    if (!expr) {
      elExpr.textContent = '';
      elResult.textContent = '0';
      lastShown = '0';
      fit(elResult);
      return;
    }
    elExpr.textContent = pretty(expr) + (justEvaluated ? ' =' : '');
    var r = core.evaluateExpression(expr);
    if (r.ok) {
      lastShown = core.formatNumber(r.value);
      elResult.textContent = lastShown;
    } else {
      elResult.textContent = lastShown;
    }
    fit(elResult);
  }

  function shake() {
    elResult.classList.remove('shake');
    void elResult.offsetWidth;
    elResult.classList.add('shake');
    if (navigator.vibrate) navigator.vibrate(30);
  }

  /* ---------------------------------------------------------------- keypad */
  function lastChar() { return expr.slice(-1); }
  function isOpChar(c) { return c === '+' || c === '-' || c === '\u00D7' || c === '\u00F7'; }

  function press(k) {
    if (k === 'AC') { expr = ''; justEvaluated = false; lastValue = null; render(); return; }
    if (k === 'BACK') {
      justEvaluated = false;
      expr = expr.slice(0, -1);
      render();
      return;
    }
    if (k === 'EQ') {
      if (!expr) return;
      var r = core.evaluateExpression(expr);
      if (!r.ok) { shake(); return; }
      lastValue = r.value;
      justEvaluated = true;
      render();
      return;
    }
    if (k === 'PAREN') { insertParen(); return; }
    if (k === '%') { insertPercent(); return; }
    if (isOpChar(k)) { insertOp(k); return; }
    if (k === '.') { insertDot(); return; }
    if (/^[0-9]$/.test(k)) { insertDigit(k); return; }
  }

  function insertDigit(d) {
    if (justEvaluated) { expr = ''; justEvaluated = false; }
    var c = lastChar();
    if (c === ')' || c === '%') expr += '\u00D7';
    expr += d;
    render();
  }

  function insertOp(op) {
    if (justEvaluated) {
      expr = lastValue === null ? '0' : core.formatNumber(lastValue);
      justEvaluated = false;
    }
    if (!expr) {
      if (op === '-') { expr = '-'; render(); }
      return;
    }
    var c = lastChar();
    if (c === '.') { expr = expr.slice(0, -1); c = lastChar(); }
    if (c === '(') {
      if (op === '-') { expr += '-'; render(); }
      return;
    }
    if (isOpChar(c)) {
      var rest = expr.slice(0, -1);
      if (rest === '') { expr = op === '-' ? '-' : ''; render(); return; }
      expr = rest + op;
      render();
      return;
    }
    expr += op;
    render();
  }

  function insertDot() {
    if (justEvaluated) { expr = ''; justEvaluated = false; }
    var seg = expr.split(/[+\-\u00D7\u00F7()%]/).pop();
    if (seg.indexOf('.') >= 0) return;
    if (seg === '') expr += '0.';
    else expr += '.';
    render();
  }

  function insertPercent() {
    if (!expr) return;
    if (/[0-9)]/.test(lastChar())) { expr += '%'; render(); }
  }

  function insertParen() {
    if (justEvaluated) { expr = ''; justEvaluated = false; }
    var open = (expr.match(/\(/g) || []).length;
    var close = (expr.match(/\)/g) || []).length;
    var c = lastChar();
    if (!expr || isOpChar(c) || c === '(') expr += '(';
    else if (open > close) expr += ')';
    else expr += '\u00D7(';
    render();
  }

  var keys = document.querySelectorAll('.key');
  Array.prototype.forEach.call(keys, function (btn) {
    btn.addEventListener('click', function () { press(btn.dataset.k); });
  });

  document.addEventListener('keydown', function (e) {
    if (!document.getElementById('voiceSheet').hidden) return;
    if (!document.getElementById('bgSheet').hidden) return;
    var k = e.key;
    if (/^[0-9]$/.test(k)) press(k);
    else if (k === '.') press('.');
    else if (k === '+') press('+');
    else if (k === '-') press('-');
    else if (k === '*') press('\u00D7');
    else if (k === '/') press('\u00F7');
    else if (k === '%') press('%');
    else if (k === '(' || k === ')') { expr += k; render(); }
    else if (k === 'Enter' || k === '=') press('EQ');
    else if (k === 'Backspace') press('BACK');
    else if (k === 'Escape') press('AC');
    else return;
    e.preventDefault();
  });

  /* ------------------------------------------------------------ voice sheet */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var session = null;                 // the one live recognition session, or null

  var voiceSheet = document.getElementById('voiceSheet');
  var heardEl = document.getElementById('heard');
  var parsedExpr = document.getElementById('parsedExpr');
  var parsedRes = document.getElementById('parsedRes');
  var voiceState = document.getElementById('voiceState');
  var micBig = document.getElementById('micBig');
  var voiceApply = document.getElementById('voiceApply');

  function setState(t) { voiceState.textContent = t; }

  function updateParsed() {
    var txt = heardEl.value.trim();
    if (!txt) {
      parsedExpr.textContent = '\u2014';
      parsedRes.textContent = '';
      voiceApply.disabled = true;
      voiceApply.style.opacity = '.45';
      return;
    }
    var r = core.computeText(txt);
    if (r.ok) {
      parsedExpr.textContent = pretty(r.expression);
      parsedRes.textContent = '= ' + r.display;
      voiceApply.disabled = false;
      voiceApply.style.opacity = '1';
    } else {
      parsedExpr.textContent = r.expression ? pretty(r.expression) : '\u0645\u0634 \u0641\u0627\u0647\u0645 \u0627\u0644\u062D\u0633\u0628\u0629';
      parsedRes.textContent = '';
      voiceApply.disabled = true;
      voiceApply.style.opacity = '.45';
    }
  }

  /* iOS will not restart a recognition object it has already used, and a start that lands
     while the previous one is still closing down silently does nothing. So: tear down the old
     object, always build a new one, and never leave the button stuck when events stop coming. */
  function teardown() {
    var s = session;
    session = null;
    micBig.classList.remove('listening');
    if (!s) return;
    var r = s.rec;
    try { r.onstart = null; r.onresult = null; r.onerror = null; r.onend = null; } catch (e) {}
    try { r.abort(); } catch (e) {}
    try { r.stop(); } catch (e) {}
  }

  function openVoice() {
    voiceSheet.hidden = false;
    heardEl.value = '';
    updateParsed();
    if (!SR) {
      setState('\u0627\u0644\u0645\u062A\u0635\u0641\u062D \u062F\u0647 \u0645\u0634 \u0628\u064A\u062F\u0639\u0645 \u0627\u0644\u062A\u0633\u062C\u064A\u0644. \u0627\u0643\u062A\u0628 \u0627\u0644\u062D\u0633\u0628\u0629 \u0628\u0627\u0644\u064A\u062F.');
      micBig.style.display = 'none';
      heardEl.focus();
      return;
    }
    micBig.style.display = '';
    startListening(0);
  }

  function closeVoice() {
    teardown();
    voiceSheet.hidden = true;
  }

  function finishSession(s) {
    if (s.ended) return;
    s.ended = true;
    if (session === s) session = null;
    micBig.classList.remove('listening');
    var text = heardEl.value.trim();
    if (!text && s.prevText) {
      heardEl.value = s.prevText;
      updateParsed();
      text = s.prevText;
    }
    if (s.errored) return;
    if (text) setState('\u0639\u062F\u0651\u0644 \u0627\u0644\u0643\u0644\u0627\u0645 \u0644\u0648 \u0645\u062D\u062A\u0627\u062C \u0648\u0627\u0636\u063A\u0637 \u0627\u062D\u0633\u0628');
    else setState('\u0645\u0634 \u0633\u0645\u0639\u062A \u062D\u0627\u062C\u0629\u060C \u062F\u0648\u0633 \u0648\u062C\u0631\u0628 \u062A\u0627\u0646\u064A.');
  }

  function retryStart(attempt) {
    teardown();
    if (attempt >= 2) {
      setState('\u0627\u0644\u0645\u0627\u064A\u0643 \u0645\u0634 \u0628\u064A\u0628\u062F\u0623. \u062F\u0648\u0633 \u0627\u0644\u0632\u0631\u0627\u0631 \u062A\u0627\u0646\u064A\u060C \u0623\u0648 \u0627\u0643\u062A\u0628 \u0627\u0644\u062D\u0633\u0628\u0629.');
      return;
    }
    setState('\u0628\u062C\u0647\u0632 \u0627\u0644\u0645\u0627\u064A\u0643\u2026');
    setTimeout(function () { startListening(attempt + 1); }, 280);
  }

  function startListening(attempt) {
    if (!SR) return;
    teardown();
    var rec;
    try { rec = new SR(); } catch (e) { setState('\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u0634\u063A\u0644 \u0627\u0644\u0645\u0627\u064A\u0643.'); return; }
    rec.lang = 'ar-EG';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    var s = {
      rec: rec, started: false, ended: false, errored: false,
      final: '', prevText: heardEl.value.trim(), t0: Date.now()
    };
    session = s;
    micBig.classList.add('listening');
    setState('\u0628\u062A\u0643\u0644\u0645\u2026 \u0642\u0648\u0644 \u0627\u0644\u062D\u0633\u0628\u0629');

    rec.onstart = function () {
      if (session !== s) return;
      s.started = true;
      setState('\u0628\u062A\u0643\u0644\u0645\u2026 \u0642\u0648\u0644 \u0627\u0644\u062D\u0633\u0628\u0629');
    };

    rec.onresult = function (ev) {
      if (session !== s) return;
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) s.final += t + ' ';
        else interim += t;
      }
      heardEl.value = (s.final + interim).trim();
      updateParsed();
    };

    rec.onerror = function (ev) {
      if (session !== s) return;
      var code = ev && ev.error;
      if (code === 'aborted') return;
      s.errored = true;
      var msg = {
        'not-allowed': '\u0645\u062D\u062A\u0627\u062C \u062A\u0633\u0645\u062D \u0628\u0627\u0644\u0645\u0627\u064A\u0643 \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0645\u062A\u0635\u0641\u062D.',
        'service-not-allowed': '\u0627\u0644\u062A\u0633\u062C\u064A\u0644 \u0645\u0634 \u0645\u062A\u0627\u062D \u0641\u064A \u0627\u0644\u0645\u062A\u0635\u0641\u062D \u062F\u0647.',
        'no-speech': '\u0645\u0634 \u0633\u0645\u0639\u062A \u062D\u0627\u062C\u0629\u060C \u062F\u0648\u0633 \u0648\u062C\u0631\u0628 \u062A\u0627\u0646\u064A.',
        'audio-capture': '\u0645\u0641\u064A\u0634 \u0645\u0627\u064A\u0643 \u0645\u062A\u0627\u062D.',
        'network': '\u0645\u062D\u062A\u0627\u062C \u0646\u062A \u0644\u0644\u062A\u0633\u062C\u064A\u0644. \u0627\u0643\u062A\u0628 \u0627\u0644\u062D\u0633\u0628\u0629 \u0628\u062F\u0644 \u0645\u0627 \u062A\u0642\u0648\u0644\u0647\u0627.'
      }[code];
      if (msg === undefined) msg = '\u062D\u0635\u0644\u062A \u0645\u0634\u0643\u0644\u0629 \u0641\u064A \u0627\u0644\u062A\u0633\u062C\u064A\u0644.';
      if (msg) setState(msg);
      finishSession(s);
    };

    rec.onend = function () {
      if (session !== s) return;
      finishSession(s);
    };

    try {
      rec.start();
    } catch (e) {
      retryStart(attempt);
      return;
    }

    setTimeout(function () {
      if (session === s && !s.started && !s.ended) retryStart(attempt);
    }, 2500);
  }

  micBig.addEventListener('click', function () {
    if (session) {
      teardown();
      setState('\u0648\u0642\u0641\u062A \u0627\u0644\u062A\u0633\u062C\u064A\u0644. \u062F\u0648\u0633 \u062A\u0627\u0646\u064A \u0644\u0648 \u0639\u0627\u064A\u0632 \u062A\u0642\u0648\u0644\u0647\u0627 \u0645\u0646 \u062C\u062F\u064A\u062F.');
      return;
    }
    startListening(0);
  });

  heardEl.addEventListener('input', updateParsed);

  voiceApply.addEventListener('click', function () {
    var r = core.computeText(heardEl.value.trim());
    if (!r.ok) return;
    expr = r.expression.replace(/\s+/g, '');
    justEvaluated = false;
    var e = core.evaluateExpression(expr);
    if (e.ok) { lastValue = e.value; justEvaluated = true; }
    closeVoice();
    render();
  });

  document.getElementById('voiceCancel').addEventListener('click', closeVoice);
  document.getElementById('voiceCancel2').addEventListener('click', closeVoice);
  document.getElementById('micBar').addEventListener('click', openVoice);

  /* --------------------------------------------------------------- backdrop */
  var PRESETS = [
    { id: 'black', name: '\u0623\u0633\u0648\u062F', css: '#000' },
    { id: 'graphite', name: '\u062C\u0631\u0627\u0641\u064A\u062A', css: 'linear-gradient(160deg,#3a3a3c 0%,#111113 55%,#000 100%)' },
    { id: 'ocean', name: '\u0628\u062D\u0631', css: 'linear-gradient(160deg,#0b2545 0%,#134074 45%,#04101c 100%)' },
    { id: 'violet', name: '\u0628\u0646\u0641\u0633\u062C\u064A', css: 'linear-gradient(160deg,#2b1055 0%,#1a0b2e 55%,#05010a 100%)' },
    { id: 'forest', name: '\u0623\u062E\u0636\u0631', css: 'linear-gradient(160deg,#0f2027 0%,#203a43 50%,#07100f 100%)' },
    { id: 'warm', name: '\u0646\u0628\u064A\u062A\u064A', css: 'linear-gradient(160deg,#4a1d1f 0%,#2a0f11 55%,#0b0405 100%)' }
  ];

  var bgEl = document.getElementById('bg');
  var scrimEl = document.getElementById('scrim');
  var bgSheet = document.getElementById('bgSheet');
  var swatches = document.getElementById('swatches');
  var photoInput = document.getElementById('photoInput');
  var photoUrl = null;
  var current = { type: 'preset', id: 'black' };

  PRESETS.forEach(function (p) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'sw';
    b.dataset.id = p.id;
    b.style.background = p.css;
    b.setAttribute('aria-label', p.name);
    b.addEventListener('click', function () {
      current = { type: 'preset', id: p.id };
      saveBg();
      paint();
      bgSheet.hidden = true;
    });
    swatches.appendChild(b);
  });

  function saveBg() {
    try { localStorage.setItem('calc.bg', JSON.stringify(current)); } catch (e) {}
  }

  function paint() {
    if (current.type === 'photo' && photoUrl) {
      bgEl.style.background = '#000 url("' + photoUrl + '") center / cover no-repeat';
      scrimEl.classList.add('on');
    } else {
      var p = PRESETS.filter(function (x) { return x.id === current.id; })[0] || PRESETS[0];
      bgEl.style.background = p.css;
      scrimEl.classList.toggle('on', p.id !== 'black');
    }
    Array.prototype.forEach.call(swatches.children, function (b) {
      b.classList.toggle('sel', current.type === 'preset' && b.dataset.id === current.id);
    });
  }

  /* --- tiny IndexedDB store for the photo --- */
  function idb() {
    return new Promise(function (res, rej) {
      var req = indexedDB.open('calc-bg', 1);
      req.onupgradeneeded = function () { req.result.createObjectStore('blobs'); };
      req.onsuccess = function () { res(req.result); };
      req.onerror = function () { rej(req.error); };
    });
  }
  function idbPut(key, blob) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('blobs', 'readwrite');
        tx.objectStore('blobs').put(blob, key);
        tx.oncomplete = function () { res(); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  function idbGet(key) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('blobs', 'readonly');
        var q = tx.objectStore('blobs').get(key);
        q.onsuccess = function () { res(q.result); };
        q.onerror = function () { rej(q.error); };
      });
    });
  }

  function compressImage(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var scale = Math.min(1, maxSide / Math.max(w, h));
        var c = document.createElement('canvas');
        c.width = Math.round(w * scale);
        c.height = Math.round(h * scale);
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('encode')); }, 'image/jpeg', quality);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }

  photoInput.addEventListener('change', function () {
    var f = photoInput.files && photoInput.files[0];
    if (!f) return;
    compressImage(f, 1600, 0.82).then(function (blob) {
      return idbPut('photo', blob).then(function () {
        if (photoUrl) URL.revokeObjectURL(photoUrl);
        photoUrl = URL.createObjectURL(blob);
        current = { type: 'photo' };
        saveBg();
        paint();
        bgSheet.hidden = true;
      });
    }).catch(function () {
      alert('\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u0633\u062A\u062E\u062F\u0645 \u0627\u0644\u0635\u0648\u0631\u0629 \u062F\u064A. \u062C\u0631\u0628 \u0635\u0648\u0631\u0629 \u062A\u0627\u0646\u064A\u0629.');
    }).then(function () { photoInput.value = ''; });
  });

  document.getElementById('btnBg').addEventListener('click', function () { bgSheet.hidden = false; });
  document.getElementById('bgClose').addEventListener('click', function () { bgSheet.hidden = true; });
  bgSheet.addEventListener('click', function (e) { if (e.target === bgSheet) bgSheet.hidden = true; });
  voiceSheet.addEventListener('click', function (e) { if (e.target === voiceSheet) closeVoice(); });

  // restore the remembered background
  (function restore() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('calc.bg') || 'null'); } catch (e) {}
    if (saved && saved.type === 'photo') {
      current = { type: 'photo' };
      idbGet('photo').then(function (blob) {
        if (!blob) { current = { type: 'preset', id: 'black' }; paint(); return; }
        photoUrl = URL.createObjectURL(blob);
        paint();
      }).catch(function () { current = { type: 'preset', id: 'black' }; paint(); });
    } else if (saved && saved.type === 'preset') {
      current = { type: 'preset', id: saved.id };
      paint();
    } else {
      paint();
    }
  })();

  /* ------------------------------------------------------------- test hooks */
  window.__calc = {
    press: press,
    getExpr: function () { return expr; },
    setExpr: function (v) { expr = v; justEvaluated = false; render(); },
    applyHeard: function (text) {
      heardEl.value = text;
      updateParsed();
      voiceApply.click();
    },
    openVoice: openVoice,
    closeVoice: closeVoice,
    state: function () { return { expr: expr, shown: elResult.textContent, lastValue: lastValue }; },
    hasSR: !!SR
  };

  render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})();
