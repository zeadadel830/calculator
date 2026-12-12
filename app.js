(function () {
  'use strict';
  var BUILD = 'v8';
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
      addHistory(pretty(expr), lastShown);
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

  /* ------------------------------------------------------------ voice
     iOS Safari will not restart webkitSpeechRecognition in the same document: the second
     session often starts (onstart fires) and then no audio ever arrives. So each session
     gets its own throwaway document inside a hidden iframe, written and started
     synchronously inside the tap so the user gesture still applies, and destroyed after,
     which also releases the mic. One tap on the bar is listening; there is no second tap. */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var frame = null;
  var session = null;
  var heardText = '';

  var voiceBar = document.getElementById('voiceBar');
  var voiceText = document.getElementById('voiceText');
  var voiceIcon = document.getElementById('voiceIcon');
  var voiceEditBtn = document.getElementById('voiceEditBtn');
  var voiceCloseBtn = document.getElementById('voiceCloseBtn');
  var voiceMain = document.getElementById('voiceMain');

  var voiceSheet = document.getElementById('voiceSheet');
  var heardEl = document.getElementById('heard');
  var parsedExpr = document.getElementById('parsedExpr');
  var parsedRes = document.getElementById('parsedRes');
  var voiceApply = document.getElementById('voiceApply');

  var START_DEADLINE = 1500;    // accepted but never started
  var RESULT_DEADLINE = 4200;   // started but nothing heard
  var QUIET_MS = 3000;          // no new words at all for this long -> close and compute
  var NO_PROGRESS_MS = 8000;    // words keep churning but never get longer -> give up

  function bar(state, text) {
    voiceBar.dataset.state = state;
    voiceText.textContent = text;
    voiceIcon.style.display = (state === 'listening' || state === 'idle') ? '' : 'none';
    voiceEditBtn.hidden = !(state === 'heard' || state === 'error');
    voiceCloseBtn.hidden = (state === 'idle');
  }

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
      parsedRes.style.color = '';
      voiceApply.disabled = false;
      voiceApply.style.opacity = '1';
    } else if (r.error === 'incomplete') {
      parsedExpr.textContent = r.expression ? pretty(r.expression) : '';
      parsedRes.textContent = '\u0643\u0645\u0651\u0644 \u0627\u0644\u062D\u0633\u0628\u0629';   // «كمّل الحسبة»
      parsedRes.style.color = '#ffd60a';
      voiceApply.disabled = true;
      voiceApply.style.opacity = '.45';
    } else {
      parsedExpr.textContent = r.expression ? pretty(r.expression) : '\u0645\u0634 \u0641\u0627\u0647\u0645 \u0627\u0644\u062D\u0633\u0628\u0629';
      parsedRes.textContent = '';
      parsedRes.style.color = '';
      voiceApply.disabled = true;
      voiceApply.style.opacity = '.45';
    }
  }

  /* ---- the speech document that lives inside the throwaway iframe ---- */
  var SR_DOC = '<!doctype html><meta charset="utf-8"><title>sr</title><script>' +
    '(function(){' +
    'var rec=null,allText="",quiet=null,finished=false,last="";' +
    'function post(m){try{parent.postMessage(Object.assign({__sr:1},m),"*")}catch(e){}}' +
    'function armQuiet(ms){try{clearTimeout(quiet)}catch(e){}quiet=setTimeout(function(){done()},ms||1200)}' +

    'window.__start=function(lang){' +
    'try{' +
    'var SR=window.SpeechRecognition||window.webkitSpeechRecognition;' +
    'if(!SR){post({t:"error",error:"unsupported"});return}' +
    'rec=new SR();' +
    'rec.lang=lang||"ar-EG";rec.interimResults=true;rec.continuous=true;rec.maxAlternatives=1;' +
    'rec.onstart=function(){post({t:"start"})};' +
    'rec.onresult=function(ev){' +
    'var fin="",int="";' +
    'for(var i=ev.resultIndex;i<ev.results.length;i++){var r=ev.results[i];if(r.isFinal){fin+=r[0].transcript+" "}else{int+=r[0].transcript}}' +
    'if(fin)allText=(allText+" "+fin).replace(/\\s+/g," ").trim();' +
    'var live=(allText+" "+(int||"")).replace(/\\s+/g," ").trim();' +
    'last=live;' +
    'post({t:"result",final:fin,interim:int,text:live})};' +
    'rec.onerror=function(e){post({t:"error",error:(e&&e.error)||"unknown"})};' +
    'rec.onend=function(){post({t:"end"})};' +
    'rec.start();' +
    '}catch(e){post({t:"error",error:"exception"})}' +
    '};' +
    'window.__stop=function(){try{if(rec){rec.onend=null;rec.onerror=null;rec.onresult=null;rec.abort()}}catch(e){}}' +
    '})();' +
    '<\/script>';

  function dropFrame() {
    if (!frame) return;
    try { if (frame.contentWindow.__stop) frame.contentWindow.__stop(); } catch (e) {}
    try { frame.src = 'about:blank'; } catch (e) {}
    try { if (frame.parentNode) frame.parentNode.removeChild(frame); } catch (e) {}
    frame = null;
  }

  function newFrame() {
    dropFrame();
    var f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(f);
    var doc = f.contentDocument || f.contentWindow.document;
    doc.open();
    doc.write(SR_DOC);
    doc.close();
    frame = f;
    return f;
  }

  function errText(code) {
    var m = {
      'not-allowed': '\u0645\u062D\u062A\u0627\u062C \u062A\u0633\u0645\u062D \u0628\u0627\u0644\u0645\u0627\u064A\u0643',
      'service-not-allowed': '\u0627\u0644\u062A\u0633\u062C\u064A\u0644 \u0645\u0634 \u0645\u062A\u0627\u062D \u0641\u064A \u0627\u0644\u0645\u062A\u0635\u0641\u062D',
      'audio-capture': '\u0645\u0641\u064A\u0634 \u0645\u0627\u064A\u0643 \u0645\u062A\u0627\u062D',
      'network': '\u0645\u062D\u062A\u0627\u062C \u0646\u062A \u0644\u0644\u062A\u0633\u062C\u064A\u0644',
      'no-speech': '\u0645\u0633\u0645\u0639\u062A\u0634 \u062D\u0627\u062C\u0629',
      'unsupported': '\u0627\u0644\u0645\u062A\u0635\u0641\u062D \u062F\u0647 \u0645\u0634 \u0628\u064A\u062F\u0639\u0645 \u0627\u0644\u062A\u0633\u062C\u064A\u0644',
      'exception': '\u062D\u0635\u0644\u062A \u0645\u0634\u0643\u0644\u0629 \u0641\u064A \u0627\u0644\u062A\u0633\u062C\u064A\u0644'
    }[code];
    return m || '\u062D\u0635\u0644\u062A \u0645\u0634\u0643\u0644\u0629 \u0641\u064A \u0627\u0644\u062A\u0633\u062C\u064A\u0644';
  }

  function clearTimers(s) {
    try { clearTimeout(s.tStart); } catch (e) {}
    try { clearTimeout(s.tResult); } catch (e) {}
    try { clearTimeout(s.tMax); } catch (e) {}
    try { clearInterval(s.watch); } catch (e) {}
  }

  function fail(why) {
    session = null;
    dropFrame();
    bar('error', why + ' \u2014 \u062F\u0648\u0633 \u0648\u062C\u0631\u0628 \u062A\u0627\u0646\u064A');
  }

  function retrySession(s, why) {
    clearTimers(s);
    if (session === s) session = null;
    dropFrame();
    if (s.attempt === 0) { setTimeout(function () { startVoice(1); }, 120); return; }
    fail(why);
  }

  function startVoice(attempt) {
    if (!SR) { bar('error', '\u0627\u0644\u0645\u062A\u0635\u0641\u062D \u062F\u0647 \u0645\u0634 \u0628\u064A\u062F\u0639\u0645 \u0627\u0644\u062A\u0633\u062C\u064A\u0644'); return; }
    dropFrame();
    session = null;
    heardText = '';
    bar('listening', attempt > 0
      ? '\u0628\u062D\u0627\u0648\u0644 \u062A\u0627\u0646\u064A\u2026 \u0642\u0648\u0644 \u0627\u0644\u062D\u0633\u0628\u0629'
      : '\u0628\u062A\u0633\u0645\u0639\u0643\u2026 \u0642\u0648\u0644 \u0627\u0644\u062D\u0633\u0628\u0629');

    var s = { attempt: attempt, started: false, final: '', interim: '', live: '',
              lastGrowAt: Date.now(), lastChangeAt: Date.now(), t0: Date.now(),
              prev: { expr: expr, justEvaluated: justEvaluated, lastValue: lastValue } };
    session = s;

    var f;
    try { f = newFrame(); } catch (e) { fail('\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u0641\u062A\u062D \u0627\u0644\u062A\u0633\u062C\u064A\u0644'); return; }
    try {
      if (typeof f.contentWindow.__start === 'function') f.contentWindow.__start('ar-EG');
      else f.addEventListener('load', function () {
        try { f.contentWindow.__start('ar-EG'); } catch (e) {}
      });
    } catch (e) {}

    s.tStart = setTimeout(function () {
      if (session !== s || s.started) return;
      retrySession(s, '\u0627\u0644\u0645\u0627\u064A\u0643 \u0645\u0634 \u0628\u064A\u0628\u062F\u0623');
    }, START_DEADLINE);

    s.tResult = setTimeout(function () {
      if (session !== s) return;
      if (s.live || s.final || s.interim) return;   // he is talking: the silence timer decides
      retrySession(s, '\u0645\u0633\u0645\u0639\u062A\u0634 \u062D\u0627\u062C\u0629');
    }, RESULT_DEADLINE);

    s.tMax = setTimeout(function () {
      if (session !== s) return;
      finishSession(s, s.live || s.final || s.interim);
    }, 30000);

    // the page closes the session, not the recogniser: whatever the engine does with
    // finals or continuous mode, silence is measured here and dropping the frame ends the mic
    s.watch = setInterval(function () {
      if (session !== s) { clearInterval(s.watch); return; }
      var now = Date.now();
      var quiet = now - s.lastChangeAt >= QUIET_MS;
      var stuck = now - s.lastGrowAt >= NO_PROGRESS_MS;
      if (!quiet && !stuck) return;
      clearInterval(s.watch);
      finishSession(s, s.live || s.final || s.interim);
    }, 250);
  }

  function stopVoice() {
    var s = session;
    if (s) {
      var said = (s.final || s.interim || '').trim();
      if (said) { finishSession(s, said); return; }
    }
    session = null;
    if (s) clearTimers(s);
    dropFrame();
    if (heardText) bar('heard', '\u0633\u0645\u0639\u062A: ' + heardText);
    else bar('idle', '\u0642\u0648\u0644 \u0627\u0644\u062D\u0633\u0628\u0629 \u0628\u0627\u0644\u0635\u0648\u062A');
  }

  function finishSession(s, text) {
    clearTimers(s);
    if (session === s) session = null;
    dropFrame();
    text = (text || '').trim();
    if (!text) text = (s.final || s.interim || s.live || '').trim();
    if (!text) { fail('\u0645\u0633\u0645\u0639\u062A\u0634 \u062D\u0627\u062C\u0629'); return; }
    heardText = text;
    var r = core.computeText(text);
    if (r.ok) {
      expr = r.expression.replace(/\s+/g, '');
      justEvaluated = true;
      render();
      addHistory(pretty(expr), r.display);
      bar('heard', '\u0633\u0645\u0639\u062A: ' + (r.expression === String(r.display) ? r.display : pretty(r.expression) + ' = ' + r.display));
    } else {
      // stopped on an operator or on half a number, or plainly unparseable: never commit a
      // result that only looks plausible, and never let it into the history
      var inc = r.error === 'incomplete';
      // the live preview may already have shown a number from the part he did say: put the
      // screen back where it was, so nothing looks like a finished total
      if (s.prev) { expr = s.prev.expr; justEvaluated = s.prev.justEvaluated; lastValue = s.prev.lastValue; render(); }
      bar('error', (inc ? '\u0643\u0645\u0651\u0644 \u0627\u0644\u062D\u0633\u0628\u0629: ' : '\u0633\u0645\u0639\u062A: ') + text);
      openSheet(text);
    }
  }

  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.__sr !== 1) return;
    var s = session;
    if (!s) return;
    if (d.t === 'start') {
      s.started = true;
      clearTimeout(s.tStart);
    } else if (d.t === 'result') {
      if (d.final) s.final = (s.final + ' ' + d.final).trim();
      if (d.interim) s.interim = d.interim.trim();
      var live = (d.text || '').trim() || (s.final + ' ' + s.interim).trim();
      if (live) {
        if (live !== s.live) s.lastChangeAt = Date.now();
        if (live.length > (s.live || '').length) s.lastGrowAt = Date.now();
        s.live = live;
        var r = core.computeText(live);
        if (r.ok) {
          expr = r.expression.replace(/\s+/g, '');
          justEvaluated = true;
          render();
          bar('listening', '\u0628\u062A\u0633\u0645\u0639\u0643\u2026 ' + (r.expression === String(r.display) ? r.display : pretty(r.expression) + ' = ' + r.display));
        }
      }
    } else if (d.t === 'done') {
      finishSession(s, d.text || s.final || s.interim);
    } else if (d.t === 'end') {
      s.engineEnded = true;   // the page decides when it is over, from the last new words
    } else if (d.t === 'error') {
      var code = d.error;
      if (code === 'aborted') return;
      clearTimers(s);
      if (session === s) session = null;
      dropFrame();
      if (code === 'no-speech' && s.attempt === 0) { startVoice(1); return; }
      fail(errText(code));
    } else if (d.t === 'end') {
      finishSession(s, s.final);
    }
  });

  /* ---- correction editor ---- */
  function openSheet(text) {
    voiceSheet.hidden = false;
    heardEl.value = text || '';
    updateParsed();
    try { heardEl.focus(); } catch (e) {}
  }
  function closeSheet() { voiceSheet.hidden = true; }

  voiceMain.addEventListener('click', function () {
    if (session) { stopVoice(); return; }
    startVoice(0);
  });
  voiceCloseBtn.addEventListener('click', function () {
    var s = session;
    session = null;
    if (s) clearTimers(s);
    dropFrame();
    heardText = '';
    bar('idle', '\u0642\u0648\u0644 \u0627\u0644\u062D\u0633\u0628\u0629 \u0628\u0627\u0644\u0635\u0648\u062A');
  });
  voiceEditBtn.addEventListener('click', function () { openSheet(heardText); });

  heardEl.addEventListener('input', updateParsed);
  document.getElementById('voiceCancel').addEventListener('click', closeSheet);
  document.getElementById('voiceCancel2').addEventListener('click', closeSheet);
  voiceSheet.addEventListener('click', function (e) { if (e.target === voiceSheet) closeSheet(); });

  voiceApply.addEventListener('click', function () {
    var r = core.computeText(heardEl.value.trim());
    if (!r.ok) return;
    expr = r.expression.replace(/\s+/g, '');
    var e = core.evaluateExpression(expr);
    justEvaluated = !!e.ok;
    lastValue = e.ok ? e.value : lastValue;
    heardText = heardEl.value.trim();
    closeSheet();
    render();
    if (e.ok) addHistory(pretty(expr), core.formatNumber(e.value));
    bar('heard', '\u0633\u0645\u0639\u062A: ' + (r.expression === String(r.display) ? r.display : pretty(r.expression) + ' = ' + r.display));
  });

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

  /* keep the sheet above the iPhone keyboard */
  (function () {
    var vv = window.visualViewport;
    if (!vv) return;
    function sync() {
      var kb = Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
      document.documentElement.style.setProperty('--kb', Math.round(kb) + 'px');
    }
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    sync();
  })();


  /* ---------------------------------------------------------------- history
     Every finished calculation is kept on the device. AC never touches it. */
  var HIST_KEY = 'calc.history';
  var HIST_MAX = 100;
  var histSheet = document.getElementById('histSheet');
  var histList = document.getElementById('histList');

  function loadHistory() {
    try {
      var raw = localStorage.getItem(HIST_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveHistory(list) {
    try { localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(0, HIST_MAX))); } catch (e) {}
  }

  function addHistory(exprText, resultText) {
    if (!exprText || !resultText) return;
    var list = loadHistory();
    var top = list[0];
    if (top && top.e === exprText && top.r === resultText && (Date.now() - top.t) < 4000) return;
    list.unshift({ e: exprText, r: resultText, t: Date.now() });
    saveHistory(list);
  }

  function two(n) { return n < 10 ? '0' + n : String(n); }

  function fmtWhen(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var h = d.getHours(), m = d.getMinutes();
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    var time = h12 + ':' + two(m) + ' ' + (h < 12 ? '\u0635' : '\u0645');
    if (d.toDateString() === now.toDateString()) return '\u0627\u0644\u064A\u0648\u0645 ' + time;
    var y = new Date(now.getTime() - 86400000);
    if (d.toDateString() === y.toDateString()) return '\u0623\u0645\u0633 ' + time;
    return d.getDate() + '/' + (d.getMonth() + 1) + ' \u00B7 ' + time;
  }

  function renderHistory() {
    var list = loadHistory();
    histList.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('div');
      empty.className = 'hist-empty';
      empty.textContent = '\u0645\u0641\u064A\u0634 \u062D\u0633\u0627\u0628\u0627\u062A \u0645\u062D\u0641\u0648\u0638\u0629 \u0644\u0633\u0647';
      histList.appendChild(empty);
      return;
    }
    list.forEach(function (item) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'hist-row';
      var e = document.createElement('span');
      e.className = 'hist-expr';
      e.textContent = item.e;
      var r = document.createElement('span');
      r.className = 'hist-res';
      r.textContent = '= ' + item.r;
      var w = document.createElement('span');
      w.className = 'hist-time';
      w.textContent = fmtWhen(item.t);
      row.appendChild(e);
      row.appendChild(r);
      row.appendChild(w);
      row.addEventListener('click', function () {
        expr = String(item.e || '').replace(/\s+/g, '');
        justEvaluated = false;
        var ev = core.evaluateExpression(expr);
        lastValue = ev.ok ? ev.value : lastValue;
        histSheet.hidden = true;
        render();
      });
      histList.appendChild(row);
    });
  }

  document.getElementById('btnHistory').addEventListener('click', function () {
    renderHistory();
    histSheet.hidden = false;
  });
  document.getElementById('histClose').addEventListener('click', function () { histSheet.hidden = true; });
  histSheet.addEventListener('click', function (e) { if (e.target === histSheet) histSheet.hidden = true; });
  document.getElementById('histClear').addEventListener('click', function () {
    if (!loadHistory().length) return;
    if (window.confirm('\u062A\u0645\u0633\u062D \u0643\u0644 \u0627\u0644\u062D\u0633\u0627\u0628\u0627\u062A \u0627\u0644\u0645\u062D\u0641\u0648\u0638\u0629\u061F')) {
      saveHistory([]);
      renderHistory();
    }
  });

  /* ------------------------------------------------------------- test hooks */
  window.__calc = {
    build: BUILD,
    history: function () { return loadHistory(); },
    press: press,
    getExpr: function () { return expr; },
    setExpr: function (v) { expr = v; justEvaluated = false; render(); },
    applyHeard: function (text) {
      heardEl.value = text;
      updateParsed();
      voiceApply.click();
    },
    openSheet: openSheet,
    closeSheet: closeSheet,
    startVoice: startVoice,
    voice: function () {
      return {
        state: voiceBar.dataset.state,
        text: voiceText.textContent,
        session: !!session,
        heard: heardText,
        frames: document.querySelectorAll('iframe').length
      };
    },
    state: function () { return { expr: expr, shown: elResult.textContent, lastValue: lastValue }; },
    hasSR: !!SR
  };

  render();

  var buildTag = document.getElementById('buildTag');
  if (buildTag) buildTag.textContent = BUILD;

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    var hadController = !!navigator.serviceWorker.controller;
    var refreshed = false;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
        try { reg.update(); } catch (e) {}
        setInterval(function () { try { reg.update(); } catch (e) {} }, 30 * 60 * 1000);
      }).catch(function () {});
    });
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || refreshed) return;
      refreshed = true;
      location.reload();
    });
  }
})();
