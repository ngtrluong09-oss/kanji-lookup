/* Kanji Learning — vanilla JS, no build step. Data: KANJIDIC2, JMdict (EDRDG, CC BY-SA 4.0), KanjiVG (CC BY-SA 3.0). */
(function () {
  'use strict';
  var ME_KEY = 'kanjiLookup.me';
  window.goatcounter = window.goatcounter || {};
  window.goatcounter.no_onload = true;
  var gcQueue = [], gcLastPath = '';
  function gcOwner() {
    try { return localStorage.getItem(ME_KEY) === '1'; } catch (e) { return false; }
  }
  function gcSend(opts) {
    if (window.goatcounter && typeof window.goatcounter.count === 'function') window.goatcounter.count(opts);
    else gcQueue.push(opts);
  }
  function gcFlush() {
    if (!window.goatcounter || typeof window.goatcounter.count !== 'function') return;
    var q = gcQueue.splice(0);
    for (var i = 0; i < q.length; i++) window.goatcounter.count(q[i]);
  }
  window.goatcounter.onload = function () { gcFlush(); };
  function gcPath(path) { return (gcOwner() ? '/me' : '') + path; }
  window.kanjiGc = function (path, title, isEvent) {
    var opts = { path: gcPath(path), title: title };
    if (isEvent) opts.event = true;
    gcSend(opts);
  };
  function gcPage(path, title) {
    var full = gcPath(path);
    if (full === gcLastPath) return;
    gcLastPath = full;
    gcSend({ path: full, title: title });
  }
  (function () {
    var bits = location.search.replace(/^\?/, '').split('&'), i, on = false;
    for (i = 0; i < bits.length; i++) {
      if (bits[i] === 'me=1') { try { localStorage.setItem(ME_KEY, '1'); } catch (e) {} }
      else if (bits[i] === 'me=0') { try { localStorage.removeItem(ME_KEY); } catch (e2) {} }
    }
    on = gcOwner();
    var note = document.getElementById('ownerNote');
    if (note) note.classList.toggle('hidden', !on);
  })();
  var STORE_KEY = 'kanjiLookup.v1';
  var ASK_KEY = 'kanjiLookup.ask.v1';
  var THEME_KEY = 'kanjiLookup.theme';
  /* One row per kanji (time + count). No cap: the full Jōyō list is 2,136 rows. */
  var $ = function (s) { return document.querySelector(s); };
  var DATA = [], BY = {}, current = null, view = 'search', favGroup = 'all';
  var strokeCache = {};

  /* ---------- kana / romaji ---------- */
  var KR = {
    'あ':'a','い':'i','う':'u','え':'e','お':'o','か':'ka','き':'ki','く':'ku','け':'ke','こ':'ko','が':'ga','ぎ':'gi','ぐ':'gu','げ':'ge','ご':'go',
    'さ':'sa','し':'shi','す':'su','せ':'se','そ':'so','ざ':'za','じ':'ji','ず':'zu','ぜ':'ze','ぞ':'zo','た':'ta','ち':'chi','つ':'tsu','て':'te','と':'to',
    'だ':'da','ぢ':'ji','づ':'zu','で':'de','ど':'do','な':'na','に':'ni','ぬ':'nu','ね':'ne','の':'no','は':'ha','ひ':'hi','ふ':'fu','へ':'he','ほ':'ho',
    'ば':'ba','び':'bi','ぶ':'bu','べ':'be','ぼ':'bo','ぱ':'pa','ぴ':'pi','ぷ':'pu','ぺ':'pe','ぽ':'po','ま':'ma','み':'mi','む':'mu','め':'me','も':'mo',
    'や':'ya','ゆ':'yu','よ':'yo','ら':'ra','り':'ri','る':'ru','れ':'re','ろ':'ro','わ':'wa','ゐ':'i','ゑ':'e','を':'o','ん':'n','ゔ':'vu',
    'ぁ':'a','ぃ':'i','ぅ':'u','ぇ':'e','ぉ':'o','ゃ':'ya','ゅ':'yu','ょ':'yo','ゎ':'wa'
  };
  function toHira(s) { return s.replace(/[\u30a1-\u30f6]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); }); }
  function romaji(input) {
    var s = toHira(input), out = '', i, c, n, r;
    for (i = 0; i < s.length; i++) {
      c = s[i]; n = s[i + 1];
      if (c === 'っ') {
        var nx = romaji(s.slice(i + 1, i + 3)).charAt(0);
        if (/[bcdfghjkmpqrstvwz]/.test(nx)) out += (nx === 'c' ? 't' : nx);
        continue;
      }
      if (c === 'ー') { out += out.slice(-1).replace(/[^aeiou]/, ''); continue; }
      if (n && /[ゃゅょ]/.test(n) && KR[c] && /i$/.test(KR[c])) {
        var base = KR[c].slice(0, -1), y = KR[n];
        if (/(sh|ch|j)$/.test(base)) y = y.slice(1);
        out += base + y; i++; continue;
      }
      if (n && /[ぁぃぅぇぉ]/.test(n) && KR[c]) { out += KR[c].replace(/[aeiou]$/, '') + KR[n]; i++; continue; }
      r = KR[c];
      if (c === 'ん' && n && /[あいうえおやゆよ]/.test(n)) r = "n'";
      out += (r === undefined ? c : r);
    }
    return out;
  }
  function stripAcc(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); }
  function cleanReading(r) { return r.replace(/[.\-]/g, ''); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function isKanji(c) { var p = c.codePointAt(0); return (p >= 0x4e00 && p <= 0x9fff) || (p >= 0x3400 && p <= 0x4dbf) || (p >= 0x20000 && p <= 0x2ffff) || (p >= 0xf900 && p <= 0xfaff); }

  /* ---------- speech (Web Speech API; hidden when unsupported) ---------- */
  var SPEECH = !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
  var jaVoice = null, enVoice = null, speakBtnEl = null, speakGen = 0;
  function pickVoices() {
    if (!SPEECH) return;
    var vs = speechSynthesis.getVoices() || [], i, lang;
    jaVoice = null; enVoice = null;
    for (i = 0; i < vs.length; i++) {
      lang = (vs[i].lang || '').toLowerCase();
      if (lang.indexOf('ja') === 0 && (!jaVoice || (lang.indexOf('ja-jp') === 0 && (jaVoice.lang || '').toLowerCase().indexOf('ja-jp') !== 0))) jaVoice = vs[i];
      if (lang.indexOf('en') === 0 && !enVoice) enVoice = vs[i];
    }
  }
  if (SPEECH) { pickVoices(); speechSynthesis.addEventListener('voiceschanged', pickVoices); }
  function speakBtn(lang, text, label) {
    if (!SPEECH || !text) return '';
    return '<button type="button" class="speak" data-speak="' + lang + '" data-text="' + esc(text) + '" data-label="' + esc(label) + '" aria-label="' + esc(label) + '">▶</button>';
  }
  function clearSpeak() {
    if (!speakBtnEl) return;
    speakBtnEl.classList.remove('speaking');
    speakBtnEl.textContent = '▶';
    speakBtnEl.setAttribute('aria-label', speakBtnEl.getAttribute('data-label') || 'Play');
    speakBtnEl = null;
  }
  function toggleSpeak(btn) {
    if (!SPEECH) return;
    if (speakBtnEl === btn) { speakGen++; speechSynthesis.cancel(); clearSpeak(); return; }
    var gen = ++speakGen;
    speechSynthesis.cancel();
    clearSpeak();
    speakBtnEl = btn;
    btn.classList.add('speaking');
    btn.textContent = '■';
    btn.setAttribute('aria-label', 'Stop');
    var u = new SpeechSynthesisUtterance(btn.getAttribute('data-text') || '');
    var lang = btn.getAttribute('data-speak') === 'en' ? 'en-US' : 'ja-JP';
    u.lang = lang;
    var voice = lang === 'ja-JP' ? jaVoice : enVoice;
    if (voice) u.voice = voice;
    u.onend = u.onerror = function () { if (gen === speakGen) clearSpeak(); };
    speechSynthesis.speak(u);
    window.kanjiGc('/tts', 'TTS played', true);
  }

  /* ---------- storage ---------- */
  var DEVICE_KEY = 'kanjiLookup.device';
  var GSYNC_KEY = 'kanjiLookup.gSync';
  var GTOKEN_KEY = 'kanjiLookup.gToken';
  var GEXP_KEY = 'kanjiLookup.gExp';
  var GHINT_KEY = 'kanjiLookup.gHint';
  var SYNC_AT_KEY = 'kanjiLookup.syncAt';
  var pauseSync = false;
  function deviceId() {
    var id = '';
    try { id = localStorage.getItem(DEVICE_KEY) || ''; } catch (e) { id = ''; }
    if (!id) { id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); try { localStorage.setItem(DEVICE_KEY, id); } catch (e2) { /* ignore */ } }
    return id;
  }
  function emptyStore() { return { version: 1, historyClearedAt: 0, history: [], favorites: {}, groups: [], quiz: { miss: {}, best: 0, missBy: {} } }; }
  var store = loadStore();
  function loadStore() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && typeof s === 'object') return KanjiMerge.normalizeStore(s, deviceId());
    } catch (e) { /* ignore */ }
    return emptyStore();
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
    catch (e) { alert('Could not save to this browser: ' + e.message); }
    if (!pauseSync) scheduleCloudSync();
  }
  function countBy(by) { var n = 0; Object.keys(by || {}).forEach(function (id) { n += by[id] || 0; }); return n; }
  function addHistory(k) {
    var prev = null, now = Date.now(), id = deviceId();
    store.history = store.history.filter(function (h) { if (h.k === k) { prev = h; return false; } return true; });
    var by = {};
    Object.keys((prev && prev.by) || {}).forEach(function (d) { by[d] = prev.by[d]; });
    by[id] = (by[id] || 0) + 1;
    store.history.unshift({ k: k, t: now, u: now, n: countBy(by), by: by, deleted: false });
    save();
  }
  function isFav(k) { var f = store.favorites[k]; return !!(f && !f.deleted); }
  function groupOn(f, gid) { return !!(f && f.groups && !Array.isArray(f.groups) && f.groups[gid] && f.groups[gid].on); }
  function liveGroups() { return store.groups.filter(function (g) { return g && !g.deleted; }); }
  function toggleFav(k) {
    var now = Date.now();
    var f = store.favorites[k] ? KanjiMerge.normFav(store.favorites[k]) : { t: 0, u: 0, deleted: true, groups: {} };
    if (!f.deleted) f.deleted = true;
    else { f.deleted = false; f.t = now; window.kanjiGc('/fav', 'Favorite added', true); }
    f.u = now;
    store.favorites[k] = f;
    save(); refreshStars(); if (view === 'favorites') renderFavorites();
  }
  function setGroup(k, gid, on) {
    var now = Date.now();
    var f = store.favorites[k] ? KanjiMerge.normFav(store.favorites[k]) : { t: now, u: 0, deleted: true, groups: {} };
    f.groups[gid] = { on: !!on, u: now };
    if (on) { f.deleted = false; if (!f.t) f.t = now; }
    f.u = now;
    store.favorites[k] = f;
    save(); refreshStars();
  }
  function newGroupId() { return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------- search ---------- */
  function buildIndex() {
    DATA.forEach(function (d, i) {
      d.rank = i;
      var ons = d.on.map(function (x) { return toHira(x); });
      var kuns = d.kun.map(cleanReading);
      d._kana = ons.concat(kuns);
      d._rom = d._kana.map(romaji);
      d._en = d.m.join(' ; ').toLowerCase();
      d._hv = d.hv.map(stripAcc);
      d._py = d.py.map(stripAcc);
      BY[d.k] = d;
    });
  }
  function search(q) {
    q = q.trim();
    if (!q) return DATA.slice(0, 80);
    var chars = Array.from(q).filter(isKanji);
    if (chars.length) {
      var seen = {}, out = [];
      chars.forEach(function (c) { if (BY[c] && !seen[c]) { seen[c] = 1; out.push(BY[c]); } });
      return out;
    }
    var kana = /^[\u3040-\u30ffー]+$/.test(q) ? toHira(q) : null;
    var lq = q.toLowerCase(), aq = stripAcc(q);
    var res = [];
    DATA.forEach(function (d) {
      var s = 0;
      if (kana) {
        d._kana.forEach(function (r) { if (r === kana) s = Math.max(s, 100); else if (r.indexOf(kana) === 0) s = Math.max(s, 60); });
      } else {
        d._rom.forEach(function (r) { if (r === aq) s = Math.max(s, 90); else if (aq.length > 1 && r.indexOf(aq) === 0) s = Math.max(s, 50); });
        d._hv.forEach(function (r) { if (r === aq) s = Math.max(s, 85); });
        d._py.forEach(function (r) { if (r === aq) s = Math.max(s, 80); });
        d.m.forEach(function (m) {
          var ml = m.toLowerCase();
          if (ml === lq) s = Math.max(s, 95);
          else if (new RegExp('\\b' + lq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(ml)) s = Math.max(s, 70);
          else if (lq.length > 2 && ml.indexOf(lq) >= 0) s = Math.max(s, 30);
        });
      }
      if (s) res.push([s, d]);
    });
    res.sort(function (a, b) { return b[0] - a[0] || a[1].rank - b[1].rank; });
    return res.slice(0, 150).map(function (x) { return x[1]; });
  }
  function queryStems(q) {
    var s = String(q || '').toLowerCase().replace(/^to\s+/, '').replace(/[?.!,]+/g, ' ').trim();
    var stems = stemsOf(s);
    (s.match(/[a-z']+/g) || []).forEach(function (w) {
      if (FILL[w]) return;
      var set = stemSet(w), k;
      for (k in set) stems[k] = 1;
    });
    return stems;
  }
  function isJapaneseQuery(q) {
    var raw = String(q || '').trim();
    if (/[\u3040-\u30ff\u4e00-\u9fff々]/.test(raw)) return true;
    if (/\s/.test(raw) || /^to\s+/i.test(raw)) return false;
    var token = stripAcc(raw.toLowerCase());
    if (!/^[a-z']+$/.test(token)) return false;
    var reading = false, gloss = false, i, stems = {};
    stems[token] = 1;
    for (i = 0; i < DATA.length && !(reading && gloss); i++) {
      var d = DATA[i];
      if (!reading && (d._rom.indexOf(token) >= 0 || d._py.indexOf(token) >= 0 || d._hv.indexOf(token) >= 0)) reading = true;
      if (!gloss && meaningScore(d, stems) >= 90) gloss = true;
    }
    if (gloss) return false;
    return reading;
  }
  function headEntries(d) {
    var gloss = d.m.filter(function (m) { return m && m !== '(kokuji)'; }).slice(0, 3).join('; ');
    var kuns = (d.kun || []).filter(function (k) { return k && k.charAt(0) !== '-'; }).slice(0, 3);
    if (!kuns.length) {
      var y = d.on && d.on[0] ? toHira(d.on[0]) : '';
      return [{ w: d.k, y: y, g: gloss, k: d.k, head: true, pri: 0 }];
    }
    return kuns.map(function (kun, i) {
      var word = d.k, y = cleanReading(kun);
      if (kun.indexOf('.') >= 0) {
        var p = kun.split('.');
        word = d.k + p[1];
        y = p[0] + p[1];
      }
      return { w: word, y: y, g: gloss, k: d.k, head: true, pri: i };
    });
  }
  function translations(q) {
    var stems = queryStems(q);
    if (!Object.keys(stems).length) return [];
    var rows = [];
    function consider(entry) {
      var gs = glossScore(entry.g, stems);
      if (gs < 70) return;
      var first = entry.g.split(';')[0].toLowerCase().replace(/\([^)]*\)/g, ' ');
      var words = (first.match(/[a-z']+/g) || []).filter(function (w) { return !FILL[w] && w.length > 1; });
      var exact = words.length === 1 && hitsWord(words[0], stems);
      var score = gs + (exact ? 50 : 0) + (entry.head ? 18 : 0) - Math.min(16, Array.from(entry.w).length * 2) - (entry.pri || 0) * 4;
      rows.push({ score: score, e: entry });
    }
    DATA.forEach(function (d) {
      headEntries(d).forEach(consider);
      (d.ex || []).forEach(function (e) {
        var k = Array.from(e[0]).filter(function (c) { return BY[c]; })[0] || d.k;
        consider({ w: e[0], y: e[1], g: e[2], k: k, head: false, pri: 5 });
      });
    });
    rows.sort(function (a, b) { return b.score - a.score; });
    var out = [], seen = {};
    rows.forEach(function (row) {
      if (out.length >= 8 || seen[row.e.w]) return;
      seen[row.e.w] = 1;
      out.push(row.e);
    });
    return out;
  }
  function transHTML(e) {
    var word = Array.from(e.w).map(function (ch) {
      if (BY[ch]) return '<button type="button" class="tl-k" data-k="' + ch + '">' + ch + '</button>';
      return '<span lang="ja">' + esc(ch) + '</span>';
    }).join('');
    var rom = e.y ? romaji(e.y) : '';
    var gloss = String(e.g || '').split(';')[0];
    return '<li class="tl"><div class="tl-w" lang="ja">' + word + '</div><div class="tl-y"><span lang="ja">' + esc(e.y || '') + '</span>' +
      (rom ? ' <span class="muted">' + esc(rom) + '</span>' : '') + '</div><div class="tl-g">' + esc(gloss) + '</div></li>';
  }

  /* ---------- ask (dictionary only, no network) ---------- */
  var FILL = {};
  'a an the to of for and or in on at by with from as is are was were be been being what who which that this these those there it its me my i you your we they them do does did can could would should please tell show find give list want about into over up out off again away down upon than then so if not no yes just some any every thing things something kanji character characters japanese joyo word words meaning meanings mean means meant definition define explain called name named how why when where look lookup'.split(/\s+/).forEach(function (w) { FILL[w] = 1; });
  var IRREG = { thought: 'think', thoughts: 'think', thinking: 'think', thinks: 'think', decided: 'decide', deciding: 'decide', decision: 'decide', decisions: 'decide' };
  var RAD = { water: '水氵', ice: '冫', fire: '火灬', tree: '木', wood: '木', person: '人亻', people: '人亻', human: '人亻', man: '人亻', hand: '手扌', heart: '心忄', mind: '心忄', feeling: '心忄', speech: '言', language: '言', talk: '言', say: '言', word: '言', metal: '金', gold: '金', mouth: '口', earth: '土', soil: '土', ground: '土', grass: '艹艸', plant: '艹艸', sun: '日', day: '日', moon: '月', month: '月', woman: '女', thread: '糸', silk: '糸', knife: '刀刂', sword: '刀刂', mountain: '山', stone: '石', rock: '石', rain: '雨', fish: '魚', bird: '鳥', horse: '馬', dog: '犬犭', eye: '目', ear: '耳', foot: '足', car: '車', vehicle: '車', food: '食', eat: '食', rice: '米', gate: '門', door: '門', cloth: '巾', clothes: '衣衤', wind: '風', insect: '虫', bug: '虫', money: '貝', shell: '貝', bamboo: '竹', field: '田', power: '力', strength: '力', king: '王', jewel: '玉', road: '辵⻌', walk: '辵⻌', hill: '阜阝⻖', sick: '疒', illness: '疒', disease: '疒', alcohol: '酉', wine: '酉', sake: '酉', boat: '舟', ship: '舟', cow: '牛', ox: '牛', child: '子', spirit: '示礻', death: '歹', sound: '音', body: '肉', meat: '肉', see: '見目', run: '走' };
  var RAD_CH = {};
  Object.keys(RAD).forEach(function (k) { Array.from(RAD[k]).forEach(function (ch) { RAD_CH[ch] = RAD[k]; }); });
  var ASK_HINTS = ['fancy word for think', 'what are the parts of 語', 'which kanji share 言', 'kanji related to water', 'what does 語 mean'];
  function stemSet(w) {
    var s = {}; s[w] = 1;
    if (IRREG[w]) s[IRREG[w]] = 1;
    var b;
    if (w.length > 4 && /ing$/.test(w)) { b = w.slice(0, -3); s[b] = 1; s[b + 'e'] = 1; if (b.length > 2 && b.slice(-1) === b.slice(-2, -1)) s[b.slice(0, -1)] = 1; }
    if (w.length > 4 && /ied$/.test(w)) s[w.slice(0, -3) + 'y'] = 1;
    else if (w.length > 3 && /ed$/.test(w)) { b = w.slice(0, -2); s[b] = 1; s[b + 'e'] = 1; if (b.length > 2 && b.slice(-1) === b.slice(-2, -1)) s[b.slice(0, -1)] = 1; }
    if (w.length > 4 && /ies$/.test(w)) s[w.slice(0, -3) + 'y'] = 1;
    else if (w.length > 3 && /es$/.test(w)) { s[w.slice(0, -2)] = 1; s[w.slice(0, -1)] = 1; }
    else if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) s[w.slice(0, -1)] = 1;
    return s;
  }
  function hitsWord(w, stems) { var s = stemSet(w), k; for (k in s) if (stems[k]) return true; return false; }
  function stemsOf(text) {
    var stems = {}, words = (String(text).toLowerCase().match(/[a-z']+/g) || []);
    words.forEach(function (w) {
      if (FILL[w] || w.length < 3) return;
      var s = stemSet(w), k; for (k in s) if (k.length > 2) stems[k] = 1;
    });
    return stems;
  }
  function fr(d) { return d.f || 99999; }
  function meaningScore(d, stems) {
    var best = 0, i, words, sc;
    for (i = 0; i < d.m.length; i++) {
      if (!d.m[i] || d.m[i].charAt(0) === '(') continue;
      words = (d.m[i].toLowerCase().match(/[a-z']+/g) || []).filter(function (w) { return !FILL[w] && w.length > 1; });
      if (!words.length || !words.some(function (w) { return hitsWord(w, stems); })) continue;
      if (words.length === 1) sc = 100;
      else if (hitsWord(words[0], stems) && words.length <= 3) sc = 92;
      else if (hitsWord(words[0], stems)) sc = 76;
      else sc = 46;
      sc -= Math.min(12, i * 4);
      if (sc > best) best = sc;
    }
    return best;
  }
  function glossScore(gloss, stems) {
    var best = 0, senses = String(gloss).split(';'), i, words, sc;
    for (i = 0; i < senses.length && i < 3; i++) {
      words = (senses[i].replace(/\([^)]*\)/g, ' ').toLowerCase().match(/[a-z']+/g) || []).filter(function (w) { return !FILL[w] && w.length > 1; });
      if (!words.length || !words.some(function (w) { return hitsWord(w, stems); })) continue;
      if (words.length === 1) sc = 100;
      else if (hitsWord(words[0], stems) && words.length <= 3) sc = 90;
      else if (hitsWord(words[0], stems)) sc = 70;
      else sc = 26;
      if (words.length > 6) sc = Math.min(sc, 26);
      sc -= i * 4;
      if (sc > best) best = sc;
    }
    return best;
  }
  function readingScore(d, q) {
    var s = 0, aq = stripAcc(String(q).toLowerCase()), kana = /^[\u3040-\u30ffー]+$/.test(q) ? toHira(q) : null;
    if (kana) d._kana.forEach(function (r) { if (r === kana) s = 100; });
    else {
      d._rom.forEach(function (r) { if (r === aq) s = 100; });
      d._py.forEach(function (r) { if (r === aq) s = 100; });
      d._hv.forEach(function (r) { if (r === aq) s = 100; });
    }
    return s;
  }
  function topKanji(list, n) {
    list.sort(function (a, b) { return b[0] - a[0] || fr(a[1]) - fr(b[1]) || a[1].rank - b[1].rank; });
    var out = [], seen = {}, i;
    for (i = 0; i < list.length && out.length < n; i++) { if (!seen[list[i][1].k]) { seen[list[i][1].k] = 1; out.push(list[i][1]); } }
    return out;
  }
  function hasForm(d, forms) {
    if (!forms) return false;
    if (forms.indexOf(d.k) >= 0 || forms.indexOf(d.r[1]) >= 0) return true;
    for (var i = 0; i < d.c.length; i++) if (forms.indexOf(d.c[i]) >= 0) return true;
    return false;
  }
  function formsFor(concept) {
    var forms = '';
    (String(concept).toLowerCase().match(/[a-z']+/g) || []).forEach(function (w) { if (RAD[w]) forms += RAD[w]; });
    Array.from(concept).forEach(function (c) { if (RAD_CH[c]) forms += RAD_CH[c]; else if (isKanji(c)) forms += c; });
    return forms;
  }
  function exampleHits(stems, limit, rareFirst) {
    var seen = {}, rows = [];
    DATA.forEach(function (d) {
      d.ex.forEach(function (e) {
        if (seen[e[0]]) return;
        var gs = glossScore(e[2], stems);
        if (gs < 78) return;
        var ks = Array.from(e[0]).filter(function (c) { return BY[c]; });
        if (!ks.length) return;
        seen[e[0]] = 1;
        var rare = 0, common = 99999;
        ks.forEach(function (k) { var f = fr(BY[k]); if (f > rare) rare = f; if (f < common) common = f; });
        var bestK = ks.slice().sort(function (a, b) { return meaningScore(BY[b], stems) - meaningScore(BY[a], stems) || fr(BY[b]) - fr(BY[a]); })[0];
        rows.push({ w: e[0], y: e[1], g: e[2], k: bestK, gs: gs, rare: rare, common: common, L: ks.length });
      });
    });
    if (rareFirst) rows.sort(function (a, b) { return (b.L >= 2) - (a.L >= 2) || b.rare - a.rare || b.L - a.L || b.gs - a.gs; });
    else rows.sort(function (a, b) { return b.gs - a.gs || a.common - b.common || b.L - a.L; });
    return rows.slice(0, limit);
  }
  function fancyWords(stems) {
    var seen = {}, rows = [];
    DATA.forEach(function (d) {
      d.ex.forEach(function (e) {
        if (seen[e[0]]) return;
        var ks = Array.from(e[0]).filter(function (c) { return BY[c]; });
        if (ks.length < 2) return;
        var gs = glossScore(e[2], stems);
        var allm = ks.every(function (k) { return meaningScore(BY[k], stems) >= 70; });
        if (!(gs >= 78 || allm)) return;
        seen[e[0]] = 1;
        var rare = 0;
        ks.forEach(function (k) { var f = fr(BY[k]); if (f > rare) rare = f; });
        var bestK = ks.slice().sort(function (a, b) { return meaningScore(BY[b], stems) - meaningScore(BY[a], stems) || fr(BY[b]) - fr(BY[a]); })[0];
        rows.push({ w: e[0], y: e[1], g: e[2], k: bestK, gs: gs, rare: rare, L: ks.length });
      });
    });
    rows.sort(function (a, b) { return b.rare - a.rare || b.L - a.L || b.gs - a.gs; });
    var top = rows.slice(0, 4);
    rows.slice().sort(function (a, b) { return b.gs - a.gs; }).forEach(function (w) {
      if (top.length < 6 && w.gs >= 90 && !top.some(function (t) { return t.w === w.w; })) top.push(w);
    });
    top.sort(function (a, b) { return b.rare - a.rare || b.L - a.L || b.gs - a.gs; });
    return top.slice(0, 6);
  }
  function askIntent(raw) {
    var s = raw.toLowerCase();
    var anyK = Array.from(raw).filter(isKanji);
    var kanji = anyK.filter(function (c) { return BY[c]; });
    if (/\b(fancy|formal|literary|polite|sophisticated)\b/.test(s)) return 'fancy';
    if (/\brelated to\b|\bassociated with\b|\bto do with\b|\bconnected to\b/.test(s)) return 'related';
    if (!kanji.length && /\b(readings?|pronounced|pronunciation|onyomi|kunyomi|romaji|pinyin|han viet|hanviet)\b/.test(s)) return 'reading';
    var latin = (s.match(/[a-z']+/g) || []).filter(function (w) { return !FILL[w] && w.length > 2; });
    if (anyK.length && /\b(parts?|components?|structure|breakdown|composed|made)\b/.test(s)) return 'parts';
    if (anyK.length && /\b(share|shares|shared|contain|contains|containing|include|includes)\b/.test(s)) return 'share';
    if (kanji.length && !latin.length) return 'explain';
    return 'meaning';
  }
  function conceptText(raw, intent) {
    var s = raw.toLowerCase().replace(/[?.!。？！]+$/g, '').trim(), m;
    if (intent === 'fancy') { m = /\b(?:for|of|saying|to say)\s+(.+)$/.exec(s); if (m) s = m[1]; }
    else if (intent === 'related') { m = /\b(?:related to|associated with|to do with|connected to)\s+(.+)$/.exec(s); if (m) s = m[1]; }
    else if (intent === 'reading') { m = /\b(?:readings?|pronounced|pronunciation|onyomi|kunyomi|romaji|pinyin|han viet|hanviet)\b\s*(?:of|for|is|:)?\s*(.+)$/.exec(s); if (m) s = m[1]; }
    var parts = s.split(/\s+/).filter(Boolean);
    var skip = /^(fancy|formal|literary|polite|sophisticated|related|reading|pronounced|pinyin|romaji|onyomi|kunyomi)$/;
    while (parts.length && (FILL[parts[0]] || skip.test(parts[0]))) parts.shift();
    while (parts.length && (FILL[parts[parts.length - 1]] || skip.test(parts[parts.length - 1]))) parts.pop();
    return parts.join(' ').trim();
  }
  function stemsFromConcept(concept) {
    var stems = stemsOf(concept);
    var ks = Array.from(concept).filter(function (c) { return BY[c]; });
    if (ks.length && !/[a-z]/i.test(concept)) ks.forEach(function (k) { BY[k].m.slice(0, 4).forEach(function (m) { var e = stemsOf(m); for (var x in e) stems[x] = 1; }); });
    return stems;
  }
  function noMatch(intent) {
    return { intent: intent, lead: 'I could not match that to a Jōyō kanji. Try a meaning, a reading, something it is related to, or paste a kanji.', kanji: [], words: [], hints: ASK_HINTS };
  }
  function ask(raw) {
    raw = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!raw) return { intent: 'empty', lead: 'Ask in ordinary words. A few things that work:', kanji: [], words: [], hints: ASK_HINTS };
    var intent = askIntent(raw), concept = conceptText(raw, intent) || raw, stems = stemsFromConcept(concept);
    if (intent === 'parts' || intent === 'share') {
      var glyph = (Array.from(raw).filter(function (c) { return isKanji(c); })[0]) || '';
      return { intent: intent, lead: 'Looking up ' + glyph + '…', kanji: [], words: [], hints: [], pending: intent, glyph: glyph };
    }
    if (intent === 'explain') {
      var seen = {}, ks = [];
      Array.from(raw).forEach(function (c) { if (BY[c] && !seen[c]) { seen[c] = 1; ks.push(BY[c]); } });
      ks = ks.slice(0, 8);
      var lead = ks.map(function (d) { return d.k + ' — ' + d.m.filter(function (m) { return m !== '(kokuji)'; }).slice(0, 4).join(', '); }).join(' · ');
      return { intent: 'explain', lead: lead || 'Those characters are not in the Jōyō list.', kanji: ks, words: [], hints: ks.length ? [] : ASK_HINTS };
    }
    if (intent === 'reading' || (!Object.keys(stems).length && !Array.from(concept).some(isKanji))) {
      var q = concept, rows = [];
      DATA.forEach(function (d) { var sc = readingScore(d, q); if (sc) rows.push([sc, d]); });
      var found = topKanji(rows, 8);
      if (found.length) return { intent: 'reading', lead: 'Kanji with the reading “' + q + '”.', kanji: found, words: [], hints: [] };
      if (intent === 'reading') return { intent: 'reading', lead: 'No Jōyō reading matched “' + q + '”.', kanji: [], words: [], hints: ASK_HINTS };
    }
    if (intent === 'fancy') {
      var fw = fancyWords(stems), cards = [], seenK = {};
      fw.forEach(function (w) { Array.from(w.w).forEach(function (c) { if (BY[c] && !seenK[c] && cards.length < 8) { seenK[c] = 1; cards.push(BY[c]); } }); });
      if (fw.length || cards.length) return { intent: 'fancy', lead: 'More formal or literary words for “' + concept + '”, rarer and longer compounds first.', kanji: cards, words: fw, hints: [] };
    }
    if (intent === 'related') {
      var forms = formsFor(concept), rel = [];
      DATA.forEach(function (d) {
        var ms = meaningScore(d, stems), rad = hasForm(d, forms), sc = ms;
        if (rad) sc = Math.max(sc, 42) + (ms >= 70 ? 24 : 0);
        if (sc >= 42) rel.push([sc, d]);
      });
      var relK = topKanji(rel, 8);
      if (relK.length) {
        var uniq = Array.from(forms).filter(function (c, i, a) { return a.indexOf(c) === i; }).join('·');
        return { intent: 'related', lead: 'Kanji related to “' + concept + '”' + (uniq ? ' (radical ' + uniq + ')' : '') + '.', kanji: relK, words: exampleHits(stems, 4, false), hints: [] };
      }
    }
    var mr = [];
    DATA.forEach(function (d) { var sc = meaningScore(d, stems); if (sc >= 70) mr.push([sc, d]); });
    var mk = topKanji(mr, 8);
    var tr = /[a-z]/i.test(concept) && !isJapaneseQuery(concept) ? translations(concept) : [];
    if (mk.length || tr.length) return { intent: 'meaning', lead: tr.length ? 'Japanese for “' + concept + '”.' : 'Kanji meaning “' + concept + '”.', kanji: mk, words: tr.concat(exampleHits(stems, 4, false).filter(function (w) { return !tr.some(function (t) { return t.w === w.w; }); })).slice(0, 6), hints: [] };
    return noMatch(intent);
  }

  /* ---------- list rendering ---------- */
  function itemHTML(d, extra) {
    var r = d.on.slice(0, 2).concat(d.kun.map(cleanReading).filter(function (x, i, arr) { return arr.indexOf(x) === i; }).slice(0, 2)).join('、');
    var hv = d.hv.length ? ' · ' + d.hv[0] : '';
    return '<li class="item' + (current === d.k ? ' sel' : '') + '" data-k="' + d.k + '">' +
      '<span class="k" lang="ja">' + d.k + '</span><span class="info"><div class="m">' + esc(d.m.slice(0, 3).join(', ')) + '</div>' +
      '<div class="r"><span lang="ja">' + esc(r) + '</span>' + esc(hv) + (d.py.length ? ' · ' + esc(d.py[0]) : '') + '</div></span>' +
      (extra || '') +
      '<button class="star' + (isFav(d.k) ? ' on' : '') + '" data-star="' + d.k + '" title="Favorite" aria-label="Favorite ' + d.k + '">★</button></li>';
  }
  function renderResults() {
    var q = $('#q').value.trim(), box = $('#translate');
    var ja = !q || isJapaneseQuery(q);
    var trans = ja ? [] : translations(q);
    if (box) {
      if (ja) { box.classList.add('hidden'); box.innerHTML = ''; }
      else if (!trans.length) {
        box.classList.remove('hidden');
        box.innerHTML = '<p class="muted small">No Japanese for “' + esc(q) + '” in this dictionary. Try a simpler word, or search by kanji, kana, or romaji.</p>';
      } else {
        box.classList.remove('hidden');
        box.innerHTML = '<p class="tl-h">Japanese</p><ul class="tl-list">' + trans.map(transHTML).join('') + '</ul>';
      }
    }
    var list = search($('#q').value);
    var count = $('#count');
    if (!q) count.textContent = 'Most frequent Jōyō kanji (2,136 in total). Type to search.';
    else if (trans.length) count.textContent = trans.length + ' Japanese word' + (trans.length === 1 ? '' : 's') + (list.length ? ' · ' + list.length + ' kanji' : '');
    else if (list.length) count.textContent = list.length + (list.length === 150 ? '+' : '') + ' match' + (list.length === 1 ? '' : 'es');
    else count.textContent = 'No match for “' + q + '”.';
    $('#results').innerHTML = list.map(function (d) { return itemHTML(d); }).join('');
    var openK = trans.length ? trans[0].k : (list[0] && list[0].k);
    if (q && openK && current !== openK) open(openK, { delayHistory: true });
  }
  function dayLabel(t) {
    var d = new Date(t), now = new Date(), y = new Date(); y.setDate(now.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
  }
  function renderHistory() {
    var h = store.history.filter(function (x) { return !x.deleted && BY[x.k]; }), html = '', last = '';
    if (!h.length) { $('#historyList').innerHTML = '<p class="muted small">Kanji you open are listed here, newest first.</p>'; $('#clearHistory').disabled = true; return; }
    $('#clearHistory').disabled = false;
    html = '';
    h.forEach(function (x) {
      var lab = dayLabel(x.t);
      if (lab !== last) { if (last) html += '</ul>'; html += '<div class="day">' + esc(lab) + '</div><ul class="list">'; last = lab; }
      var time = new Date(x.t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      html += itemHTML(BY[x.k], '<span class="time">' + time + ' · ×' + (x.n || 1) + '</span><button class="x" data-unhist="' + x.k + '" title="Remove from history" aria-label="Remove from history">✕</button>');
    });
    $('#historyList').innerHTML = html + '</ul>';
  }
  function renderFavorites() {
    if (favGroup !== 'all' && !liveGroups().some(function (g) { return g.id === favGroup; })) favGroup = 'all';
    var favKeys = Object.keys(store.favorites).filter(function (k) { return isFav(k) && BY[k]; });
    var chips = '<button class="chip' + (favGroup === 'all' ? ' on' : '') + '" data-group="all">All (' + favKeys.length + ')</button>';
    liveGroups().forEach(function (g) {
      var n = favKeys.filter(function (k) { return groupOn(store.favorites[k], g.id); }).length;
      chips += '<button class="chip' + (favGroup === g.id ? ' on' : '') + '" data-group="' + g.id + '">' + esc(g.name) + ' (' + n + ')</button>';
    });
    $('#groupChips').innerHTML = chips;
    $('#groupActions').innerHTML = favGroup === 'all' ? '' :
      '<button class="linkbtn" id="renameGroup">Rename group</button><span class="muted">·</span><button class="linkbtn danger" id="deleteGroup">Delete group</button>';
    var keys = favKeys.filter(function (k) { return favGroup === 'all' || groupOn(store.favorites[k], favGroup); });
    keys.sort(function (a, b) { return store.favorites[b].t - store.favorites[a].t; });
    $('#favList').innerHTML = keys.length ? keys.map(function (k) { return itemHTML(BY[k]); }).join('') :
      '<li class="muted small">' + (favGroup === 'all' ? 'Tap ★ on any kanji to save it here.' : 'No kanji in this group yet. Open a kanji and tick this group under its star.') + '</li>';
  }
  function refreshStars() {
    document.querySelectorAll('[data-star]').forEach(function (b) { b.classList.toggle('on', isFav(b.getAttribute('data-star'))); });
    if (current) renderGroupsBox();
  }
  function showView(v) {
    view = v;
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-view') === v); });
    ['search', 'history', 'favorites', 'ask', 'quiz'].forEach(function (n) { $('#view-' + n).classList.toggle('hidden', n !== v); });
    if (v === 'history') renderHistory();
    if (v === 'favorites') renderFavorites();
    if (v === 'ask') renderAsk();
    if (v === 'quiz') renderQuizSetup();
  }

  /* ---------- strokes ---------- */
  function hexOf(k) { var h = k.codePointAt(0).toString(16); while (h.length < 5) h = '0' + h; return h; }
  var detailGen = 0;
  var exCache = {};
  var compCache = {}, partCache = {};
  function loadExamples(k) {
    if (exCache[k]) return Promise.resolve(exCache[k]);
    return fetch('data/ex/' + hexOf(k) + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { exCache[k] = j || []; return exCache[k]; })
      .catch(function () { exCache[k] = []; return []; });
  }
  function loadComp(k) {
    if (compCache[k]) return Promise.resolve(compCache[k]);
    return fetch('data/comp/' + hexOf(k) + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { compCache[k] = j || {}; return compCache[k]; })
      .catch(function () { compCache[k] = {}; return {}; });
  }
  function loadPart(g) {
    if (partCache[g]) return Promise.resolve(partCache[g]);
    return fetch('data/part/' + hexOf(g) + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { partCache[g] = j; return j; });
  }
  function stepBack(s, i) { var p = i - 1; if (p > 0 && s.charCodeAt(p) >= 0xDC00 && s.charCodeAt(p) <= 0xDFFF) p--; return p; }
  function annotatedHTML(s) {
    var out = '', i = 0, j, k, w;
    while (i < s.length) {
      j = s.indexOf('[', i);
      if (j < 0) { out += esc(s.slice(i)); break; }
      k = s.indexOf(']', j); if (k < 0) { out += esc(s.slice(i)); break; }
      w = j; while (w > i && isKanji(s.slice(stepBack(s, w)))) w = stepBack(s, w);
      out += esc(s.slice(i, w)) + '<ruby>' + esc(s.slice(w, j)) + '<rt>' + esc(s.slice(j + 1, k)) + '</rt></ruby>';
      i = k + 1;
    }
    return out;
  }
  function annotatedKana(s) {
    var out = '', i = 0, j, k, w;
    while (i < s.length) {
      j = s.indexOf('[', i);
      if (j < 0) { out += s.slice(i); break; }
      k = s.indexOf(']', j); if (k < 0) { out += s.slice(i); break; }
      w = j; while (w > i && isKanji(s.slice(stepBack(s, w)))) w = stepBack(s, w);
      out += s.slice(i, w) + s.slice(j + 1, k);
      i = k + 1;
    }
    return out;
  }
  function sentenceHTML(row) {
    var kana = annotatedKana(row[0]);
    return '<div class="sent"><p class="sent-jp" lang="ja">' + annotatedHTML(row[0]) + speakBtn('ja', kana, 'Play sentence') +
      (row[2] === 'g' ? ' <span class="tag">generated</span>' : '') + '</p><p class="sent-en">' + esc(row[1]) + '</p></div>';
  }
  function loadStrokes(k) {
    if (strokeCache[k]) return Promise.resolve(strokeCache[k]);
    return fetch('data/strokes/' + hexOf(k) + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (p) { if (Array.isArray(p)) p = { p: p, t: '' }; strokeCache[k] = p; return p; });
  }
  var STROKE_EN = {
    '㇀':'rising (tick up to the right)','㇁':'curved hook','㇂':'slanted hook','㇃':'bend-and-hook (lying hook)','㇄':'vertical then turn right',
    '㇅':'horizontal-turn-turn','㇆':'horizontal-turn-hook','㇇':'horizontal then left-falling','㇈':'horizontal-turn-bend-hook','㇉':'vertical-turn-bend-hook',
    '㇊':'horizontal-turn-rising','㇋':'horizontal-turn-turn-sweep','㇌':'horizontal-sweep-bend-hook','㇍':'horizontal-turn-bend','㇎':'horizontal-turn-turn-turn',
    '㇏':'right-falling sweep','㇐':'horizontal','㇑':'vertical','㇒':'left-falling sweep','㇓':'vertical then left sweep','㇔':'dot',
    '㇕':'horizontal then turn down','㇖':'horizontal hook','㇗':'vertical then turn right','㇘':'vertical-bend-turn','㇙':'vertical then rise right',
    '㇚':'vertical hook','㇛':'sweep then dot','㇜':'sweep then turn','㇝':'rising then right-falling','㇞':'vertical-turn-turn','㇟':'vertical-bend-hook',
    '㇠':'horizontal-slant-bend-hook','㇡':'horizontal-turn-turn-turn-hook','㇢':'sweep-hook','㇣':'circle'
  };
  function startPoint(d) { var m = /M\s*([-\d.]+)[ ,]*([-\d.]+)/i.exec(d); return m ? [+m[1], +m[2]] : [0, 0]; }
  function gridLines() { return '<path class="grid-line" d="M54.5 0V109M0 54.5H109"/>'; }
  function bigSVG(paths) {
    var s = '<svg viewBox="0 0 109 109" role="img" aria-label="Stroke order">' + gridLines();
    paths.forEach(function (d, i) { s += '<path class="stk" data-i="' + i + '" d="' + d + '"/>'; });
    var used = [];
    paths.forEach(function (d, i) {
      var p = startPoint(d), x = p[0] - 4, y = p[1] - 2;
      used.forEach(function (u) { if (Math.abs(u[0] - x) < 6 && Math.abs(u[1] - y) < 6) { y += 7; } });
      used.push([x, y]);
      s += '<text class="num" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle">' + (i + 1) + '</text>';
    });
    return s + '</svg>';
  }
  function frameSVG(paths, n) {
    var s = '<svg viewBox="0 0 109 109">' + gridLines();
    paths.forEach(function (d, i) { if (i <= n) s += '<path class="stk' + (i === n ? ' cur' : '') + '" d="' + d + '"/>'; else s += '<path class="stk ghost" d="' + d + '"/>'; });
    return s + '</svg>';
  }
  var animTimer = null;
  function animate() {
    var svg = document.querySelector('#bigsvg svg'); if (!svg) return;
    var ps = svg.querySelectorAll('.stk'); clearTimeout(animTimer);
    ps.forEach(function (p) { var L = p.getTotalLength(); p.style.transition = 'none'; p.style.strokeDasharray = L; p.style.strokeDashoffset = L; });
    var i = 0;
    (function step() {
      if (i >= ps.length) return;
      var p = ps[i], L = p.getTotalLength(), dur = Math.max(250, L * 9);
      p.getBoundingClientRect();
      p.style.transition = 'stroke-dashoffset ' + dur + 'ms ease-in-out'; p.style.strokeDashoffset = 0;
      i++; animTimer = setTimeout(step, dur + 120);
    })();
  }

  /* ---------- detail ---------- */
  function rd(kana, isOn) {
    var disp = kana, rom;
    if (!isOn && kana.indexOf('.') >= 0) { var parts = kana.split('.'); disp = parts[0] + '<span class="ok">' + parts[1] + '</span>'; }
    rom = romaji(cleanReading(kana));
    var say = cleanReading(kana);
    return '<span class="rd"><span class="kana" lang="ja">' + disp.replace(/-/g, '‑') + '</span><span class="rom">' + esc(rom) + '</span>' + speakBtn('ja', say, 'Play ' + say) + '</span>';
  }
  var OLDJLPT = { 4: 'JLPT old 4 (≈N5)', 3: 'JLPT old 3 (≈N4)', 2: 'JLPT old 2 (≈N3–N2)', 1: 'JLPT old 1 (≈N1)' };
  function renderGroupsBox() {
    var box = $('#groupsBox'); if (!box || !current) return;
    var f = store.favorites[current];
    var html = liveGroups().map(function (g) {
      var on = groupOn(f, g.id);
      return '<label><input type="checkbox" data-setgroup="' + g.id + '"' + (on ? ' checked' : '') + '> ' + esc(g.name) + '</label>';
    }).join('');
    box.innerHTML = '<div class="muted" style="margin-bottom:2px">Save to group</div>' + (html || '<div class="muted">No groups yet.</div>') +
      '<button class="linkbtn" data-newgroup-for="' + current + '">+ New group</button>';
    var st = $('#detailStar'); if (st) st.classList.toggle('on', isFav(current));
  }
  function exampleHTML(e, k) {
    var w = Array.from(e[0]).map(function (c) { return c === k ? '<b>' + c + '</b>' : esc(c); }).join('');
    return '<div class="ex"><span class="w" lang="ja">' + w + '</span><span class="rr" lang="ja">' + esc(e[1]) + '<i>' + esc(romaji(e[1])) + '</i>' +
      (e[3] === 0 ? '<span class="tag">less common</span>' : '') + '</span><span class="g">' + esc(e[2]) + '</span></div>';
  }
  var histTimer = null;
  var PART_COL = ['#2563eb', '#ea580c', '#059669', '#7c3aed', '#b45309', '#db2777'];
  function partHref(g) { return '#part/' + encodeURIComponent(g); }
  function partA(g, inner) { return '<a class="part-link" href="' + partHref(g) + '">' + inner + '</a>'; }
  function roleBadge(role) {
    if (role === 'sem') return '<span class="badge sem">meaning</span>';
    if (role === 'phon') return '<span class="badge phon">sound</span>';
    return '';
  }
  function partBits(n) {
    if (!n || !n.g) return '';
    var bits = [partA(n.g, '<span class="pg" lang="ja">' + n.g + '</span>')];
    if (n.m) bits.push(esc(n.m));
    if (n.s) bits.push(n.s + ' stroke' + (n.s === 1 ? '' : 's'));
    if (n.jn) bits.push('<span lang="ja">' + esc(n.jn) + '</span>');
    if (n.pos) bits.push(esc(n.pos));
    return bits.join(' · ') + (n.rad ? '<span class="badge">radical</span>' : '') + roleBadge(n.role);
  }
  function alsoLine(n) {
    if (!n.also || !n.also.length) return '';
    return '<div class="also">Also in ' + n.also.map(function (k) { return '<a href="#' + encodeURIComponent(k) + '" lang="ja">' + k + '</a>'; }).join(' ') +
      ' <a href="' + partHref(n.g) + '">all</a></div>';
  }
  function treeHTML(nodes) {
    if (!nodes || !nodes.length) return '';
    return '<ul class="tree">' + nodes.map(function (n) {
      return '<li>' + partBits(n) + alsoLine(n) + treeHTML(n.ch) + '</li>';
    }).join('') + '</ul>';
  }
  function partSVG(paths, nodes) {
    if (!paths || !nodes || !nodes.length) return '';
    var map = {}, n, i;
    nodes.forEach(function (p, idx) {
      (p.i || []).forEach(function (si) { map[si] = PART_COL[idx % PART_COL.length]; });
    });
    var s = '<svg viewBox="0 0 109 109" role="img" aria-label="Component diagram">';
    paths.forEach(function (d, i) {
      s += '<path class="stk" d="' + d + '" style="stroke:' + (map[i] || 'currentColor') + '"/>';
    });
    return s + '</svg>';
  }
  function renderStruct(rec, paths, k) {
    var box = $('#structBox'); if (!box) return;
    if (!rec || !rec.sum) { box.innerHTML = '<h3>Components and structure</h3><p class="muted small">No component breakdown is recorded for this kanji.</p>'; return; }
    var legend = (rec.tree || []).map(function (n, i) {
      return '<span class="leg"><i style="background:' + PART_COL[i % PART_COL.length] + '"></i>' + partA(n.g, n.g) + '</span>';
    }).join('');
    var fam = '';
    if (rec.fam && rec.fam.length) {
      fam = '<p class="fam">Sound family of ' + partA(rec.famG, rec.famG) + ': ' + rec.fam.map(function (row) {
        return '<a href="#' + encodeURIComponent(row[0]) + '" lang="ja">' + row[0] + '</a> <span class="muted">' + esc(row[1] || '') + '</span>';
      }).join(' · ') + '</p>';
    }
    var note = '';
    if (rec.type && rec.type !== 'Phono-semantic compound') note = '<p class="muted small">Recorded as: ' + esc(rec.type) + '. No sound/meaning split is marked.</p>';
    box.innerHTML = '<h3>Components and structure</h3><p class="sum">' + esc(rec.sum) + '</p>' +
      '<p class="muted small">Layout: ' + esc(rec.lay || '') + '</p>' + note +
      '<div class="struct-top"><div class="svgbox part-svg">' + partSVG(paths, rec.tree) + '</div><div>' +
      (legend ? '<div class="legend">' + legend + '</div>' : '') + treeHTML(rec.tree) + '</div></div>' + fam;
  }
  function renderPart(p, g) {
    if (!p) { $('#detail').innerHTML = '<p>No page for ' + esc(g) + '.</p>'; return; }
    var ks = Array.from(p.k || ''), groups = [], last = -1, gi;
    ks.forEach(function (ch) {
      var d = BY[ch]; if (!d) return;
      if (!groups.length || groups[groups.length - 1].s !== d.s) groups.push({ s: d.s, items: [] });
      groups[groups.length - 1].items.push(d);
    });
    var kanjiHTML = groups.map(function (gr) {
      return '<div class="day">' + gr.s + ' stroke' + (gr.s === 1 ? '' : 's') + '</div><div class="pk-row">' + gr.items.map(function (d) {
        var m = (d.m.filter(function (x) { return x && x.charAt(0) !== '('; })[0] || '');
        return '<a class="pk" href="#' + encodeURIComponent(d.k) + '"><b lang="ja">' + d.k + '</b><span>' + esc(m) + '</span></a>';
      }).join('') + '</div>';
    }).join('');
    var words = p.w || [];
    var wordHTML = words.map(function (w, i) {
      return '<div class="ex' + (i >= 20 ? ' part-extra hidden' : '') + '"><span class="w" lang="ja">' + esc(w[0]) + '</span><span class="rr" lang="ja">' + esc(w[1]) + '</span><span class="g">' + esc(w[2]) + '</span></div>';
    }).join('');
    var more = words.length > 20 ? '<button type="button" id="partMore" class="btn">Show more (' + (words.length - 20) + ')</button>' : '';
    var fam = '';
    if (p.fam && p.fam.length) {
      fam = '<p class="fam">As a sound part (Kanjium): ' + p.fam.map(function (row) {
        return '<a href="#' + encodeURIComponent(row[0]) + '" lang="ja">' + row[0] + '</a> <span class="muted">' + esc(row[1] || '') + '</span>';
      }).join(' · ') + '</p>';
    }
    var entry = BY[g] ? '<a href="#' + encodeURIComponent(g) + '">Open the kanji entry</a>' : '';
    $('#detail').innerHTML = '<div class="part-view"><p class="muted small">Component</p><div class="hero"><div class="big" lang="ja">' + g + '</div><div class="hero-main">' +
      '<div class="meanings">' + esc(p.m || 'No meaning recorded') + '</div><div class="facts">' +
      (p.jn ? '<span class="fact" lang="ja">' + esc(p.jn) + '</span>' : '') +
      (p.s ? '<span class="fact">' + p.s + ' strokes</span>' : '') +
      (p.n ? '<span class="fact">Kangxi radical #' + p.n + '</span>' : '') +
      '</div><p>' + entry + '</p></div></div>' + fam +
      '<div class="sec"><h3>Jōyō kanji containing ' + g + ' (' + ks.length + ')</h3>' + (kanjiHTML || '<p class="muted small">None in this dictionary.</p>') + '</div>' +
      '<div class="sec"><h3>Common words</h3>' + (wordHTML || '<p class="muted small">No common JMdict words were stored for this part.</p>') + more +
      '<p class="small muted">Words from JMdict that use a Jōyō kanji containing this part.</p></div></div>';
    document.title = g + ' · component · Kanji Learning';
  }
  function showPart(g) {
    if (!g) return;
    gcPage('/part/' + g, g);
    detailGen++;
    var gen = detailGen;
    current = null;
    document.title = g + ' · component · Kanji Learning';
    $('#detail').innerHTML = '<p class="muted">Loading ' + esc(g) + '…</p>';
    loadPart(g).then(function (p) {
      if (gen !== detailGen) return;
      renderPart(p, g);
    }).catch(function () {
      if (gen !== detailGen) return;
      $('#detail').innerHTML = '<p>No component page for ' + esc(g) + '.</p>';
    });
  }
  function open(k, opts) {
    opts = opts || {};
    var d = BY[k]; if (!d) return;
    current = k;
    clearTimeout(histTimer);
    if (opts.delayHistory) histTimer = setTimeout(function () { if (current === k) { addHistory(k); if (view === 'history') renderHistory(); } }, 2500);
    else if (!opts.noHistory) addHistory(k);
    if (location.hash !== '#' + encodeURIComponent(k)) history.replaceState(null, '', '#' + encodeURIComponent(k));
    document.title = k + ' · Kanji Learning';
    gcPage('/k/' + k, k);
    var kokuji = d.m.indexOf('(kokuji)') >= 0;
    var meanings = d.m.filter(function (m) { return m !== '(kokuji)'; });
    var facts = ['<span class="fact">' + d.s + ' strokes</span>',
      '<span class="fact">Radical <span lang="ja">' + d.r[1] + '</span> (#' + d.r[0] + ')</span>',
      '<span class="fact">' + (d.g <= 6 ? 'Grade ' + d.g : 'Secondary school (Jōyō)') + '</span>'];
    if (d.j) facts.push('<span class="fact">' + OLDJLPT[d.j] + '</span>');
    if (d.f) facts.push('<span class="fact">Frequency #' + d.f + '</span>');
    if (kokuji) facts.push('<span class="fact">Kokuji (made in Japan)</span>');
    var gen = ++detailGen;
    var html = '<div class="hero"><div class="big" lang="ja">' + k + '</div><div class="hero-main">' +
      '<div class="meanings">' + esc(meanings.join(', ')) + '</div><div class="facts">' + facts.join('') + '</div></div>' +
      '<div class="hero-actions"><button id="detailStar" class="star' + (isFav(k) ? ' on' : '') + '" data-star="' + k + '" title="Favorite" aria-label="Favorite">★</button><div id="groupsBox" class="groups-box"></div></div></div>';
    html += '<div class="sec readings"><h3>Readings compared</h3><table class="cmp">' +
      '<tr><th>On\'yomi 音読み<span>Chinese-derived, katakana</span></th><td>' + (d.on.length ? d.on.map(function (r) { return rd(r, true); }).join('') : '<span class="muted">none (native Japanese only)</span>') + '</td></tr>' +
      '<tr><th>Kun\'yomi 訓読み<span>native Japanese, hiragana</span></th><td>' + (d.kun.length ? d.kun.map(function (r) { return rd(r, false); }).join('') : '<span class="muted">none</span>') + '</td></tr>' +
      '<tr><th>Hanyu Pinyin<span>Mandarin</span></th><td>' + (d.py.length ? d.py.map(function (p) { return '<span class="rd"><span class="kana">' + esc(p) + '</span></span>'; }).join('') : '<span class="muted">' + (kokuji ? 'none (kokuji, no Chinese reading)' : 'not in source data') + '</span>') + '</td></tr>' +
      '<tr><th>Hán Việt<span>Sino-Vietnamese</span></th><td>' + (d.hv.length ? d.hv.map(function (p) { return '<span class="rd"><span class="kana">' + esc(p) + '</span></span>'; }).join('') : '<span class="muted">not in source data</span>') + '</td></tr>' +
      '</table>' +
      (d.vf ? '<p class="small muted">Pinyin/Hán Việt taken from the KANJIDIC2 entry of the variant form <span lang="ja">' + d.vf + '</span>.</p>' : '') +
      '<div class="hint">Tip: on\'yomi, pinyin and Hán Việt all descend from Middle Chinese, so they often sound alike (e.g. 学 gaku · xué · học; 国 koku · guó · quốc). Kun\'yomi is the native Japanese word and is unrelated.</div></div>';
    html += '<div class="sec examples" id="exBox"><h3>Example sentences</h3><p class="muted small">Loading…</p></div>';
    html += '<div class="sec" id="structBox"><h3>Components and structure</h3><p class="muted small">Loading…</p></div>';
    html += '<div class="sec strokes"><h3>Stroke order</h3><div class="strokes-wrap"><div><div id="bigsvg" class="svgbox"></div>' +
      '<div class="row" style="margin-top:8px"><button class="btn primary" id="animBtn">▶ Animate</button><span class="small muted">Numbers mark where each stroke starts</span></div><p id="strokeNote" class="small muted"></p></div>' +
      '<div><div id="frames" class="frames"></div><div id="strokeNames"></div></div></div></div>';
    if (d.ex.length) html += '<div class="sec words"><h3>Common words</h3>' + d.ex.map(function (e) { return exampleHTML(e, k); }).join('') + '</div>';
    $('#detail').innerHTML = html;
    renderGroupsBox();
    loadStrokes(k).then(function (sd) {
      if (gen !== detailGen || current !== k) return;
      var paths = sd.p, types = Array.from(sd.t || '');
      if (paths.length !== d.s) $('#strokeNote').textContent = 'This diagram (KanjiVG glyph form) has ' + paths.length + ' strokes; KANJIDIC2 counts ' + d.s + ' for the Jōyō form.';
      $('#bigsvg').innerHTML = bigSVG(paths);
      $('#frames').innerHTML = paths.map(function (_, i) { return '<div class="frame">' + frameSVG(paths, i) + '<span class="fn">' + (i + 1) + '</span></div>'; }).join('');
      var names = paths.map(function (_, i) { var n = STROKE_EN[types[i]]; return n ? '<li>' + esc(n) + '</li>' : '<li class="muted">stroke ' + (i + 1) + '</li>'; }).join('');
      $('#strokeNames').innerHTML = '<div class="small" style="margin:10px 0 4px">Stroke by stroke (KanjiVG stroke types):</div><ol class="snames">' + names + '</ol>';
      if (opts.animate) animate();
    }).catch(function () { if (gen === detailGen && current === k) $('#bigsvg').innerHTML = '<p class="muted small" style="padding:12px">Stroke data could not be loaded.</p>'; });
    Promise.all([loadComp(k), loadStrokes(k)]).then(function (pair) {
      if (gen !== detailGen || current !== k) return;
      renderStruct(pair[0], pair[1] && pair[1].p, k);
    }).catch(function () { if (gen === detailGen && current === k) { var box = $('#structBox'); if (box) box.innerHTML = '<h3>Components and structure</h3><p class="muted small">Structure data could not be loaded.</p>'; } });
    loadExamples(k).then(function (rows) {
      if (gen !== detailGen || current !== k) return;
      var box = $('#exBox'); if (!box) return;
      if (!rows.length) { box.remove(); return; }
      box.innerHTML = '<h3>Example sentences</h3>' + rows.slice(0, 2).map(sentenceHTML).join('') +
        '<p class="small muted">Tanaka corpus (Tatoeba), CC BY 2.0 FR. “generated” lines are drafts.</p>';
    });
    document.querySelectorAll('.item').forEach(function (li) { li.classList.toggle('sel', li.getAttribute('data-k') === k); });
    if (view === 'history') renderHistory();
    if (!opts.keepScroll && window.innerWidth <= 820 && opts.scroll) $('#detail').scrollIntoView({ behavior: 'smooth' });
  }

  /* ---------- groups ---------- */
  function createGroup(forKanji) {
    var name = (prompt('Name for the new group (e.g. "Lesson 3", "Food", "Lab words"):') || '').trim();
    if (!name) return;
    var g = { id: newGroupId(), name: name.slice(0, 60), u: Date.now(), deleted: false };
    store.groups.push(g); save();
    if (forKanji) setGroup(forKanji, g.id, true);
    if (view === 'favorites') renderFavorites();
    renderGroupsBox();
  }

  /* ---------- export / merge / transfer link ---------- */
  var LINK_MAX = 12000, QR_MAX = 1700;
  function bundle() {
    return { v: 3, historyClearedAt: store.historyClearedAt || 0, history: store.history, favorites: store.favorites, groups: store.groups, quiz: store.quiz || { miss: {}, best: 0, missBy: {} } };
  }
  function visibleSnap() {
    return {
      h: store.history.filter(function (h) { return h && !h.deleted; }).map(function (h) { return h.k; }),
      f: Object.keys(store.favorites).filter(isFav),
      g: liveGroups().map(function (g) { return g.id; })
    };
  }
  function replaceStore(next) {
    pauseSync = true;
    store = next;
    save();
    pauseSync = false;
    refreshStars();
    if (view === 'history') renderHistory();
    if (view === 'favorites') renderFavorites();
    if (view === 'quiz') renderQuizSetup();
  }
  function mergeIncoming(inc) {
    if (!inc || typeof inc !== 'object') throw new Error('Not a Kanji Learning backup.');
    var lib = inc.data && typeof inc.data === 'object' ? inc.data : inc;
    if (!Array.isArray(lib.history) || typeof lib.favorites !== 'object') throw new Error('Not a Kanji Learning backup.');
    var before = visibleSnap();
    var next = KanjiMerge.mergeState(store, lib);
    replaceStore(next);
    scheduleCloudSync();
    var after = visibleSnap();
    function added(a, b) { return b.filter(function (k) { return a.indexOf(k) < 0; }).length; }
    return { addedH: added(before.h, after.h), hist: after.h.length, addedF: added(before.f, after.f), fav: after.f.length, addedG: added(before.g, after.g), groups: after.g.length };
  }
  function mergeSummary(s) {
    return 'Merged. History +' + s.addedH + ' new (' + s.hist + ' visible). Favorites +' + s.addedF + ' (' + s.fav + '). Groups +' + s.addedG + ' (' + s.groups + '). Importing the same data again does not double counts.';
  }
  function exportData() {
    var blob = new Blob([JSON.stringify({ app: 'kanji-learning', exported: new Date().toISOString(), data: bundle() }, null, 2)], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'kanji-learning-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    var snap = visibleSnap();
    $('#backupMsg').textContent = 'File saved: ' + snap.h.length + ' history, ' + snap.f.length + ' favorites, ' + snap.g.length + ' groups.';
  }
  function importData(text) {
    var obj = JSON.parse(text), inc = obj && obj.data ? obj.data : obj;
    var sum = mergeIncoming(inc);
    $('#backupMsg').textContent = mergeSummary(sum);
    showView(view); refreshStars();
    if (view === 'quiz') renderQuizSetup();
  }
  function bytesToB64url(bytes) {
    var s = '', i, step = 0x8000;
    for (i = 0; i < bytes.length; i += step) s += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlToBytes(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function packBundle() {
    var encoded = new TextEncoder().encode(JSON.stringify(bundle()));
    if (!window.CompressionStream) return Promise.resolve('0' + bytesToB64url(encoded));
    var stream = new Blob([encoded]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (buf) { return '1' + bytesToB64url(new Uint8Array(buf)); });
  }
  function unpackBundle(payload) {
    var kind = payload.charAt(0), bytes = b64urlToBytes(payload.slice(1));
    if (kind === '0') return Promise.resolve(JSON.parse(new TextDecoder().decode(bytes)));
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (buf) { return JSON.parse(new TextDecoder().decode(buf)); });
  }
  function loadQrLib() {
    if (window.qrcode) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'qr.js?v=' + HW_V;
      s.onload = function () { res(); };
      s.onerror = rej;
      document.body.appendChild(s);
    });
  }
  function showQr(url) {
    var box = $('#qrBox'); if (!box) return;
    loadQrLib().then(function () {
      var qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    }).catch(function () { box.innerHTML = '<p class="muted small">QR code library could not be loaded. Use the link or the file.</p>'; });
  }
  function copyTransfer() {
    packBundle().then(function (payload) {
      var url = location.origin + location.pathname + '#sync/' + payload;
      var box = $('#syncLink'), msg = $('#backupMsg'), qr = $('#qrBox');
      if (url.length > LINK_MAX) {
        if (box) box.classList.add('hidden');
        if (qr) qr.innerHTML = '';
        msg.textContent = 'Too big for a link (' + url.length + ' characters). Use Export JSON, then Import and merge on the other device.';
        return;
      }
      if (box) { box.value = url; box.classList.remove('hidden'); box.focus(); box.select(); }
      var copied = 'Link ready';
      var done = function (ok) {
        copied = ok ? 'Link copied' : 'Link is in the box (clipboard blocked)';
        var extra = url.length > QR_MAX ? ' Too long for a reliable QR code (' + url.length + ' characters) — paste the link, or use the file.' : ' Scan the code on the other device.';
        msg.textContent = copied + ' (' + url.length + ' characters). Opening it merges. ' + extra;
        if (url.length <= QR_MAX) showQr(url);
        else if (qr) qr.innerHTML = '';
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
      else done(false);
    }).catch(function (err) { $('#backupMsg').textContent = 'Could not build a link: ' + err.message; });
  }
  function consumeSyncHash() {
    var h = '';
    try { h = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { return Promise.resolve(); }
    if (h.indexOf('sync/') !== 0) return Promise.resolve();
    return unpackBundle(h.slice(5)).then(function (obj) {
      var sum = mergeIncoming(obj);
      history.replaceState(null, '', location.pathname + location.search);
      var text = mergeSummary(sum) + ' From the transfer link.';
      var note = $('#backupMsg'); if (note) note.textContent = text;
    }).catch(function () {
      var note = $('#backupMsg'); if (note) note.textContent = 'This transfer link could not be read. Export a file instead.';
    });
  }

  /* ---------- quiz ---------- */
  var quizRound = null;
  function glossOf(d) {
    var m = (d.m || []).filter(function (x) { return x && x.charAt(0) !== '('; });
    return m[0] || '';
  }
  function shuffle(arr) {
    var i, j, t;
    for (i = arr.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }
  function quizPool(which) {
    var keys = [], seen = {};
    if (which === 'favorites') keys = Object.keys(store.favorites);
    else if (which === 'recent') keys = store.history.filter(function (h) { return !h.deleted; }).slice().sort(function (a, b) { return b.t - a.t; }).slice(0, 40).map(function (h) { return h.k; });
    else if (which.indexOf('group:') === 0) {
      var id = which.slice(6);
      keys = Object.keys(store.favorites).filter(function (k) { return isFav(k) && groupOn(store.favorites[k], id); });
    } else {
      store.history.forEach(function (h) { if (h && h.k && !h.deleted) seen[h.k] = 1; });
      Object.keys(store.favorites).forEach(function (k) { if (isFav(k)) seen[k] = 1; });
      keys = Object.keys(seen);
    }
    return keys.filter(function (k) { return BY[k] && glossOf(BY[k]); });
  }
  function pickWeighted(list, n) {
    var pool = list.slice(), out = [], guard = 0;
    store.quiz = store.quiz || { miss: {}, best: 0 };
    while (out.length < n && pool.length && guard++ < 100) {
      var weights = pool.map(function (k) { return 1 + ((store.quiz.miss && store.quiz.miss[k]) || 0) * 3; });
      var sum = 0, i, acc = 0, r;
      weights.forEach(function (w) { sum += w; });
      r = Math.random() * sum;
      for (i = 0; i < pool.length; i++) { acc += weights[i]; if (acc >= r) break; }
      if (i >= pool.length) i = pool.length - 1;
      out.push(pool.splice(i, 1)[0]);
    }
    return out;
  }
  function distractKanji(k, meaning) {
    var out = [k], used = {}; used[k] = 1; used[meaning] = 1;
    var i, d, g;
    for (i = 0; i < DATA.length && out.length < 4; i++) {
      d = DATA[Math.floor(Math.random() * DATA.length)];
      g = glossOf(d);
      if (!used[d.k] && g && g !== meaning) { used[d.k] = 1; out.push(d.k); }
    }
    return shuffle(out.slice(0, 4));
  }
  function distractGloss(d) {
    var correct = glossOf(d), out = [correct], used = {}; used[correct] = 1;
    var i, g;
    for (i = 0; i < DATA.length && out.length < 4; i++) {
      g = glossOf(DATA[Math.floor(Math.random() * DATA.length)]);
      if (g && !used[g]) { used[g] = 1; out.push(g); }
    }
    return shuffle(out.slice(0, 4));
  }
  function readingOf(d) {
    if (d.on && d.on.length) return d.on[0];
    if (d.kun && d.kun.length) return cleanReading(d.kun[0]);
    return '';
  }
  function distractReading(d) {
    var correct = readingOf(d), out = [correct], used = {}; used[correct] = 1;
    var i, r;
    for (i = 0; i < DATA.length && out.length < 4; i++) {
      r = readingOf(DATA[Math.floor(Math.random() * DATA.length)]);
      if (r && !used[r]) { used[r] = 1; out.push(r); }
    }
    return shuffle(out.slice(0, 4));
  }
  function makeQuestion(k) {
    var d = BY[k], kind = ['m2k', 'k2m', 'k2r'][Math.floor(Math.random() * 3)];
    var prompt, choices, correct;
    if (kind === 'm2k') {
      correct = k;
      prompt = 'Which kanji means “' + esc(glossOf(d)) + '”?';
      choices = distractKanji(k, glossOf(d)).map(function (opt) { return { html: '<span class="quiz-k" lang="ja">' + opt + '</span>', ok: opt === correct }; });
    } else if (kind === 'k2m') {
      correct = glossOf(d);
      prompt = '<span class="quiz-k" lang="ja">' + k + '</span> means…';
      choices = distractGloss(d).map(function (opt) { return { html: esc(opt), ok: opt === correct }; });
    } else {
      correct = readingOf(d);
      prompt = 'How do you read <span class="quiz-k" lang="ja">' + k + '</span>?';
      choices = distractReading(d).map(function (opt) { return { html: '<span lang="ja">' + esc(opt) + '</span> <span class="muted">' + esc(romaji(cleanReading(opt))) + '</span>', ok: opt === correct }; });
    }
    return { k: k, prompt: prompt, choices: choices, meaning: glossOf(d), reading: readingOf(d) };
  }
  function renderQuizSetup() {
    var sel = $('#quizSource'); if (!sel) return;
    var cur = sel.value || 'all';
    var html = '<option value="all">History and favorites</option><option value="favorites">Favorites</option><option value="recent">Recent</option>';
    liveGroups().forEach(function (g) { html += '<option value="group:' + g.id + '">' + esc(g.name) + '</option>'; });
    sel.innerHTML = html;
    if ([].some.call(sel.options, function (o) { return o.value === cur; })) sel.value = cur;
    var streak = $('#quizStreak');
    if (streak) streak.textContent = store.quiz && store.quiz.best ? 'Best streak ' + store.quiz.best : '';
  }
  function startQuiz() {
    var which = ($('#quizSource') && $('#quizSource').value) || 'all';
    var pool = quizPool(which);
    var msg = $('#quizMsg');
    if (pool.length < 4) {
      if (msg) msg.textContent = 'Need at least 4 kanji. Open a few from search, or star them. This round uses ' + (which === 'favorites' ? 'favorites' : which === 'recent' ? 'recent history' : which.indexOf('group:') === 0 ? 'that group' : 'history and favorites') + ' (' + pool.length + ' so far).';
      return;
    }
    if (msg) msg.textContent = '';
    var picks = pickWeighted(pool, Math.min(10, pool.length));
    while (picks.length < 10) picks.push(pool[Math.floor(Math.random() * pool.length)]);
    quizRound = { items: picks.map(makeQuestion), i: 0, score: 0, streak: 0, answered: false };
    $('#quizSetup').classList.add('hidden');
    $('#quizPlay').classList.remove('hidden');
    renderQuizQuestion();
  }
  function renderQuizQuestion() {
    var q = quizRound.items[quizRound.i];
    quizRound.answered = false;
    $('#quizProgress').textContent = 'Question ' + (quizRound.i + 1) + ' of ' + quizRound.items.length + ' · score ' + quizRound.score + ' · streak ' + quizRound.streak;
    $('#quizPrompt').innerHTML = q.prompt;
    $('#quizOptions').innerHTML = q.choices.map(function (c, i) {
      return '<button type="button" class="quiz-opt" data-qi="' + i + '">' + c.html + '</button>';
    }).join('');
    $('#quizFeedback').textContent = '';
    $('#quizNext').classList.add('hidden');
  }
  function answerQuiz(idx) {
    if (!quizRound || quizRound.answered) return;
    var q = quizRound.items[quizRound.i];
    var choice = q.choices[idx];
    if (!choice) return;
    quizRound.answered = true;
    store.quiz = store.quiz || { miss: {}, best: 0, missBy: {} };
    var ok = !!choice.ok;
    if (ok) { quizRound.score++; quizRound.streak++; }
    else quizRound.streak = 0;
    var id = deviceId();
    store.quiz.missBy = store.quiz.missBy || {};
    store.quiz.missBy[q.k] = store.quiz.missBy[q.k] || {};
    var cell = store.quiz.missBy[q.k][id] || { p: 0, n: 0 };
    if (ok) cell.n += 1; else cell.p += 1;
    store.quiz.missBy[q.k][id] = cell;
    var total = KanjiMerge.missTotal(store.quiz.missBy[q.k]);
    if (total) store.quiz.miss[q.k] = total; else delete store.quiz.miss[q.k];
    if (quizRound.streak > (store.quiz.best || 0)) store.quiz.best = quizRound.streak;
    save();
    document.querySelectorAll('.quiz-opt').forEach(function (btn, i) {
      btn.disabled = true;
      if (q.choices[i].ok) btn.classList.add('ok');
      else if (i === idx) btn.classList.add('bad');
    });
    var read = q.reading ? ' · ' + q.reading : '';
    $('#quizFeedback').innerHTML = (ok ? 'Yes. ' : 'Not quite. ') + '<a href="#' + encodeURIComponent(q.k) + '" lang="ja">' + q.k + '</a> means ' + esc(q.meaning) + esc(read) + '.';
    $('#quizProgress').textContent = 'Question ' + (quizRound.i + 1) + ' of ' + quizRound.items.length + ' · score ' + quizRound.score + ' · streak ' + quizRound.streak;
    var next = $('#quizNext');
    next.classList.remove('hidden');
    next.textContent = quizRound.i + 1 >= quizRound.items.length ? 'See score' : 'Next';
  }
  function nextQuiz() {
    if (!quizRound) return;
    if (quizRound.i + 1 >= quizRound.items.length) {
      $('#quizPrompt').textContent = 'Round over';
      $('#quizOptions').innerHTML = '';
      $('#quizFeedback').innerHTML = 'You got <strong>' + quizRound.score + '</strong> / ' + quizRound.items.length + '. Best streak ' + (store.quiz.best || quizRound.streak) + '.';
      $('#quizProgress').textContent = '';
      $('#quizNext').classList.add('hidden');
      $('#quizSetup').classList.remove('hidden');
      renderQuizSetup();
      quizRound = null;
      return;
    }
    quizRound.i++;
    renderQuizQuestion();
  }

  /* ---------- theme ---------- */
  function applyTheme(t) { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
  applyTheme(localStorage.getItem(THEME_KEY));
  $('#themeBtn').addEventListener('click', function () {
    var cur = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var nt = cur === 'dark' ? 'light' : 'dark'; localStorage.setItem(THEME_KEY, nt); applyTheme(nt);
  });

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    var spk = t.closest('.speak'); if (spk) { e.stopPropagation(); e.preventDefault(); toggleSpeak(spk); return; }
    var hint = t.closest('[data-ask]'); if (hint) { submitAsk(hint.getAttribute('data-ask')); return; }
    var star = t.closest('[data-star]'); if (star) { e.stopPropagation(); toggleFav(star.getAttribute('data-star')); return; }
    var un = t.closest('[data-unhist]'); if (un) { e.stopPropagation(); var hk = un.getAttribute('data-unhist'); store.history.forEach(function (h) { if (h.k === hk) { h.deleted = true; h.u = Date.now(); } }); save(); renderHistory(); return; }
    var ng = t.closest('[data-newgroup-for]'); if (ng) { createGroup(ng.getAttribute('data-newgroup-for')); return; }
    var chip = t.closest('[data-group]'); if (chip) { favGroup = chip.getAttribute('data-group'); renderFavorites(); return; }
    var tab = t.closest('.tab'); if (tab) { showView(tab.getAttribute('data-view')); return; }
    var it = t.closest('[data-k]'); if (it && !t.closest('input')) { open(it.getAttribute('data-k'), { scroll: true, animate: !!it.closest('#askThread') }); return; }
    if (t.id === 'animBtn') animate();
    if (t.id === 'newGroup') createGroup(null);
    if (t.id === 'renameGroup') {
      var g = store.groups.filter(function (x) { return x.id === favGroup; })[0];
      var nm = g && (prompt('Rename group:', g.name) || '').trim();
      if (nm) { g.name = nm.slice(0, 60); g.u = Date.now(); save(); renderFavorites(); renderGroupsBox(); }
    }
    if (t.id === 'deleteGroup') {
      var g2 = store.groups.filter(function (x) { return x.id === favGroup; })[0];
      if (g2 && confirm('Delete the group "' + g2.name + '"? The kanji stay in your favorites.')) {
        var nowG = Date.now();
        g2.deleted = true; g2.u = nowG;
        Object.keys(store.favorites).forEach(function (k) {
          var f = store.favorites[k];
          if (f && f.groups && !Array.isArray(f.groups) && f.groups[g2.id]) f.groups[g2.id] = { on: false, u: nowG };
        });
        favGroup = 'all'; save(); renderFavorites(); renderGroupsBox();
      }
    }
    if (t.id === 'clearHistory') {
      var nHist = store.history.filter(function (h) { return !h.deleted; }).length;
      if (nHist && confirm('Clear all ' + nHist + ' history items? This cannot be undone (export a backup first if unsure).')) {
        var nowC = Date.now();
        store.historyClearedAt = nowC;
        store.history.forEach(function (h) { h.deleted = true; h.u = nowC; });
        save(); renderHistory();
      }
    }
    if (t.id === 'syncBar' || (t.closest && t.closest('#syncBar'))) {
      var sheet = document.querySelector('.backup');
      if (sheet) {
        var opened = sheet.classList.toggle('open');
        var barBtn = $('#syncBar');
        if (barBtn) barBtn.setAttribute('aria-expanded', opened ? 'true' : 'false');
      }
      return;
    }
    if (document.querySelector('.backup.open') && !(t.closest && t.closest('.backup'))) {
      document.querySelector('.backup').classList.remove('open');
      var barBtn2 = $('#syncBar');
      if (barBtn2) barBtn2.setAttribute('aria-expanded', 'false');
    }
    if (t.id === 'gSignIn') signInGoogle();
    var hdr = t.closest && t.closest('#hdrSync');
    if (hdr) {
      if (!optedIn()) signInGoogle();
      else if (hdr.classList.contains('is-warn')) { clearTimeout(syncTimer); syncNow(true); }
      else {
        var panel = document.querySelector('.backup');
        if (panel) {
          panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          panel.classList.add('flash');
          setTimeout(function () { panel.classList.remove('flash'); }, 1400);
        }
      }
      return;
    }
    if (t.id === 'gSyncNow') { clearTimeout(syncTimer); syncNow(false); }
    if (t.id === 'gSignOut') signOutGoogle();
    if (t.id === 'gReconnectBtn') { clearTimeout(syncTimer); syncNow(true); }
    if (t.id === 'clearAsk') { askLog = []; saveAsk(); renderAsk(); }
    if (t.id === 'exportBtn') exportData();
    if (t.id === 'syncLinkBtn') copyTransfer();
    if (t.id === 'quizStart') startQuiz();
    if (t.id === 'quizNext') nextQuiz();
    var qi = t.closest && t.closest('[data-qi]'); if (qi) { answerQuiz(+qi.getAttribute('data-qi')); return; }
    if (t.id === 'hwToggle') toggleHandwriting();
    if (t.id === 'partMore') {
      document.querySelectorAll('.part-extra').forEach(function (el) { el.classList.remove('hidden'); });
      t.remove();
      return;
    }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches('[data-setgroup]')) { setGroup(current, t.getAttribute('data-setgroup'), t.checked); if (view === 'favorites') renderFavorites(); }
    if (t.id === 'importFile' && t.files[0]) {
      var fr = new FileReader();
      fr.onload = function () { try { importData(fr.result); } catch (err) { $('#backupMsg').textContent = 'Import failed: ' + err.message; } t.value = ''; };
      fr.readAsText(t.files[0]);
    }
  });
  var HW_V = 'RELEASE';
  var hwReady = null;
  function submitSearch() {
    window.kanjiGc('/search', 'Search submitted', true);
    renderResults();
    var f = document.querySelector('#results .item');
    if ($('#q').value.trim() && f) open(f.getAttribute('data-k'), { scroll: true });
  }
  var searchForm = $('#searchForm');
  if (searchForm) searchForm.addEventListener('submit', function (e) { e.preventDefault(); submitSearch(); });
  function openHandwriting() {
    var pad = $('#hwPad'), btn = $('#hwToggle');
    if (!pad) return;
    if (!DATA.length) { setTimeout(openHandwriting, 40); return; }
    pad.classList.remove('hidden');
    if (btn) btn.setAttribute('aria-pressed', 'true');
    if (!hwReady) {
      hwReady = new Promise(function (res, rej) {
        var s = document.createElement('script');
        s.src = 'hw.js?v=' + HW_V;
        s.onload = function () { res(); };
        s.onerror = function () { hwReady = null; rej(new Error('hw.js')); };
        document.body.appendChild(s);
      }).then(function () {
        return window.KanjiHW.start(DATA.map(function (d) { return d.k; }), 'data/hw.bin?v=' + HW_V);
      });
    }
    hwReady.then(function () {
      requestAnimationFrame(function () { window.dispatchEvent(new Event('resize')); });
    }).catch(function () {});
  }
  function toggleHandwriting() {
    var pad = $('#hwPad');
    if (!pad) return;
    if (pad.classList.contains('hidden')) { window.kanjiGc('/hw-open', 'Handwriting pad opened', true); openHandwriting(); }
    else {
      pad.classList.add('hidden');
      var btn = $('#hwToggle');
      if (btn) btn.setAttribute('aria-pressed', 'false');
    }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.repeat) return;
    var pad = $('#hwPad');
    if (!pad || pad.classList.contains('hidden')) return;
    var tgt = e.target;
    if (tgt && tgt.closest && tgt.closest('button, a, textarea, #searchForm, #view-ask')) return;
    e.preventDefault();
    submitSearch();
  });
  var deb; $('#q').addEventListener('input', function () { clearTimeout(deb); deb = setTimeout(renderResults, 120); });
  /* ---------- Google Drive appData sync ---------- */
  var GIS_CLIENT = '562520675126-r759u3od5k0ujnaotj6j5n5saqlv5goh.apps.googleusercontent.com';
  var DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  /* Identity scopes name the account for a silent refresh. Drive access stays appdata only. */
  var TOKEN_SCOPE = 'openid email ' + DRIVE_SCOPE;
  var DRIVE_FILE = 'kanji-learning-library.json';
  var SYNC_DEBOUNCE = 5000;
  var tokenClient = null, gToken = null, syncTimer = null, syncing = false, syncAgain = false, driveFileId = '';
  function setGStatus(text) { var el = $('#gStatus'); if (el) el.textContent = text || ''; paintHdr(text || ''); }
  function showReconnect(on) { var el = $('#gReconnect'); if (el) el.classList.toggle('hidden', !on); }
  function optedIn() { try { return localStorage.getItem(GSYNC_KEY) === '1'; } catch (e) { return false; } }
  function paintBar(name, cls) {
    var bar = $('#syncBar'), lab = $('#syncBarLabel');
    if (!bar || !lab) return;
    bar.classList.remove('is-out', 'is-ok', 'is-busy', 'is-off', 'is-warn');
    if (cls) bar.classList.add(cls);
    lab.textContent = name === 'Sign in' ? 'Sign in to sync' : name;
  }
  function paintHdr(text) {
    var btn = $('#hdrSync'), label = $('#hdrSyncLabel');
    if (btn && label) btn.classList.remove('is-out', 'is-ok', 'is-busy', 'is-off', 'is-warn');
    if (!optedIn()) {
      if (btn && label) {
        btn.classList.add('is-out');
        label.textContent = 'Sign in';
        btn.setAttribute('aria-label', 'Sign in with Google to sync');
        btn.title = 'Sign in with Google to sync';
      }
      paintBar('Sign in', 'is-out');
      return;
    }
    var mode = 'signed', name = 'Signed in', cls = '', syncedAt = 0;
    try { syncedAt = +localStorage.getItem(SYNC_AT_KEY) || 0; } catch (e) { syncedAt = 0; }
    if (/reconnect/i.test(text)) { mode = 'reconnect'; name = 'Reconnect'; cls = 'is-warn'; }
    else if (/Offline/.test(text)) { mode = 'offline'; name = 'Offline'; cls = 'is-off'; }
    else if (/Syncing/.test(text)) { mode = 'syncing'; name = 'Syncing…'; cls = 'is-busy'; }
    else if (/Synced/.test(text) || (!text && syncedAt)) { mode = 'synced'; name = 'Synced ✓'; cls = 'is-ok'; }
    else if (!text && typeof navigator !== 'undefined' && navigator.onLine === false) { mode = 'offline'; name = 'Offline'; cls = 'is-off'; }
    if (btn && label) {
      if (cls) btn.classList.add(cls);
      label.textContent = name;
      var tip = mode === 'reconnect' ? 'Reconnect sync' : (mode === 'signed' ? 'Signed in. Open sync options' : name + '. Open sync options');
      btn.setAttribute('aria-label', tip);
      btn.title = tip;
    }
    paintBar(name, cls);
  }
  function renderGSync() {
    var on = optedIn();
    var sign = $('#gSignIn'), box = $('#gSigned'), who = $('#gWho'), when = $('#gWhen');
    if (sign) sign.classList.toggle('hidden', on);
    if (box) box.classList.toggle('hidden', !on);
    if (who) who.textContent = accountLabel();
    var at = 0;
    try { at = +localStorage.getItem(SYNC_AT_KEY) || 0; } catch (e2) { at = 0; }
    if (when) when.textContent = at ? 'Last synced ' + new Date(at).toLocaleString() : 'Not synced yet';
    paintHdr(($('#gStatus') && $('#gStatus').textContent) || '');
  }
  function scheduleCloudSync() {
    if (!optedIn()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setGStatus('Offline. Changes stay on this device until you are back online.');
      return;
    }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { syncNow(false); }, SYNC_DEBOUNCE);
  }
  function initTokenClient() {
    if (tokenClient || !window.google || !google.accounts || !google.accounts.oauth2) return;
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: GIS_CLIENT,
      scope: TOKEN_SCOPE,
      include_granted_scopes: true,
      callback: function () {},
      error_callback: function () {}
    });
  }
  function accountHint() { try { return localStorage.getItem(GHINT_KEY) || ''; } catch (e) { return ''; } }
  function accountLabel() { var h = accountHint(); return h.indexOf('@') >= 0 ? h : 'Signed in'; }
  function loadStoredToken() {
    try {
      var access = localStorage.getItem(GTOKEN_KEY) || '';
      var exp = +localStorage.getItem(GEXP_KEY) || 0;
      if (access && exp - Date.now() > 60000) { gToken = { access_token: access, expiresAt: exp }; return true; }
    } catch (e) { /* ignore */ }
    return false;
  }
  function clearStoredToken() {
    gToken = null;
    try { localStorage.removeItem(GTOKEN_KEY); localStorage.removeItem(GEXP_KEY); } catch (e) { /* ignore */ }
  }
  function rememberToken(access, expiresAt) {
    gToken = { access_token: access, expiresAt: expiresAt };
    try {
      localStorage.setItem(GSYNC_KEY, '1');
      localStorage.setItem(GTOKEN_KEY, access);
      localStorage.setItem(GEXP_KEY, String(expiresAt));
    } catch (e) { /* ignore */ }
    if (!accountHint()) {
      fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + access } }).then(function (r) {
        return r.ok ? r.json() : null;
      }).then(function (info) {
        var hint = info && (info.email || info.sub);
        if (!hint) return;
        try { localStorage.setItem(GHINT_KEY, hint); } catch (e2) { /* ignore */ }
        renderGSync();
      }).catch(function () {});
    }
  }
  function whenGis() {
    return new Promise(function (resolve, reject) {
      var n = 0;
      (function tick() {
        initTokenClient();
        if (tokenClient) { resolve(); return; }
        if (n++ > 40) { reject(new Error('Google sign-in did not load.')); return; }
        setTimeout(tick, 250);
      })();
    });
  }
  function needsInteraction(err) {
    var t = err ? String(err.error || err.type || err.message || '') : '';
    return /interaction_required|consent_required|login_required|popup_closed|popup_failed|access_denied/i.test(t);
  }
  function requestToken(interactive, attempt) {
    return whenGis().then(function () {
      return new Promise(function (resolve, reject) {
        var settled = false;
        function finish(err, token) { if (settled) return; settled = true; if (err) reject(err); else resolve(token); }
        tokenClient.callback = function (resp) {
          if (resp && resp.access_token) {
            rememberToken(resp.access_token, Date.now() + ((+resp.expires_in || 3600) * 1000));
            finish(null, resp.access_token);
          } else finish(resp || { error: 'interaction_required' });
        };
        tokenClient.error_callback = function (err) { finish(err || { error: 'interaction_required' }); };
        var opts = { prompt: interactive ? 'consent' : '' };
        var hint = accountHint();
        if (hint) opts.hint = hint;
        try { tokenClient.requestAccessToken(opts); }
        catch (e) { finish(e); }
      });
    }).catch(function (err) {
      if (!interactive && attempt < 1) return requestToken(false, attempt + 1);
      throw err;
    });
  }
  function ensureToken(interactive) {
    if (!gToken) loadStoredToken();
    if (gToken && gToken.expiresAt - Date.now() > 60000) return Promise.resolve(gToken.access_token);
    clearStoredToken();
    return requestToken(!!interactive, 0);
  }
  function driveFetch(token, url, opts) {
    opts = opts || {};
    opts.headers = opts.headers || {};
    opts.headers.Authorization = 'Bearer ' + token;
    return fetch(url, opts).then(function (r) {
      if (r.status === 401) { clearStoredToken(); var err = new Error('unauthorized'); err.status = 401; throw err; }
      if (!r.ok) return r.text().then(function (t) { var err = new Error('Drive error ' + r.status); err.status = r.status; throw err; });
      var ct = r.headers.get('content-type') || '';
      if (ct.indexOf('json') >= 0) return r.json();
      return r.text();
    });
  }
  function listDriveFile(token) {
    var q = encodeURIComponent("name = '" + DRIVE_FILE + "' and trashed = false");
    return driveFetch(token, 'https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,name)&q=' + q).then(function (data) {
      var files = (data && data.files) || [];
      return files.length ? files[0].id : '';
    });
  }
  function createDrive(token, json) {
    var boundary = 'kanji_sync_boundary';
    var meta = JSON.stringify({ name: DRIVE_FILE, parents: ['appDataFolder'] });
    var body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta +
      '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + json + '\r\n--' + boundary + '--';
    return driveFetch(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: body
    }).then(function (file) { return file && file.id; });
  }
  function updateDrive(token, id, json) {
    return driveFetch(token, 'https://www.googleapis.com/upload/drive/v3/files/' + encodeURIComponent(id) + '?uploadType=media', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: json
    });
  }
  function pullAndPush(token) {
    var remote = null;
    return listDriveFile(token).then(function (id) {
      driveFileId = id || '';
      if (!id) return null;
      return driveFetch(token, 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media').then(function (body) {
        remote = typeof body === 'string' ? JSON.parse(body) : body;
        if (remote && !KanjiMerge.sameLibrary(remote, bundle())) replaceStore(KanjiMerge.mergeState(store, remote));
      });
    }).then(function () {
      var json = JSON.stringify(bundle());
      if (remote && KanjiMerge.sameLibrary(remote, bundle())) return null;
      if (!driveFileId) return createDrive(token, json).then(function (id) { driveFileId = id || ''; });
      return updateDrive(token, driveFileId, json);
    });
  }
  function syncNow(interactive) {
    if (!optedIn() && !interactive) return Promise.resolve();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setGStatus('Offline. Changes stay on this device until you are back online.');
      return Promise.resolve();
    }
    if (syncing) { syncAgain = true; return Promise.resolve(); }
    syncing = true;
    setGStatus('Syncing…');
    function attempt(token) { return pullAndPush(token); }
    return ensureToken(!!interactive).then(attempt).catch(function (err) {
      if (err && err.status === 401) return ensureToken(false).then(attempt);
      throw err;
    }).then(function () {
      try { localStorage.setItem(SYNC_AT_KEY, String(Date.now())); } catch (e) { /* ignore */ }
      showReconnect(false);
      renderGSync();
      setGStatus('Synced.');
    }).catch(function (err) {
      if (needsInteraction(err)) { showReconnect(true); setGStatus('Saved on this device. Sync needs a quick reconnect.'); }
      else setGStatus('Saved on this device. Sync will retry.' + (err && err.message ? ' ' + err.message : ''));
    }).then(function () {
      syncing = false;
      if (syncAgain) { syncAgain = false; return syncNow(false); }
    });
  }
  function signInGoogle() {
    setGStatus('Opening Google…');
    showReconnect(false);
    ensureToken(true).then(function () {
      try { localStorage.setItem(GSYNC_KEY, '1'); } catch (e) { /* ignore */ }
      renderGSync();
      return syncNow(false);
    }).catch(function (err) {
      if (needsInteraction(err)) setGStatus('Sign-in was cancelled. Your library stays on this device.');
      else setGStatus((err && err.message) || 'Could not sign in. Your library stays on this device.');
    });
  }
  function signOutGoogle() {
    var token = gToken && gToken.access_token;
    if (!token) { try { token = localStorage.getItem(GTOKEN_KEY) || ''; } catch (e0) { token = ''; } }
    clearStoredToken();
    driveFileId = '';
    clearTimeout(syncTimer);
    try { localStorage.removeItem(GSYNC_KEY); localStorage.removeItem(GHINT_KEY); } catch (e) { /* ignore */ }
    showReconnect(false);
    renderGSync();
    setGStatus('Signed out. This device keeps its copy.');
    if (token && window.google && google.accounts && google.accounts.oauth2 && google.accounts.oauth2.revoke) {
      try { google.accounts.oauth2.revoke(token, function () {}); } catch (e2) { /* ignore */ }
    }
  }
  loadStoredToken();
  renderGSync();
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') syncNow(false); });
  window.addEventListener('online', function () { syncNow(false); });

  function routeHash() {
    var h = '';
    try { h = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e2) { h = location.hash.replace(/^#/, ''); }
    if (h.indexOf('sync/') === 0) { consumeSyncHash().then(function () { showView(view); refreshStars(); }); return; }
    if (h.indexOf('part/') === 0) { showPart(h.slice(5)); return; }
    if (BY[h] && h !== current) open(h);
  }
  window.addEventListener('hashchange', routeHash);
  window.addEventListener('storage', function (e) { if (e.key === STORE_KEY) { store = loadStore(); showView(view); refreshStars(); } });

  /* ---------- boot ---------- */
  var syncReady = consumeSyncHash();
  fetch('data/kanji.json').then(function (r) { return r.json(); }).then(function (data) {
    DATA = data; buildIndex();
    renderResults();
    return syncReady;
  }).then(function () {
    var h = '';
    try { h = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e2) { h = ''; }
    if (h.indexOf('part/') === 0) showPart(h.slice(5));
    else if (BY[h]) open(h);
    else open('学', { noHistory: true });
    if (optedIn()) syncNow(false);
  }).catch(function (e) { $('#detail').innerHTML = '<p>Could not load data/kanji.json (' + esc(e.message) + '). If you opened the file directly, serve the folder over http (e.g. GitHub Pages or <code>python3 -m http.server</code>).</p>'; });

  /* ---------- ask thread ---------- */
  function loadAsk() { try { var a = JSON.parse(localStorage.getItem(ASK_KEY)); if (Array.isArray(a)) return a.filter(function (s) { return typeof s === 'string' && s.trim(); }).slice(-40); } catch (e2) { /* ignore */ } return []; }
  var askLog = loadAsk(), askGen = 0;
  function saveAsk() { try { localStorage.setItem(ASK_KEY, JSON.stringify(askLog)); } catch (e2) { /* ignore */ } }
  function readingBits(d) {
    function one(r) {
      var say = cleanReading(r), disp = r;
      if (r.indexOf('.') >= 0) { var p = r.split('.'); disp = esc(p[0]) + '<span class="ok">' + esc(p[1]) + '</span>'; }
      else disp = esc(r).replace(/-/g, '‑');
      return '<span class="rd"><span class="kana" lang="ja">' + disp + '</span>' + speakBtn('ja', say, 'Play ' + say) + '</span>';
    }
    return d.on.map(one).join('') + d.kun.map(one).join('');
  }
  function renderAsk() {
    var thread = $('#askThread'); if (!thread) return;
    var gen = ++askGen;
    if (!askLog.length) {
      thread.innerHTML = '<div class="bubble bot"><p>Ask in ordinary words. A few things that work:</p><div class="hints">' +
        ASK_HINTS.map(function (h) { return '<button type="button" class="hint-btn" data-ask="' + esc(h) + '">' + esc(h) + '</button>'; }).join('') + '</div></div>';
      return;
    }
    thread.innerHTML = askLog.map(function (q) {
      var a = ask(q);
      var words = a.words.length ? '<div class="ask-words">' + a.words.map(function (w) {
        return '<button type="button" class="ask-word" data-k="' + w.k + '"><span class="w" lang="ja">' + esc(w.w) + '</span><span class="rom"><span lang="ja">' + esc(w.y || '') + '</span> ' + esc(romaji(w.y || '')) + '</span><span class="g">' + esc(String(w.g || '').split(';')[0]) + '</span></button>';
      }).join('') + '</div>' : '';
      var cards = a.kanji.map(function (d) {
        var ms = d.m.filter(function (m) { return m !== '(kokuji)'; }).slice(0, 3).join(', ');
        var meta = [d.py[0] || '', d.hv[0] || ''].filter(Boolean).join(' · ');
        return '<div class="ask-card" data-k="' + d.k + '"><span class="k" lang="ja">' + d.k + '</span><span class="info"><div class="m">' + esc(ms) + '</div><div class="r">' + readingBits(d) + '</div>' +
          (meta ? '<div class="r">' + esc(meta) + '</div>' : '') + '<div class="ask-ex" data-ex="' + d.k + '"></div></span></div>';
      }).join('');
      var hints = a.hints && a.hints.length ? '<div class="hints">' + a.hints.map(function (h) { return '<button type="button" class="hint-btn" data-ask="' + esc(h) + '">' + esc(h) + '</button>'; }).join('') + '</div>' : '';
      var pending = a.pending && a.glyph ? '<div class="ask-pending" data-pending="' + a.pending + '" data-glyph="' + a.glyph + '"></div>' : '';
      return '<div class="bubble user">' + esc(q) + '</div><div class="bubble bot"><p>' + esc(a.lead) + '</p>' + pending + words + cards + hints + '</div>';
    }).join('');
    thread.querySelectorAll('[data-pending]').forEach(function (el) {
      var kind = el.getAttribute('data-pending'), g = el.getAttribute('data-glyph'), bubble = el.closest('.bubble');
      var done = function (html, lead) {
        if (gen !== askGen || !bubble) return;
        if (lead) { var p = bubble.querySelector('p'); if (p) p.textContent = lead; }
        el.innerHTML = html;
      };
      if (kind === 'parts') {
        loadComp(g).then(function (rec) {
          if (!rec || !rec.sum) { done('<p class="muted small">No breakdown was found.</p>', 'No component breakdown for ' + g + '.'); return; }
          done('<p class="sum">' + esc(rec.sum) + '</p><p class="muted small">Layout: ' + esc(rec.lay || '') + '</p>' + treeHTML(rec.tree) +
            '<p><a href="' + partHref(g) + '">Open ' + g + '</a></p>', rec.sum);
        }).catch(function () { done('', 'Could not load parts for ' + g + '.'); });
      } else {
        loadPart(g).then(function (p) {
          var ks = Array.from((p && p.k) || '').filter(function (ch) { return BY[ch]; });
          var cards = ks.slice(0, 8).map(function (ch) { return itemHTML(BY[ch]); }).join('');
          done('<ul class="list">' + cards + '</ul><p><a href="' + partHref(g) + '">All ' + ks.length + ' Jōyō kanji with ' + g + '</a></p>',
            ks.length + ' Jōyō kanji contain ' + g + '.');
        }).catch(function () { done('', 'Could not load kanji that contain ' + g + '.'); });
      }
    });
    thread.querySelectorAll('[data-ex]').forEach(function (el) {
      loadExamples(el.getAttribute('data-ex')).then(function (rows) {
        if (gen !== askGen) return;
        el.innerHTML = (rows || []).slice(0, 2).map(sentenceHTML).join('');
      });
    });
    var lastUser = thread.querySelector('.bubble.user:last-of-type');
    if (lastUser) {
      var top = lastUser.getBoundingClientRect().top - thread.getBoundingClientRect().top + thread.scrollTop;
      thread.scrollTop = Math.max(0, top - 4);
    }
  }
  function submitAsk(text) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    window.kanjiGc('/ask', 'An Ask question sent', true);
    askLog.push(text.slice(0, 200));
    if (askLog.length > 40) askLog = askLog.slice(-40);
    saveAsk();
    if ($('#askQ')) $('#askQ').value = '';
    showView('ask');
  }
  var askForm = $('#askForm');
  if (askForm) askForm.addEventListener('submit', function (e) { e.preventDefault(); submitAsk($('#askQ').value); });

  window.KanjiLookup = {
    romaji: romaji,
    search: function (q) { return search(q).map(function (d) { return d.k; }); },
    store: function () { return store; },
    mergeState: function (local, incoming) { return KanjiMerge.mergeState(local, incoming); },
    syncNow: function (interactive) { return syncNow(!!interactive); },
    ask: function (q) { var a = ask(q); return { intent: a.intent, lead: a.lead, kanji: a.kanji.map(function (d) { return d.k; }), words: a.words.map(function (w) { return { w: w.w, k: w.k, g: w.g }; }), pending: a.pending || '', glyph: a.glyph || '' }; },
    speech: function () { return SPEECH; }
  };
})();
