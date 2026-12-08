/* Mandarin text-to-speech using the voices built into the phone or browser. */
(function () {
  var synth = window.speechSynthesis;
  var voice = null;
  var listeners = [];

  function pickVoice() {
    if (!synth) return;
    var voices = synth.getVoices() || [];
    var zh = voices.filter(function (v) { return /^zh[-_](CN|Hans)/i.test(v.lang) || /^cmn/i.test(v.lang); });
    if (!zh.length) zh = voices.filter(function (v) { return /^zh/i.test(v.lang) && !/HK|TW|yue/i.test(v.lang); });
    // Prefer higher quality voices when the platform names them
    zh.sort(function (a, b) { return score(b) - score(a); });
    voice = zh[0] || null;
    listeners.forEach(function (fn) { fn(!!voice); });
  }
  function score(v) {
    var n = (v.name || '') + ' ' + (v.voiceURI || '');
    var s = 0;
    if (/premium|enhanced|natural|neural/i.test(n)) s += 3;
    if (/Tingting|Ting-Ting|Xiaoxiao|Yaoyao|Huihui|Google/i.test(n)) s += 2;
    if (v.localService) s += 1;
    return s;
  }
  if (synth) {
    pickVoice();
    if (typeof synth.onvoiceschanged !== 'undefined') synth.onvoiceschanged = pickVoice;
  }

  function speak(text, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      if (!synth || !text) return resolve();
      try { if (synth.speaking || synth.pending) synth.cancel(); } catch (e) {}
      if (!voice) pickVoice();
      var clean = String(text).replace(/……|…/g, '').trim();
      var u = new SpeechSynthesisUtterance(clean);
      u.lang = 'zh-CN';
      if (voice) u.voice = voice;
      var rate = opts.rate || (window.Store ? Store.settings().speed : 0.85) || 0.85;
      u.rate = rate;
      u.pitch = 1;
      var done = false;
      function fin() { if (!done) { done = true; resolve(); } }
      u.onend = fin; u.onerror = fin;
      // Safety net: some browsers never fire onend
      setTimeout(fin, 1200 + clean.length * 650 / rate);
      // Chrome can get stuck in a paused state; resume before speaking
      try { synth.resume(); } catch (e) {}
      synth.speak(u);
    });
  }

  window.Speech = {
    speak: speak,
    stop: function () { try { synth && synth.cancel(); } catch (e) {} },
    available: function () { return !!synth; },
    hasChineseVoice: function () { return !!voice; },
    onVoices: function (fn) { listeners.push(fn); }
  };
})();
