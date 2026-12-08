/* Pinyin helpers: split a pinyin string into syllables, read each tone,
   and render tone-coloured pinyin and characters. */
(function () {
  var TONED = {
    'ā':['a',1],'á':['a',2],'ǎ':['a',3],'à':['a',4],
    'ē':['e',1],'é':['e',2],'ě':['e',3],'è':['e',4],
    'ī':['i',1],'í':['i',2],'ǐ':['i',3],'ì':['i',4],
    'ō':['o',1],'ó':['o',2],'ǒ':['o',3],'ò':['o',4],
    'ū':['u',1],'ú':['u',2],'ǔ':['u',3],'ù':['u',4],
    'ǖ':['ü',1],'ǘ':['ü',2],'ǚ':['ü',3],'ǜ':['ü',4]
  };
  var INITIALS = ['', 'b','p','m','f','d','t','n','l','g','k','h','j','q','x','zh','ch','sh','r','z','c','s','y','w'];
  var FINALS = ['a','o','e','i','u','ü','ai','ei','ao','ou','an','en','ang','eng','ong','er','ia','ie','iao','iu',
    'ian','in','iang','ing','iong','ua','uo','uai','ui','uan','un','uang','ue','üe','üan','ün'];
  var VALID = {};
  INITIALS.forEach(function (i) { FINALS.forEach(function (f) { VALID[i + f] = true; }); });

  function baseChar(ch) {
    var low = ch.toLowerCase();
    if (TONED[low]) return { b: TONED[low][0], t: TONED[low][1] };
    if (low === 'v') return { b: 'ü', t: 0 };
    return { b: low, t: 0 };
  }

  function splitWord(word) {
    var chars = Array.from(word);
    var bases = chars.map(baseChar);
    var out = [];
    var i = 0;
    while (i < chars.length) {
      var found = 0;
      for (var len = Math.min(6, chars.length - i); len > 0; len--) {
        var s = '';
        for (var k = i; k < i + len; k++) s += bases[k].b;
        if (VALID[s]) { found = len; break; }
      }
      if (!found) {
        // erhua "r" or anything unknown sticks to the previous syllable
        if (out.length) { out[out.length - 1].text += chars[i]; i++; continue; }
        found = 1;
      }
      var text = chars.slice(i, i + found).join('');
      var tone = 5;
      for (var m = i; m < i + found; m++) if (bases[m].t) tone = bases[m].t;
      out.push({ text: text, tone: tone });
      i += found;
    }
    return out;
  }

  /* Returns [{text, tone}] for syllables and [{text, sep:true}] for spaces/punctuation */
  function syllables(str) {
    var parts = String(str || '').split(/([A-Za-zÀ-ɏüÜ]+)/);
    var out = [];
    parts.forEach(function (p) {
      if (!p) return;
      if (/^[A-Za-zÀ-ɏüÜ]+$/.test(p)) out = out.concat(splitWord(p));
      else out.push({ text: p, sep: true });
    });
    return out;
  }

  function toneOf(syl) {
    var s = syllables(syl).filter(function (x) { return !x.sep; });
    return s.length ? s[0].tone : 5;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function isHan(ch) { return /[㐀-鿿]/.test(ch); }

  function pinyinHTML(py) {
    return syllables(py).map(function (s) {
      return s.sep ? esc(s.text) : '<span class="t' + s.tone + '">' + esc(s.text) + '</span>';
    }).join('');
  }

  /* Colour each character by the tone of its syllable when the counts line up */
  function hanziHTML(hz, py) {
    var chars = Array.from(String(hz || ''));
    var han = chars.filter(isHan);
    var syl = [];
    syllables(py).forEach(function (x) {
      if (x.sep) return;
      syl.push(x);
      // erhua: "nǎr" is one syllable written with two characters (哪儿)
      if (/[^e]r$/i.test(x.text) && x.text.length > 2) syl.push({ text: 'r', tone: x.tone });
    });
    if (!py || han.length !== syl.length) {
      return chars.map(function (c) { return isHan(c) ? '<span>' + esc(c) + '</span>' : esc(c); }).join('');
    }
    var k = 0;
    return chars.map(function (c) {
      if (!isHan(c)) return esc(c);
      return '<span class="t' + syl[k++].tone + '">' + esc(c) + '</span>';
    }).join('');
  }

  function hanOnly(hz) { return Array.from(String(hz || '')).filter(isHan); }

  window.Pinyin = { syllables: syllables, toneOf: toneOf, pinyinHTML: pinyinHTML, hanziHTML: hanziHTML, esc: esc, isHan: isHan, hanOnly: hanOnly };
})();
