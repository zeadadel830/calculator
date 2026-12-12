/* parser.js — Egyptian-Arabic spoken math -> expression, plus a safe expression evaluator.
   No eval(). Works as a plain browser script (window.CalcCore) and as a CommonJS module (tests). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CalcCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ---------------------------------------------------------------- normalize */

  function normalize(input) {
    var t = String(input == null ? '' : input);
    // Arabic-Indic and Persian digits -> ASCII
    t = t.replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); });
    t = t.replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
    // tashkeel, tatweel
    t = t.replace(/[\u064B-\u0652\u0670\u0640]/g, '');
    // letter shapes
    t = t.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
         .replace(/\u0649/g, '\u064A')
         .replace(/\u0629/g, '\u0647')
         .replace(/\u0624/g, '\u0648')
         .replace(/\u0626/g, '\u064A');
    // symbols
    t = t.replace(/\u066A/g, '%')
         .replace(/[\u00D7\u2715\u2716]/g, '\u00D7')
         .replace(/[\u00F7\u2215]/g, '\u00F7')
         .replace(/[\u2212\u2013\u2014]/g, '-')
         .replace(/\u066B/g, '.');
    return t.toLowerCase();
  }

  /* ------------------------------------------------------------ word numbers */

  var NUM = Object.create(null);

  function addNum(value, words) {
    var list = words.split(' ');
    for (var i = 0; i < list.length; i++) if (list[i]) NUM[list[i]] = value;
  }

  addNum(0, 'صفر zero');
  addNum(1, 'واحد واحده وحده one');
  addNum(2, 'اتنين اثنين تنين two');
  addNum(3, 'تلاته تلاتا ثلاثه تلات three');
  addNum(4, 'اربعه اربع اربعة four');
  addNum(5, 'خمسه خمس five');
  addNum(6, 'سته ست six');
  addNum(7, 'سبعه سبع seven');
  addNum(8, 'تمانيه تمنيه ثمانيه eight');
  addNum(9, 'تسعه تسع nine');
  addNum(10, 'عشره عشر ten');
  addNum(11, 'حداشر احداشر حدعشر احدعشر eleven');
  addNum(12, 'اتناشر اثناشر twelve');
  addNum(13, 'تلاتاشر تلتاشر تلاتعشر thirteen');
  addNum(14, 'اربعتاشر اربعطاشر fourteen');
  addNum(15, 'خمستاشر خمسطاشر fifteen');
  addNum(16, 'ستاشر سطاشر sixteen');
  addNum(17, 'سبعتاشر سبعطاشر seventeen');
  addNum(18, 'تمنتاشر تمنطاشر تمنتاعشر eighteen');
  addNum(19, 'تسعتاشر تسعطاشر nineteen');
  addNum(20, 'عشرين عشرون twenty');
  addNum(30, 'تلاتين تلتين ثلاثين thirty');
  addNum(40, 'ربعين اربعين اربعون forty');
  addNum(50, 'خمسين خمسون fifty');
  addNum(60, 'ستين ستون sixty');
  addNum(70, 'سبعين سبعون seventy');
  addNum(80, 'تمانين تمنين ثمانين eighty');
  addNum(90, 'تسعين تسعون ninety');
  addNum(100, 'ميه مئه مائه مايه مياه hundred');
  addNum(200, 'ميتين متين مئتين مئتان twohundred');
  addNum(300, 'تلتميه تلتميت تلتمائه ثلاثميه ثلاثميت ثلاثمائه threehundred');
  addNum(400, 'ربعميه ربعميت اربعميه اربعمائه fourhundred');
  addNum(500, 'خمسميه خمسميت خمسمائه fivehundred');
  addNum(600, 'ستميه ستميت ستمائه sixhundred');
  addNum(700, 'سبعميه سبعميت سبعمائه sevenhundred');
  addNum(800, 'تمنميه تمنميت تمنمائه eighthundred');
  addNum(900, 'تسعميه تسعميت تسعمائه ninehundred');
  addNum(1000, 'الف الفا تلاف الاف الالف thousand');
  addNum(2000, 'الفين twothousand');
  addNum(1000000, 'مليون million');
  addNum(2000000, 'مليونين twomillion');
  addNum(1000000000, 'مليار billion');
  addNum(0.5, 'نص نصف half');
  addNum(0.25, 'ربع quarter');

  var IGNORE = Object.create(null);
  ('كام بكام يساوي بيساوي تساوي يساوى الناتج ناتج احسب احسبلي احسبهالي احسبهالي طلع يطلع ' +
   'الحسبه حسبه هو ايه ايه ده كده من فضلك لو سمحت معايا النهارده يساوي كام ' +
   'فتح قفل مقفول اغلاق = equals please the').split(' ').forEach(function (w) {
    if (w) IGNORE[w] = true;
  });

  var OPERATORS = Object.create(null);
  ('+ زايد زائد زود زياده جمع بلس plus add').split(' ').forEach(function (w) { OPERATORS[w] = '+'; });
  ('- ناقص ناقصه ناقس سالب طرح الا minus subtract').split(' ').forEach(function (w) { OPERATORS[w] = '-'; });
  ('\u00D7 * x \u0641\u064A ضرب مره مرات times multiply').split(' ').forEach(function (w) { OPERATORS[w] = '\u00D7'; });
  ('\u00F7 / \u0639\u0644\u064A تقسيم قسمه قسمة divide over').split(' ').forEach(function (w) { OPERATORS[w] = '\u00F7'; });

  var DECIMAL = Object.create(null);
  'فاصله نقطه فاصل بوينت point dot comma'.split(' ').forEach(function (w) { DECIMAL[w] = true; });

  /* --------------------------------------------------------------- formatting */

  function formatNumber(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '\u062E\u0637\u0623';
    if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
    var abs = Math.abs(n);
    if (abs !== 0 && (abs < 1e-9 || abs >= 1e12)) {
      return n.toExponential(6).replace(/\.?0+e/, 'e');
    }
    var s = parseFloat(n.toPrecision(12)).toString();
    return s;
  }

  /* ------------------------------------------------------ spoken -> expression */

  // "خمسماية" / "تلاتميه" / "سبعمائة": a unit word followed by a hundred suffix
  var HUNDRED_SUFFIX = ['\u0645\u0627\u064A\u0647', '\u0645\u064A\u0647', '\u0645\u0627\u0626\u0647', '\u0645\u0627\u0626\u0629', '\u0645\u064A\u062A'];

  function compositeHundred(t) {
    for (var i = 0; i < HUNDRED_SUFFIX.length; i++) {
      var suf = HUNDRED_SUFFIX[i];
      if (t.length > suf.length && t.slice(-suf.length) === suf) {
        var head = t.slice(0, -suf.length);
        if (NUM[head] !== undefined && NUM[head] >= 2 && NUM[head] <= 9) return NUM[head] * 100;
      }
    }
    return null;
  }

  function lookup(t) {
    if (NUM[t] !== undefined) return NUM[t];
    var c = compositeHundred(t);
    return c === null ? undefined : c;
  }

  function numberToken(t) {
    if (!/^[0-9][0-9.,]*$/.test(t)) return null;
    // "150,000" / "150.000" / "1,250,000": grouped thousands (a leading 0 stays decimal)
    if (/^[0-9]{1,3}(?:[.,][0-9]{3})+$/.test(t) && t.charAt(0) !== '0') {
      return parseFloat(t.replace(/[.,]/g, ''));
    }
    // "2,782.5" and "2.782,5"
    if (t.charAt(0) !== '0' && /^[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?$/.test(t)) return parseFloat(t.replace(/,/g, ''));
    if (t.charAt(0) !== '0' && /^[0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]+)?$/.test(t)) {
      return parseFloat(t.replace(/\./g, '').replace(',', '.'));
    }
    if (/^[0-9]+,[0-9]+$/.test(t)) return parseFloat(t.replace(',', '.'));
    if (/^[0-9]+(\.[0-9]+)?$/.test(t)) return parseFloat(t);
    return null;
  }

  function numWordValue(t) {
    var num = numberToken(t);
    if (num !== null) return num;
    var v = lookup(t);
    if (v !== undefined) return v;
    // "وخمسماية", "المية", "والفين": the conjunction or the article is glued on
    if (t.length > 2 && t.charAt(0) === '\u0648') {
      v = lookup(t.slice(1));
      if (v !== undefined) return v;
    }
    if (t.length > 3 && t.slice(0, 2) === '\u0627\u0644') {
      v = lookup(t.slice(2));
      if (v !== undefined) return v;
    }
    if (t.length > 4 && t.charAt(0) === '\u0648' && t.slice(1, 3) === '\u0627\u0644') {
      v = lookup(t.slice(3));
      if (v !== undefined) return v;
    }
    return null;
  }

  function parseSpoken(text) {
    var heard = String(text == null ? '' : text).trim();
    var s = normalize(heard);

    // "في المية" / "بالمية" -> percent, before "في" becomes multiply
    s = s.replace(/(^|\s)(?:\u0641\u064A|\u0628)\s*(?:\u0627\u0644)?(?:\u0645\u064A\u0647|\u0645\u0627\u0626\u0647|\u0645\u0627\u064A\u0647|\u0645\u0626\u0647)(?=\s|$)/g, '$1% ');
    s = s.replace(/\bpercent\b/g, ' % ');

    s = s.replace(/([0-9])([^\s0-9.,])/g, '$1 $2');
    s = s.replace(/([^\s0-9.,])([0-9])/g, '$1 $2');
    s = s.replace(/([+\-\u00D7\u00F7*/()%])/g, ' $1 ');

    var tokens = s.split(/\s+/).filter(function (t) { return t.length > 0; });

    var out = [];
    var acc = 0, cur = 0, started = false, dec = false;
    var last = null;      // 'num' | 'op' | '(' | ')' | '%'
    var parens = 0;
    var leftover = [];
    var incomplete = false;

    function flush() {
      if (!started) return;
      out.push(formatNumber(acc + cur));
      acc = 0; cur = 0; started = false; dec = false;
      last = 'num';
    }

    function addValue(v) {
      if (dec) {
        var digits = String(Math.abs(v)).replace(/[^0-9]/g, '') || '0';
        cur = cur + Math.abs(v) / Math.pow(10, digits.length);
        dec = false;
        started = true;
        return;
      }
      started = true;
      if (v >= 1000) { acc += (cur === 0 ? 1 : cur) * v; cur = 0; }
      else cur += v;
    }

    function pushParen(ch) {
      if (ch === '(') {
        flush();
        out.push('(');
        parens++;
        last = '(';
      } else {
        if (parens <= 0) return;
        flush();
        out.push(')');
        parens--;
        last = ')';
      }
    }

    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i].replace(/^[.,!?؟؛:]+/, '').replace(/[.,!?؟؛:]+$/, '');
      if (!t) continue;

      if (t === '\u0648' || t === 'and' || t === '\u0648\u064A') continue;   // "مية وخمسين": joiner

      if (t === '\u0642\u0648\u0633' || t === '\u0642\u0648\u0633\u064A\u0646') {   // قوس
        var prev = tokens[i - 1];
        pushParen(prev === '\u0642\u0641\u0644' || prev === '\u0645\u0642\u0641\u0648\u0644' ? ')' : '(');
        continue;
      }
      if (t === '(' || t === ')') { pushParen(t); continue; }

      if (t === '%') {
        flush();
        if (last === 'num' || last === ')') { out.push('%'); last = '%'; }
        continue;
      }

      var nv = numWordValue(t);
      if (nv !== null) { addValue(nv); continue; }

      if (DECIMAL[t]) { dec = true; continue; }

      if (OPERATORS[t]) {
        flush();
        var op = OPERATORS[t];
        if (last === null || last === 'op' || last === '(') {
          if (op === '-') { out.push('-'); last = 'op'; }
          continue;
        }
        out.push(op);
        last = 'op';
        continue;
      }

      // "٢٥ في المية من ٨٠٠": من between values means multiply
      if ((t === '\u0645\u0646' || t === 'of') && (last === 'num' || last === '%')) {
        flush();
        out.push('\u00D7');
        last = 'op';
        continue;
      }

      if (IGNORE[t]) continue;
      leftover.push(t);
    }

    if (dec && started) incomplete = true;   // «… ناقص ٢٩٠ نقطة»: a decimal point with no digits after it
    flush();
    while (out.length && (out[out.length - 1] === '+' || out[out.length - 1] === '-' ||
           out[out.length - 1] === '\u00D7' || out[out.length - 1] === '\u00F7')) {
      out.pop();
      incomplete = true;   // the sentence stopped on an operator, so it is not a calculation yet
    }
    while (parens > 0) { out.push(')'); parens--; }

    var expression = out.join(' ').replace(/\s+%\s+/g, '% ').replace(/\s+/g, ' ').trim();
    return {
      ok: /\d/.test(expression) && /[0-9]/.test(expression),
      expression: expression,
      heard: heard,
      incomplete: incomplete,
      leftover: leftover
    };
  }

  /* -------------------------------------------------------------- evaluator */

  function evaluateExpression(src) {
    if (src == null || String(src).trim() === '') return { ok: false, error: 'empty' };
    var s = normalize(String(src)).replace(/,/g, '');
    var tokens = [];
    var i = 0;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (/\s/.test(ch)) { i++; continue; }
      if (/[0-9.]/.test(ch)) {
        var j = i, buf = '';
        while (j < s.length && /[0-9.]/.test(s.charAt(j))) { buf += s.charAt(j); j++; }
        if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(buf)) return { ok: false, error: 'number' };
        tokens.push({ k: 'num', v: parseFloat(buf) });
        i = j;
        continue;
      }
      if (ch === '\u00D7' || ch === '*' || ch === 'x') { tokens.push({ k: 'op', v: '\u00D7' }); i++; continue; }
      if (ch === '\u00F7' || ch === '/') { tokens.push({ k: 'op', v: '\u00F7' }); i++; continue; }
      if (ch === '+' || ch === '-') { tokens.push({ k: 'op', v: ch }); i++; continue; }
      if (ch === '%') { tokens.push({ k: 'pct' }); i++; continue; }
      if (ch === '(') { tokens.push({ k: '(' }); i++; continue; }
      if (ch === ')') { tokens.push({ k: ')' }); i++; continue; }
      return { ok: false, error: 'char' };
    }
    if (!tokens.length) return { ok: false, error: 'empty' };

    var prec = { '+': 1, '-': 1, '\u00D7': 2, '\u00F7': 2 };
    var output = [], stack = [];
    var expectOperand = true, prevKind = null;

    for (var k = 0; k < tokens.length; k++) {
      var tk = tokens[k];
      if (tk.k === 'num') {
        if (prevKind === 'num' || prevKind === ')' || prevKind === 'pct') return { ok: false, error: 'syntax' };
        output.push(tk.v);
        expectOperand = false;
        prevKind = 'num';
      } else if (tk.k === 'pct') {
        if (expectOperand) return { ok: false, error: 'syntax' };
        var top = output[output.length - 1];
        if (typeof top !== 'number') return { ok: false, error: 'syntax' };
        // kept as a marker: "150000 - 1%" means 1% of 150000, not 0.01
        output[output.length - 1] = { pct: top };
        prevKind = 'pct';
      } else if (tk.k === '(') {
        if (prevKind === 'num' || prevKind === ')' || prevKind === 'pct') stack.push('\u00D7');
        stack.push('(');
        expectOperand = true;
        prevKind = '(';
      } else if (tk.k === ')') {
        while (stack.length && stack[stack.length - 1] !== '(') output.push(stack.pop());
        if (!stack.length) return { ok: false, error: 'paren' };
        stack.pop();
        expectOperand = false;
        prevKind = ')';
      } else {
        var op = tk.v;
        if (expectOperand) {
          if (op === '-') { stack.push('u-'); prevKind = 'op'; continue; }
          if (op === '+') { continue; }
          return { ok: false, error: 'syntax' };
        }
        while (stack.length) {
          var st = stack[stack.length - 1];
          if (st === '(') break;
          var sp = st === 'u-' ? 3 : prec[st];
          if (sp >= prec[op]) output.push(stack.pop());
          else break;
        }
        stack.push(op);
        expectOperand = true;
        prevKind = 'op';
      }
    }
    while (stack.length) {
      var rest = stack.pop();
      if (rest === '(') return { ok: false, error: 'paren' };
      output.push(rest);
    }

    function isPct(x) { return x !== null && typeof x === 'object'; }
    function val(x) { return isPct(x) ? x.pct / 100 : x; }

    var st2 = [];
    for (var q = 0; q < output.length; q++) {
      var item = output[q];
      if (typeof item === 'number' || isPct(item)) { st2.push(item); continue; }
      if (item === 'u-') {
        if (!st2.length) return { ok: false, error: 'syntax' };
        var u = st2.pop();
        st2.push(isPct(u) ? { pct: -u.pct } : -u);
        continue;
      }
      if (st2.length < 2) return { ok: false, error: 'syntax' };
      var b = st2.pop(), a = st2.pop(), r;
      if (item === '+') r = (isPct(b) && !isPct(a)) ? a + a * b.pct / 100 : val(a) + val(b);
      else if (item === '-') r = (isPct(b) && !isPct(a)) ? a - a * b.pct / 100 : val(a) - val(b);
      else if (item === '\u00D7') r = val(a) * val(b);
      else if (item === '\u00F7') {
        var den = val(b);
        if (den === 0) return { ok: false, error: 'div0' };
        r = val(a) / den;
      } else return { ok: false, error: 'syntax' };
      st2.push(r);
    }
    if (st2.length !== 1) return { ok: false, error: 'syntax' };
    var val = isPct(st2[0]) ? st2[0].pct / 100 : st2[0];
    if (!isFinite(val)) return { ok: false, error: 'div0' };
    return { ok: true, value: val, display: formatNumber(val) };
  }

  function computeText(text) {
    var p = parseSpoken(text);
    if (!p.ok) return { ok: false, heard: p.heard, expression: '', error: 'empty' };
    var r = evaluateExpression(p.expression);
    // a sentence that stops on an operator, or on a half-typed number, is not a result:
    // it must never commit a total that only looks plausible
    var inc = !!p.incomplete && r.ok;
    return {
      ok: r.ok && !inc,
      heard: p.heard,
      expression: p.expression,
      value: (r.ok && !inc) ? r.value : null,
      display: (r.ok && !inc) ? r.display : null,
      error: inc ? 'incomplete' : (r.ok ? null : (r.error || 'syntax')),
      incomplete: inc,
      leftover: p.leftover
    };
  }

  return {
    normalize: normalize,
    parseSpoken: parseSpoken,
    evaluateExpression: evaluateExpression,
    computeText: computeText,
    formatNumber: formatNumber
  };
});
