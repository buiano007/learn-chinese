/* Local storage for course content and learner progress, plus spaced repetition. */
(function () {
  var KEY = 'zhu_progress_v1';
  var DAY = 86400000;
  var INTERVALS = [0, 1, 3, 7, 14, 30, 75]; // days per box

  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function dayDiff(a, b) {
    var pa = a.split('-').map(Number), pb = b.split('-').map(Number);
    return Math.round((new Date(pb[0], pb[1] - 1, pb[2]) - new Date(pa[0], pa[1] - 1, pa[2])) / DAY);
  }

  var blank = {
    done: {}, srs: {}, xp: 0,
    streak: { count: 0, last: '' },
    days: {},                      // 'Y-M-D' -> items practised that day
    tones: { 1: [0, 0], 2: [0, 0], 3: [0, 0], 4: [0, 0] }, // [right, wrong]
    settings: { pinyin: true, toneColors: true, speed: 0.85, goal: 20, speak: false },
    learnerId: ''
  };

  var state;
  try { state = JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { state = null; }
  state = Object.assign(JSON.parse(JSON.stringify(blank)), state || {});
  state.settings = Object.assign({}, blank.settings, state.settings || {});
  if (!state.learnerId) state.learnerId = 'learner-' + Math.random().toString(36).slice(2, 10);

  var saveTimer = null;
  var syncTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    }, 150);
    scheduleSync();
  }

  function scheduleSync() {
    var url = window.ZHU_CONFIG && ZHU_CONFIG.API_URL;
    if (!url) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'saveProgress', learner_id: state.learnerId, progress_json: JSON.stringify(state) })
      }).catch(function () {});
    }, 4000);
  }

  function touchDay(n) {
    var t = today();
    state.days[t] = (state.days[t] || 0) + (n || 1);
    if (state.streak.last !== t) {
      var gap = state.streak.last ? dayDiff(state.streak.last, t) : 99;
      state.streak.count = gap === 1 ? state.streak.count + 1 : 1;
      state.streak.last = t;
    }
  }

  var Store = {
    state: function () { return state; },
    settings: function () { return state.settings; },
    setSetting: function (k, v) { state.settings[k] = v; save(); },
    today: today,

    streak: function () {
      if (!state.streak.last) return 0;
      var gap = dayDiff(state.streak.last, today());
      return gap <= 1 ? state.streak.count : 0;
    },
    todayCount: function () { return state.days[today()] || 0; },

    addXP: function (n) { state.xp += n; save(); },

    lessonDone: function (id) { return state.done[id]; },
    completeLesson: function (id, stars) {
      var prev = state.done[id];
      state.done[id] = { stars: Math.max(stars, prev ? prev.stars : 0), at: Date.now() };
      save();
    },

    /* Spaced repetition. key like "w:谢谢". */
    addCards: function (keys) {
      var now = Date.now();
      keys.forEach(function (k) {
        if (!state.srs[k]) state.srs[k] = { box: 0, due: now, right: 0, wrong: 0 };
      });
      save();
    },
    card: function (k) { return state.srs[k]; },
    dueKeys: function () {
      var now = Date.now();
      return Object.keys(state.srs).filter(function (k) { return state.srs[k].due <= now; })
        .sort(function (a, b) { return state.srs[a].due - state.srs[b].due; });
    },
    allKeys: function () { return Object.keys(state.srs); },
    rate: function (k, grade) { // grade: 0 again, 1 good, 2 easy
      var c = state.srs[k] || (state.srs[k] = { box: 0, due: 0, right: 0, wrong: 0 });
      if (grade === 0) { c.box = Math.max(0, c.box - 2); c.wrong++; c.due = Date.now() + 60 * 1000; }
      else {
        c.box = Math.min(INTERVALS.length - 1, c.box + grade);
        c.right++;
        c.due = Date.now() + Math.max(1, INTERVALS[c.box]) * DAY * (grade === 2 ? 1.3 : 1) - 3600000;
      }
      touchDay(1);
      save();
    },
    /* Quiz answers also count toward stats */
    record: function (k, right) {
      var c = state.srs[k];
      if (c) { if (right) c.right++; else c.wrong++; }
      touchDay(1);
      save();
    },
    recordTone: function (tone, right) {
      if (!state.tones[tone]) return;
      state.tones[tone][right ? 0 : 1]++;
      save();
    },
    learnedCount: function (prefix) {
      return Object.keys(state.srs).filter(function (k) { return k.indexOf(prefix) === 0; }).length;
    },
    reset: function () {
      var keep = { settings: state.settings, learnerId: state.learnerId };
      state = Object.assign(JSON.parse(JSON.stringify(blank)), keep);
      save();
    }
  };

  window.Store = Store;
})();
