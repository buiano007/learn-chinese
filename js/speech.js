/* Mandarin text-to-speech using the voices built into the phone or computer.
   Some systems list voices that are not actually downloaded: they "finish"
   instantly without a sound. We detect that, remember the voice as silent,
   and switch to the next one automatically. */
(function () {
  var synth = window.speechSynthesis;
  var SILENT_KEY = 'zhu_silent_voices';
  var CHOICE_KEY = 'zhu_voice';
  var voices = [];   // usable Mandarin voices, best first
  var voice = null;
  var listeners = [];
  var silent = {};
  try { silent = JSON.parse(localStorage.getItem(SILENT_KEY)) || {}; } catch (e) {}

  function score(v) {
    var n = (v.name || '') + ' ' + (v.voiceURI || '');
    var s = 0;
    if (/premium|enhanced|natural|neural/i.test(n)) s += 4;
    if (/Tingting|Ting-Ting|Xiaoxiao|Yaoyao|Huihui|Yunxi|Google/i.test(n)) s += 3;
    if (/Flo|Shelley|Sandy|Reed/i.test(n)) s += 1;
    if (/Grandma|Grandpa|Rocko|Eddy/i.test(n)) s -= 2; // novelty voices
    if (v.localService) s += 1;
    return s;
  }

  function pickVoice() {
    if (!synth) return;
    var all = synth.getVoices() || [];
    var zh = all.filter(function (v) { return /^zh[-_](CN|Hans)/i.test(v.lang) || /^cmn/i.test(v.lang); });
    if (!zh.length) zh = all.filter(function (v) { return /^zh/i.test(v.lang) && !/HK|TW|yue/i.test(v.lang); });
    zh.sort(function (a, b) { return score(b) - score(a); });
    voices = zh;
    var chosen = null;
    try { chosen = localStorage.getItem(CHOICE_KEY); } catch (e) {}
    voice = zh.filter(function (v) { return v.name === chosen; })[0] ||
            zh.filter(function (v) { return !silent[v.name]; })[0] || zh[0] || null;
    listeners.forEach(function (fn) { fn(!!voice); });
  }

  if (synth) {
    pickVoice();
    if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', pickVoice);
    else synth.onvoiceschanged = pickVoice;
  }

  function markSilent(v) {
    if (!v) return;
    silent[v.name] = true;
    try { localStorage.setItem(SILENT_KEY, JSON.stringify(silent)); } catch (e) {}
    try { if (localStorage.getItem(CHOICE_KEY) === v.name) localStorage.removeItem(CHOICE_KEY); } catch (e) {}
    var next = voices.filter(function (x) { return !silent[x.name]; })[0];
    voice = next || null;
    listeners.forEach(function (fn) { fn(!!voice); });
  }

  function say(clean, rate, v, retries) {
    return new Promise(function (resolve) {
      var u = new SpeechSynthesisUtterance(clean);
      u.lang = 'zh-CN';
      if (v) u.voice = v;
      u.rate = rate;
      u.pitch = 1;
      var done = false, started = 0;
      function fin(ok) { if (!done) { done = true; resolve(ok); } }
      u.onstart = function () { started = performance.now(); };
      u.onend = function () {
        var took = started ? performance.now() - started : 0;
        // A real Mandarin syllable takes well over 350 ms (silent voices end in about 40-220 ms). Faster means no sound came out.
        if (v && started && took < 350 && retries > 0) {
          markSilent(v);
          if (voice && voice !== v) return say(clean, rate, voice, retries - 1).then(fin);
        }
        fin(true);
      };
      u.onerror = function () { fin(false); };
      setTimeout(function () { fin(false); }, 1500 + clean.length * 700 / rate);
      try { synth.resume(); } catch (e) {}
      synth.speak(u);
    });
  }

  function speak(text, opts) {
    opts = opts || {};
    if (!synth || !text) return Promise.resolve();
    try { if (synth.speaking || synth.pending) synth.cancel(); } catch (e) {}
    if (!voice) pickVoice();
    var clean = String(text).replace(/……|…/g, '').trim();
    if (!clean) return Promise.resolve();
    var rate = opts.rate || (window.Store ? Store.settings().speed : 0.85) || 0.85;
    return say(clean, rate, voice, 3);
  }

  window.Speech = {
    speak: speak,
    stop: function () { try { synth && synth.cancel(); } catch (e) {} },
    available: function () { return !!synth; },
    hasChineseVoice: function () { return !!voice; },
    onVoices: function (fn) { listeners.push(fn); },
    voices: function () { return voices.map(function (v) { return { name: v.name, silent: !!silent[v.name] }; }); },
    current: function () { return voice ? voice.name : ''; },
    choose: function (name) {
      var v = voices.filter(function (x) { return x.name === name; })[0];
      if (!v) return;
      voice = v;
      delete silent[name];
      try { localStorage.setItem(CHOICE_KEY, name); localStorage.setItem(SILENT_KEY, JSON.stringify(silent)); } catch (e) {}
    }
  };
})();
