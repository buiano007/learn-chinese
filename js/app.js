/* Zhú: app shell, course data, and the five main screens. */
(function () {
  var P = window.Pinyin;
  var esc = P.esc;
  var CACHE_KEY = 'zhu_course_v1';
  var TABS = ['Lessons', 'Tones', 'Pinyin', 'Characters', 'Vocabulary', 'Phrases', 'Grammar', 'Dialogues'];

  /* ------------------------------------------------------------------ */
  /* Course data                                                          */
  /* ------------------------------------------------------------------ */
  var Course = {
    data: null,
    source: 'bundled',
    registry: {},

    load: function () {
      var cached = null;
      try { cached = JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (e) {}
      var first = cached && valid(cached.data)
        ? Promise.resolve(cached)
        : fetch('data/course.json').then(function (r) { return r.json(); }).then(function (d) { return { data: d, source: 'bundled' }; });
      return first.then(function (c) {
        Course.use(c.data, c.source || 'bundled');
        Course.refreshFromSheet();
      });
    },

    refreshFromSheet: function () {
      var url = window.ZHU_CONFIG && ZHU_CONFIG.API_URL;
      if (!url) return;
      fetch(url + (url.indexOf('?') > -1 ? '&' : '?') + 'action=course', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          var d = res && (res.data || res);
          if (!valid(d)) return;
          var json = JSON.stringify(d);
          var changed = json !== JSON.stringify(Course.data);
          try { localStorage.setItem(CACHE_KEY, JSON.stringify({ data: d, source: 'sheet', at: Date.now() })); } catch (e) {}
          Course.source = 'sheet';
          if (changed) {
            Course.use(d, 'sheet');
            App.renderAll();
            App.toast('Lessons updated from your sheet');
          }
        })
        .catch(function () {});
    },

    use: function (d, source) {
      TABS.forEach(function (t) { d[t] = (d[t] || []).filter(function (r) { return r && Object.keys(r).length; }); });
      d.Lessons.forEach(function (l) { l.order = Number(l.order) || 0; l.unit = Number(l.unit) || 0; });
      d.Lessons.sort(function (a, b) { return a.order - b.order; });
      d.Dialogues.forEach(function (x) { x.turn = Number(x.turn) || 0; });
      d.Dialogues.sort(function (a, b) { return a.lesson_id === b.lesson_id ? a.turn - b.turn : (a.lesson_id < b.lesson_id ? -1 : 1); });
      Course.data = d;
      Course.source = source;
      var reg = {};
      d.Characters.forEach(function (c) { reg['c:' + c.char] = { key: 'c:' + c.char, type: 'char', hanzi: c.char, pinyin: c.pinyin, meaning: c.meaning, src: c }; });
      d.Vocabulary.forEach(function (w) { reg['w:' + w.hanzi] = { key: 'w:' + w.hanzi, type: 'word', hanzi: w.hanzi, pinyin: w.pinyin, meaning: w.meaning, src: w }; });
      d.Phrases.forEach(function (p) { reg['p:' + p.hanzi] = { key: 'p:' + p.hanzi, type: 'phrase', hanzi: p.hanzi, pinyin: p.pinyin, meaning: p.meaning, src: p }; });
      d.Dialogues.forEach(function (l) { reg['l:' + l.hanzi] = reg['l:' + l.hanzi] || { key: 'l:' + l.hanzi, type: 'line', hanzi: l.hanzi, pinyin: l.pinyin, meaning: l.meaning, src: l }; });
      Course.registry = reg;
    },

    lessons: function () { return Course.data.Lessons; },
    lesson: function (id) { return Course.data.Lessons.filter(function (l) { return l.lesson_id === id; })[0]; },
    card: function (key) { return Course.registry[key]; },
    items: function (id) {
      var d = Course.data;
      function f(arr) { return arr.filter(function (r) { return r.lesson_id === id; }); }
      return {
        pinyin: f(d.Pinyin), chars: f(d.Characters), vocab: f(d.Vocabulary),
        phrases: f(d.Phrases), grammar: f(d.Grammar), dialogue: f(d.Dialogues)
      };
    },
    units: function () {
      var map = {}, order = [];
      Course.lessons().forEach(function (l) {
        if (!map[l.unit]) { map[l.unit] = { unit: l.unit, title: l.unit_title, lessons: [] }; order.push(map[l.unit]); }
        map[l.unit].lessons.push(l);
      });
      return order;
    },
    optional: function (l) { return !!Store.settings().speak && l.kind === 'characters'; },
    nextLesson: function () {
      var ls = Course.lessons();
      for (var i = 0; i < ls.length; i++) if (!Store.lessonDone(ls[i].lesson_id) && !Course.optional(ls[i])) return ls[i];
      return null;
    },
    isUnlocked: function (id) {
      var ls = Course.lessons();
      for (var i = 0; i < ls.length; i++) {
        if (ls[i].lesson_id !== id) continue;
        if (Store.lessonDone(id)) return true;
        var j = i - 1;
        while (j >= 0 && Course.optional(ls[j])) j--;
        return j < 0 || !!Store.lessonDone(ls[j].lesson_id);
      }
      return false;
    }
  };

  function valid(d) {
    return d && Array.isArray(d.Lessons) && d.Lessons.length && Array.isArray(d.Vocabulary);
  }

  /* ------------------------------------------------------------------ */
  /* Shared rendering helpers                                             */
  /* ------------------------------------------------------------------ */
  function icon(name, cls) { return '<svg class="ico ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; }
  function hz(hanzi, py, cls) { return '<span class="hz ' + (cls || '') + '" lang="zh-CN">' + P.hanziHTML(hanzi, py) + '</span>'; }
  function py(pinyin, cls) { return '<span class="py ' + (cls || '') + '">' + P.pinyinHTML(pinyin) + '</span>'; }
  function playBtn(text, cls, label) {
    return '<button class="play-btn ' + (cls || '') + '" data-say="' + esc(text) + '" aria-label="' + esc(label || 'Play sound') + '">' + icon('speaker') + '</button>';
  }

  /* Hanzi Writer (stroke order), loaded only when first needed */
  var hwPromise = null;
  function loadHanziWriter() {
    if (window.HanziWriter) return Promise.resolve(window.HanziWriter);
    if (hwPromise) return hwPromise;
    hwPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/hanzi-writer@3/dist/hanzi-writer.min.js';
      s.onload = function () { resolve(window.HanziWriter); };
      s.onerror = function () { hwPromise = null; reject(new Error('offline')); };
      document.head.appendChild(s);
    });
    return hwPromise;
  }
  function writerColors() {
    var cs = getComputedStyle(document.documentElement);
    return {
      stroke: cs.getPropertyValue('--ink').trim() || '#1F1A17',
      radical: cs.getPropertyValue('--primary').trim() || '#C8372D',
      outline: cs.getPropertyValue('--line').trim() || '#E8E0D5',
      draw: cs.getPropertyValue('--primary').trim() || '#C8372D',
      highlight: cs.getPropertyValue('--jade').trim() || '#2E8B73'
    };
  }
  /* Mount an animated character. Returns a promise of the writer (or null when offline). */
  function mountWriter(el, ch, size, opts) {
    opts = opts || {};
    el.innerHTML = '<div class="writer-fallback" lang="zh-CN">' + esc(ch) + '</div>';
    return loadHanziWriter().then(function (HW) {
      var c = writerColors();
      el.innerHTML = '';
      var w = HW.create(el, ch, Object.assign({
        width: size, height: size, padding: 6,
        strokeColor: c.stroke, radicalColor: c.radical, outlineColor: c.outline,
        drawingColor: c.draw, highlightColor: c.highlight,
        strokeAnimationSpeed: 1.1, delayBetweenStrokes: 180, showOutline: true,
        onLoadCharDataError: function () { el.innerHTML = '<div class="writer-fallback" lang="zh-CN">' + esc(ch) + '</div>'; }
      }, opts));
      return w;
    }).catch(function () { return null; });
  }

  /* ------------------------------------------------------------------ */
  /* App shell                                                            */
  /* ------------------------------------------------------------------ */
  var App = {
    tab: 'learn',
    icon: icon, hz: hz, py: py, playBtn: playBtn,
    mountWriter: mountWriter,
    Course: Course,

    init: function () {
      applySettings();
      bindShell();
      ['learn', 'review', 'chars', 'phrases', 'progress'].forEach(function (v) { document.getElementById('view-' + v).innerHTML = '<div class="skeleton"></div>'; });
      Course.load().then(function () {
        App.renderAll();
      }).catch(function () {
        document.getElementById('view-learn').innerHTML = '<div class="empty-state"><h2>Could not load lessons</h2><p>Check your connection and reload.</p></div>';
      });
      Speech.onVoices(function () { if (App.tab === 'learn') renderVoiceNotice(); });
    },

    renderAll: function () {
      renderTop();
      Views[App.tab]();
      updateBadge();
    },

    go: function (tab) {
      if (!Views[tab]) return;
      App.tab = tab;
      document.querySelectorAll('.view').forEach(function (v) { v.hidden = v.dataset.view !== tab; });
      document.querySelectorAll('.nav-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === tab); });
      closeSettings();
      Views[tab]();
      var v = document.getElementById('view-' + tab);
      v.classList.remove('view-enter'); void v.offsetWidth; v.classList.add('view-enter');
      window.scrollTo(0, 0);
    },

    refresh: function () { renderTop(); updateBadge(); if (Course.data) Views[App.tab](); },

    toast: function (msg) {
      var t = document.getElementById('toast');
      t.textContent = msg;
      t.hidden = false;
      t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
      clearTimeout(t._timer);
      t._timer = setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.hidden = true; }, 250); }, 2400);
    },

    openSheet: function (html, onMount) {
      var s = document.getElementById('sheet');
      var b = document.getElementById('sheet-backdrop');
      s.innerHTML = '<div class="sheet-grip"></div><button class="icon-btn sheet-close" data-close-sheet aria-label="Close">' + icon('close') + '</button>' + html;
      s.hidden = false; b.hidden = false;
      requestAnimationFrame(function () { s.classList.add('open'); b.classList.add('open'); });
      if (onMount) onMount(s);
    },
    closeSheet: function () {
      var s = document.getElementById('sheet');
      var b = document.getElementById('sheet-backdrop');
      s.classList.remove('open'); b.classList.remove('open');
      setTimeout(function () { s.hidden = true; b.hidden = true; s.innerHTML = ''; }, 260);
    },

    shuffle: function (a) {
      a = a.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    }
  };

  function renderTop() {
    var s = document.querySelector('#top-streak b');
    var x = document.querySelector('#top-xp b');
    s.textContent = Store.streak();
    x.textContent = Store.state().xp;
    document.getElementById('top-streak').classList.toggle('lit', Store.streak() > 0 && Store.todayCount() > 0);
  }
  function updateBadge() {
    var n = Store.dueKeys().length;
    var b = document.getElementById('review-badge');
    b.hidden = n === 0;
    b.textContent = n > 99 ? '99+' : n;
  }

  /* ---------------- settings ---------------- */
  function applySettings() {
    var s = Store.settings();
    document.body.classList.toggle('no-pinyin', !s.pinyin && !s.speak);
    document.body.classList.toggle('speak-mode', !!s.speak);
    document.getElementById('set-speak').setAttribute('aria-checked', String(!!s.speak));
    document.body.classList.toggle('no-tones', !s.toneColors);
    document.getElementById('set-pinyin').setAttribute('aria-checked', String(!!s.pinyin));
    document.getElementById('set-tones').setAttribute('aria-checked', String(!!s.toneColors));
    var dark = document.documentElement.getAttribute('data-theme') === 'dark' ||
      (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
    document.getElementById('set-dark').setAttribute('aria-checked', String(dark));
    document.querySelectorAll('#set-speed button').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.v) === Number(s.speed)); });
    document.querySelectorAll('#set-goal button').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.v) === Number(s.goal)); });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#16130F' : '#FAF6F0');
  }
  function openSettings() {
    var pop = document.getElementById('settings-pop');
    document.getElementById('set-source').textContent = Course.source === 'sheet' ? 'Lessons come from your Google Sheet.' : 'Using the lessons built into the app.';
    var sel = document.getElementById('set-voice');
    var vs = Speech.voices();
    sel.innerHTML = vs.length
      ? vs.map(function (v) {
          return '<option value="' + esc(v.name) + '"' + (v.name === Speech.current() ? ' selected' : '') + '>' +
            esc(v.name.replace(/\s*\(.*\)$/, '')) + (v.silent ? ' (no sound)' : '') + '</option>';
        }).join('')
      : '<option>No Chinese voice</option>';
    pop.hidden = false;
    requestAnimationFrame(function () { pop.classList.add('open'); });
    document.getElementById('btn-settings').setAttribute('aria-expanded', 'true');
  }
  function closeSettings() {
    var pop = document.getElementById('settings-pop');
    if (pop.hidden) return;
    pop.classList.remove('open');
    document.getElementById('btn-settings').setAttribute('aria-expanded', 'false');
    setTimeout(function () { pop.hidden = true; }, 180);
  }

  function bindShell() {
    document.querySelector('.bottom-nav').addEventListener('click', function (e) {
      var b = e.target.closest('.nav-btn');
      if (b) App.go(b.dataset.tab);
    });
    document.getElementById('btn-settings').addEventListener('click', function (e) {
      e.stopPropagation();
      if (document.getElementById('settings-pop').hidden) openSettings(); else closeSettings();
    });
    document.addEventListener('click', function (e) {
      var pop = document.getElementById('settings-pop');
      if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('#btn-settings')) closeSettings();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSettings(); if (!document.getElementById('sheet').hidden) App.closeSheet(); }
    });
    document.getElementById('set-speak').addEventListener('click', function () {
      var on = !Store.settings().speak;
      Store.setSetting('speak', on); applySettings(); App.refresh();
      App.toast(on ? 'Speaking focus on' : 'Speaking focus off');
    });
    document.getElementById('set-pinyin').addEventListener('click', function () { Store.setSetting('pinyin', !Store.settings().pinyin); applySettings(); });
    document.getElementById('set-tones').addEventListener('click', function () { Store.setSetting('toneColors', !Store.settings().toneColors); applySettings(); });
    document.getElementById('set-dark').addEventListener('click', function () {
      var on = this.getAttribute('aria-checked') !== 'true';
      document.documentElement.setAttribute('data-theme', on ? 'dark' : 'light');
      try { localStorage.setItem('zhu_theme', on ? 'dark' : 'light'); } catch (e) {}
      applySettings();
    });
    document.getElementById('set-voice').addEventListener('change', function () {
      Speech.choose(this.value); Speech.speak('你好，我是你的中文老师。');
    });
    document.getElementById('set-speed').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      Store.setSetting('speed', Number(b.dataset.v)); applySettings(); Speech.speak('你好');
    });
    document.getElementById('set-goal').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      Store.setSetting('goal', Number(b.dataset.v)); applySettings(); App.refresh();
    });
    document.getElementById('sheet-backdrop').addEventListener('click', App.closeSheet);

    // Global: any [data-say] plays audio
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-say]');
      if (b) {
        e.stopPropagation();
        b.classList.add('speaking');
        Speech.speak(b.dataset.say).then(function () { b.classList.remove('speaking'); });
      }
      if (e.target.closest('[data-close-sheet]')) App.closeSheet();
    }, true);
  }

  /* ------------------------------------------------------------------ */
  /* Screens                                                              */
  /* ------------------------------------------------------------------ */
  var KIND_ICON = { tones: 'ear', initials: 'ear', finals: 'ear', tone_drill: 'bolt', characters: 'brush', phrases: 'chat', vocab: 'book', dialogue: 'chat' };

  function ring(value, max, size, label) {
    var r = (size - 10) / 2, c = 2 * Math.PI * r;
    var pct = Math.max(0, Math.min(1, max ? value / max : 0));
    return '<div class="ring" style="width:' + size + 'px;height:' + size + 'px">' +
      '<svg viewBox="0 0 ' + size + ' ' + size + '"><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="ring-bg"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="ring-fg" stroke-dasharray="' + c + '" stroke-dashoffset="' + c * (1 - pct) + '"/></svg>' +
      '<div class="ring-label">' + label + '</div></div>';
  }

  function renderVoiceNotice() {
    var el = document.getElementById('voice-notice');
    if (!el) return;
    el.hidden = !Speech.available() || Speech.hasChineseVoice();
  }

  var Views = {
    learn: function () {
      var el = document.getElementById('view-learn');
      var next = Course.nextLesson();
      var goal = Store.settings().goal, todayN = Store.todayCount();
      var doneCount = Course.lessons().filter(function (l) { return Store.lessonDone(l.lesson_id); }).length;

      var hero = '<div class="hero">' +
        '<div class="hero-text">' +
          (next
            ? '<span class="eyebrow">' + (doneCount ? 'Up next' : 'Start here') + ' · Lesson ' + next.order + '</span><h1>' + esc(next.title) + '</h1><p>' + esc(next.goal) + '</p>' +
              '<button class="btn btn-primary btn-lg" data-start="' + next.lesson_id + '">' + icon('play') + (doneCount ? 'Continue' : 'Start learning') + '</button>'
            : '<span class="eyebrow">Course complete</span><h1>太好了！</h1><p>You finished every lesson. Keep your reviews going.</p><button class="btn btn-primary btn-lg" data-go="review">' + icon('review') + 'Review</button>') +
        '</div>' +
        '<div class="hero-ring">' + ring(todayN, goal, 92, '<b>' + Math.min(todayN, goal) + '</b><small>/ ' + goal + ' today</small>') + '</div>' +
      '</div>' +
      '<div class="notice" id="voice-notice" hidden>' + icon('speaker') + '<span>No Chinese voice found on this device. On iPhone go to Settings › Accessibility › Spoken Content › Voices › Chinese and download one.</span></div>';

      var units = Course.units().map(function (u) {
        var done = u.lessons.filter(function (l) { return Store.lessonDone(l.lesson_id); }).length;
        var nodes = u.lessons.map(function (l, i) {
          var d = Store.lessonDone(l.lesson_id);
          var unlocked = Course.isUnlocked(l.lesson_id);
          var current = next && next.lesson_id === l.lesson_id;
          var cls = d ? 'done' : current ? 'current' : unlocked ? 'open' : 'locked';
          var stars = d ? '<span class="node-stars">' + [1, 2, 3].map(function (s) { return '<i class="' + (s <= d.stars ? 'on' : '') + '">' + icon('star') + '</i>'; }).join('') + '</span>' : '';
          return '<li class="path-item ' + (i % 2 ? 'right' : 'left') + '">' +
            '<button class="node ' + cls + '" data-lesson="' + l.lesson_id + '" aria-label="Lesson ' + l.order + ': ' + esc(l.title) + '">' +
              '<span class="node-disc">' + (d ? icon('check') : cls === 'locked' ? icon('lock') : icon(KIND_ICON[l.kind] || 'book')) + '</span>' +
              '<span class="node-text"><small>Lesson ' + l.order + (Course.optional(l) && !d ? ' · optional' : '') + '</small><b>' + esc(l.title) + '</b>' + stars + '</span>' +
            '</button></li>';
        }).join('');
        return '<section class="unit">' +
          '<header class="unit-head"><span class="unit-num">' + u.unit + '</span><div><h2>' + esc(u.title) + '</h2><small>' + done + ' of ' + u.lessons.length + ' done</small></div>' +
          '<div class="unit-bar"><i style="width:' + Math.round(100 * done / u.lessons.length) + '%"></i></div></header>' +
          '<ol class="path">' + nodes + '</ol></section>';
      }).join('');

      el.innerHTML = hero + units;
      renderVoiceNotice();
      el.onclick = function (e) {
        var s = e.target.closest('[data-start]');
        if (s) return Lesson.start(s.dataset.start);
        var g = e.target.closest('[data-go]');
        if (g) return App.go(g.dataset.go);
        var n = e.target.closest('[data-lesson]');
        if (n) lessonSheet(n.dataset.lesson);
      };
    },

    review: function () {
      var el = document.getElementById('view-review');
      var due = Store.dueKeys().length;
      var all = Store.allKeys();
      var st = Store.state().srs;
      var learning = all.filter(function (k) { return st[k].box > 0 && st[k].box < 4; }).length;
      var known = all.filter(function (k) { return st[k].box >= 4; }).length;
      var fresh = all.length - learning - known;
      var nextDue = all.map(function (k) { return st[k].due; }).filter(function (t) { return t > Date.now(); }).sort()[0];

      el.innerHTML =
        '<div class="review-hero ' + (due ? '' : 'calm') + '">' +
          (due
            ? '<span class="eyebrow">Ready to review</span><div class="big-num">' + due + '</div><p>' + (due === 1 ? 'card is' : 'cards are') + ' due now. Short and often is best.</p>' +
              '<button class="btn btn-primary btn-lg" id="btn-start-review">' + icon('play') + 'Start review</button>'
            : all.length
              ? '<span class="eyebrow">All caught up</span><div class="big-num">' + icon('check') + '</div><p>Nothing due right now.' + (nextDue ? ' Next card ' + whenText(nextDue) + '.' : '') + '</p>'
              : '<span class="eyebrow">Your deck is empty</span><div class="big-num">0</div><p>Finish a lesson and its words land here for review.</p><button class="btn btn-primary" data-go="learn">' + icon('learn') + 'Go to lessons</button>') +
        '</div>' +
        '<div class="deck-stats">' +
          '<div><b>' + fresh + '</b><span>New</span></div><div><b>' + learning + '</b><span>Learning</span></div><div><b>' + known + '</b><span>Known</span></div>' +
        '</div>' +
        '<h3 class="section-title">Practice</h3>' +
        '<div class="practice-grid">' +
          tile('tones', 'ear', 'Tone trainer', 'Hear a word, pick the tone', 't-red') +
          tile('listen', 'speaker', 'Listening', Store.settings().speak ? 'Hear it, pick the meaning' : 'Hear it, find the word', 't-blue') +
          tile('meaning', 'book', 'Meanings', 'Quick-fire word quiz', 't-jade') +
          (Store.settings().speak ? tile('speak', 'mic', 'Speaking', 'See English, say it in Chinese', 't-gold') : tile('write', 'pen', 'Writing', 'Draw characters stroke by stroke', 't-gold')) +
        '</div>';

      el.onclick = function (e) {
        if (e.target.closest('#btn-start-review')) return Lesson.review();
        var t = e.target.closest('[data-practice]');
        if (t) return Lesson.practice(t.dataset.practice);
        var g = e.target.closest('[data-go]');
        if (g) App.go(g.dataset.go);
      };
      function tile(id, ic, title, sub, tone) {
        return '<button class="practice-tile ' + tone + '" data-practice="' + id + '"><span class="pt-ico">' + icon(ic) + '</span><b>' + title + '</b><small>' + sub + '</small></button>';
      }
    },

    chars: function () {
      var el = document.getElementById('view-chars');
      var chars = Course.data.Characters;
      var learned = chars.filter(function (c) { return Store.card('c:' + c.char); }).length;
      var groups = {};
      chars.forEach(function (c) { (groups[c.lesson_id] = groups[c.lesson_id] || []).push(c); });
      var html = '<div class="page-head"><h1>Characters</h1><p>' + learned + ' of ' + chars.length + ' learned · tap one to see how it is written</p></div>';
      Object.keys(groups).forEach(function (lid) {
        var l = Course.lesson(lid);
        html += '<h3 class="section-title">' + esc(l ? l.title : lid) + '</h3><div class="char-grid">' +
          groups[lid].map(function (c) {
            var k = Store.card('c:' + c.char);
            return '<button class="char-tile ' + (k ? 'learned' : '') + '" data-char="' + esc(c.char) + '">' +
              '<span class="ct-hz" lang="zh-CN">' + P.hanziHTML(c.char, c.pinyin) + '</span>' +
              '<span class="ct-py">' + P.pinyinHTML(c.pinyin) + '</span>' +
              '<span class="ct-en">' + esc(c.meaning.split(';')[0]) + '</span></button>';
          }).join('') + '</div>';
      });
      el.innerHTML = html;
      el.onclick = function (e) {
        var t = e.target.closest('[data-char]');
        if (t) charSheet(t.dataset.char);
      };
    },

    phrases: function () {
      var el = document.getElementById('view-phrases');
      var d = Course.data;
      var sits = [];
      d.Phrases.forEach(function (p) { if (sits.indexOf(p.situation) < 0) sits.push(p.situation); });
      var filters = ['All'].concat(sits, ['Grammar', 'All words']);
      var current = el.dataset.filter || 'All';
      var query = el.dataset.q || '';

      el.innerHTML = '<div class="page-head"><h1>Phrasebook</h1><p>Tap any line to hear it</p></div>' +
        '<label class="search">' + icon('search') + '<input id="phrase-search" type="search" placeholder="Search English, pinyin or 汉字" value="' + esc(query) + '"></label>' +
        '<div class="chips" role="tablist">' + filters.map(function (f) {
          return '<button class="chip ' + (f === current ? 'on' : '') + '" data-filter="' + esc(f) + '">' + esc(f) + '</button>';
        }).join('') + '</div>' +
        '<div id="phrase-list" class="phrase-list"></div>';

      function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
      function draw() {
        var q = norm(el.dataset.q || '');
        var f = el.dataset.filter || 'All';
        var rows;
        if (f === 'Grammar') {
          rows = d.Grammar.filter(function (g) { return !q || norm(g.pattern + g.title + g.explanation + g.example_hanzi + g.example_pinyin + g.example_meaning).indexOf(q) > -1; })
            .map(function (g) {
              return '<article class="grammar-card"><header><b>' + esc(g.title) + '</b><code lang="zh-CN">' + esc(g.pattern) + '</code></header><p>' + esc(g.explanation) + '</p>' +
                '<div class="ex">' + hz(g.example_hanzi, g.example_pinyin) + py(g.example_pinyin) + '<span class="en">' + esc(g.example_meaning) + '</span>' + playBtn(g.example_hanzi, 'sm') + '</div></article>';
            });
        } else {
          var src = f === 'All words' ? d.Vocabulary : d.Phrases.filter(function (p) { return f === 'All' || p.situation === f; });
          if (f === 'All' && q) src = src.concat(d.Vocabulary);
          rows = src.filter(function (p) { return !q || norm(p.hanzi + ' ' + p.pinyin + ' ' + p.meaning).indexOf(q) > -1; })
            .map(function (p) {
              return '<button class="phrase-row" data-say="' + esc(p.hanzi) + '">' +
                '<span class="pr-main">' + hz(p.hanzi, p.pinyin, 'pr-hz') + py(p.pinyin) + '<span class="en">' + esc(p.meaning) + '</span>' +
                (p.note ? '<span class="note">' + esc(p.note) + '</span>' : '') + '</span>' +
                '<span class="pr-play">' + icon('speaker') + '</span></button>';
            });
        }
        document.getElementById('phrase-list').innerHTML = rows.length ? rows.join('') : '<div class="empty-state small"><p>Nothing matches “' + esc(el.dataset.q) + '”.</p></div>';
      }
      draw();
      el.onclick = function (e) {
        var c = e.target.closest('[data-filter]');
        if (!c) return;
        el.dataset.filter = c.dataset.filter;
        el.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === c); });
        c.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
        draw();
      };
      document.getElementById('phrase-search').oninput = function () { el.dataset.q = this.value; draw(); };
    },

    progress: function () {
      var el = document.getElementById('view-progress');
      var s = Store.state();
      var lessons = Course.lessons();
      var done = lessons.filter(function (l) { return Store.lessonDone(l.lesson_id); }).length;
      var words = Store.learnedCount('w:') + Store.learnedCount('p:') + Store.learnedCount('l:');
      var chars = Store.learnedCount('c:');

      var days = [];
      for (var i = 6; i >= 0; i--) {
        var d = new Date(); d.setDate(d.getDate() - i);
        var key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
        days.push({ label: d.toLocaleDateString('en', { weekday: 'narrow' }), n: s.days[key] || 0, today: i === 0 });
      }
      var maxN = Math.max.apply(null, days.map(function (x) { return x.n; }).concat([s.settings.goal]));

      var toneRows = [1, 2, 3, 4].map(function (t) {
        var r = s.tones[t][0], w = s.tones[t][1], tot = r + w;
        var pct = tot ? Math.round(100 * r / tot) : 0;
        return '<div class="tone-row"><span class="tone-name t' + t + '">' + ['', 'ā  1st', 'á  2nd', 'ǎ  3rd', 'à  4th'][t] + '</span>' +
          '<div class="bar"><i class="bg-t' + t + '" style="width:' + pct + '%"></i></div><b>' + (tot ? pct + '%' : '–') + '</b></div>';
      }).join('');

      el.innerHTML = '<div class="page-head"><h1>Progress</h1><p>Every day you practise keeps your streak alive</p></div>' +
        '<div class="stat-grid">' +
          stat('flame', Store.streak(), 'day streak', 'c-flame') +
          stat('bolt', s.xp, 'total XP', 'c-gold') +
          stat('learn', done + '<small>/' + lessons.length + '</small>', 'lessons', 'c-red') +
          stat('book', words, 'words and phrases', 'c-blue') +
          stat('brush', chars + '<small>/' + Course.data.Characters.length + '</small>', 'characters', 'c-jade') +
          stat('review', Store.dueKeys().length, 'due for review', 'c-ink') +
        '</div>' +
        '<section class="panel"><h3>Last 7 days</h3><div class="week">' + days.map(function (x) {
          return '<div class="day ' + (x.today ? 'today' : '') + '"><div class="day-bar"><i style="height:' + Math.round(100 * x.n / maxN) + '%"></i>' +
            '<span class="goal-line" style="bottom:' + Math.round(100 * s.settings.goal / maxN) + '%"></span></div><small>' + x.label + '</small><b>' + (x.n || '') + '</b></div>';
        }).join('') + '</div><p class="hint">The dashed line is your daily goal of ' + s.settings.goal + '.</p></section>' +
        '<section class="panel"><h3>Tone accuracy</h3>' + toneRows + '<p class="hint">From the tone trainer and listening questions.</p></section>' +
        '<button class="btn btn-ghost danger-text" id="btn-reset">Reset all progress</button>';

      document.getElementById('btn-reset').onclick = function () {
        App.openSheet('<h2>Reset progress?</h2><p class="sheet-p">This clears your lessons, review deck, streak and XP on this device. It cannot be undone.</p>' +
          '<div class="sheet-actions"><button class="btn btn-ghost" data-close-sheet>Cancel</button><button class="btn btn-danger" id="btn-reset-yes">Reset</button></div>', function (sh) {
          sh.querySelector('#btn-reset-yes').onclick = function () { Store.reset(); App.closeSheet(); App.refresh(); App.toast('Progress reset'); };
        });
      };
      function stat(ic, val, label, cls) {
        return '<div class="stat ' + cls + '"><span class="stat-ico">' + icon(ic) + '</span><b>' + val + '</b><small>' + label + '</small></div>';
      }
    }
  };

  function whenText(t) {
    var m = Math.round((t - Date.now()) / 60000);
    if (m < 60) return 'in ' + Math.max(1, m) + ' min';
    var h = Math.round(m / 60);
    if (h < 24) return 'in ' + h + ' h';
    var d = Math.round(h / 24);
    return d === 1 ? 'tomorrow' : 'in ' + d + ' days';
  }

  /* ---------------- sheets ---------------- */
  function lessonSheet(id) {
    var l = Course.lesson(id);
    var it = Course.items(id);
    var done = Store.lessonDone(id);
    var unlocked = Course.isUnlocked(id);
    var parts = [];
    if (l.kind === 'tones') parts.push('5 tones');
    if (it.pinyin.length) parts.push(it.pinyin.length + ' sounds');
    if (l.kind === 'tone_drill') parts.push('12 listening questions');
    if (it.chars.length) parts.push(it.chars.length + ' characters');
    if (it.vocab.length) parts.push(it.vocab.length + ' words');
    if (it.phrases.length) parts.push(it.phrases.length + ' phrases');
    if (it.grammar.length) parts.push(it.grammar.length + ' grammar ' + (it.grammar.length === 1 ? 'point' : 'points'));
    if (it.dialogue.length) parts.push(it.dialogue.length + '-line conversation');
    var preview = (it.chars.length ? it.chars.map(function (c) { return c.char; }) : it.vocab.length ? it.vocab.map(function (v) { return v.hanzi; }) : it.phrases.map(function (p) { return p.hanzi; })).slice(0, 8);

    App.openSheet(
      '<span class="eyebrow">Unit ' + l.unit + ' · Lesson ' + l.order + '</span><h2>' + esc(l.title) + '</h2><p class="sheet-p">' + esc(l.goal) + '</p>' +
      (preview.length ? '<div class="preview-chips" lang="zh-CN">' + preview.map(function (h) { return '<span>' + esc(h) + '</span>'; }).join('') + '</div>' : '') +
      '<ul class="meta-list">' + parts.map(function (p) { return '<li>' + icon('check') + esc(p) + '</li>'; }).join('') + '</ul>' +
      (!unlocked ? '<p class="sheet-warn">' + icon('lock') + 'Finish the lesson before this one first, or jump ahead if you already know it.</p>' : '') +
      '<div class="sheet-actions"><button class="btn btn-primary btn-block" id="sheet-start">' + icon('play') + (done ? 'Practise again' : unlocked ? 'Start lesson' : 'Jump ahead') + '</button></div>',
      function (sh) { sh.querySelector('#sheet-start').onclick = function () { App.closeSheet(); setTimeout(function () { Lesson.start(id); }, 200); }; }
    );
  }

  function charSheet(ch) {
    var c = Course.data.Characters.filter(function (x) { return x.char === ch; })[0];
    if (!c) return;
    App.openSheet(
      '<div class="char-detail">' +
        '<div class="writer-box" id="sheet-writer"></div>' +
        '<div class="cd-info">' + py(c.pinyin, 'cd-py') + '<h2>' + esc(c.meaning) + '</h2>' +
          '<div class="cd-tags"><span>' + c.strokes + ' strokes</span><span>radical <b lang="zh-CN">' + esc(c.radical) + '</b></span><span>' + esc(c.kind) + '</span></div>' +
        '</div>' +
      '</div>' +
      '<p class="memory-tip">' + icon('star') + esc(c.memory_tip) + '</p>' +
      '<div class="example-row">' + hz(c.example_word, c.example_pinyin) + '<span>' + py(c.example_pinyin) + '<span class="en">' + esc(c.example_meaning) + '</span></span>' + playBtn(c.example_word, 'sm') + '</div>' +
      '<div class="sheet-actions three">' +
        '<button class="btn btn-ghost" data-say="' + esc(c.char) + '">' + icon('speaker') + 'Hear</button>' +
        '<button class="btn btn-ghost" id="cd-animate">' + icon('replay') + 'Strokes</button>' +
        '<button class="btn btn-primary" id="cd-write">' + icon('pen') + 'Write it</button>' +
      '</div>',
      function (sh) {
        var box = sh.querySelector('#sheet-writer');
        var writerP = mountWriter(box, c.char, 168);
        writerP.then(function (w) { if (w) w.animateCharacter(); });
        sh.querySelector('#cd-animate').onclick = function () {
          writerP.then(function (w) { if (w) { w.showCharacter(); w.animateCharacter(); } else App.toast('Stroke animations need an internet connection'); });
        };
        sh.querySelector('#cd-write').onclick = function () {
          writerP.then(function (w) {
            if (!w) return App.toast('Writing practice needs an internet connection');
            w.hideCharacter();
            box.classList.add('quiz');
            App.toast('Draw the strokes in order');
            w.quiz({
              onComplete: function (sum) {
                box.classList.remove('quiz');
                App.toast(sum.totalMistakes ? 'Done, with ' + sum.totalMistakes + ' slip' + (sum.totalMistakes > 1 ? 's' : '') : 'Perfect strokes!');
                Store.addCards(['c:' + c.char]); Store.record('c:' + c.char, true); App.refresh();
              }
            });
          });
        };
        Speech.speak(c.char);
      }
    );
  }

  window.App = App;
  document.addEventListener('DOMContentLoaded', App.init);
})();
