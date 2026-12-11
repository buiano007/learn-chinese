/* Zhú: the full-screen player used for lessons, reviews and practice drills. */
(function () {
  var P = window.Pinyin, esc = P.esc;
  var A = window.App, C = A.Course;
  var icon = A.icon, hz = A.hz, py = A.py, playBtn = A.playBtn;
  function speakOn() { return !!Store.settings().speak; }

  /* ------------------------------------------------------------------ */
  /* Player engine                                                        */
  /* ------------------------------------------------------------------ */
  var Player = {
    open: function (steps, opts) {
      var root = document.getElementById('player');
      var run = { steps: steps.slice(), i: 0, asked: 0, firstTry: 0, keys: {}, opts: opts || {}, locked: false };
      Player.run = run;
      root.innerHTML =
        '<div class="player-top">' +
          '<button class="icon-btn" id="p-close" aria-label="Close">' + icon('close') + '</button>' +
          '<div class="pbar"><i id="p-bar"></i></div>' +
          '<span class="p-title">' + esc(run.opts.title || '') + '</span>' +
        '</div>' +
        '<div class="player-body"><div class="stage" id="p-stage"></div></div>' +
        '<div class="player-foot" id="p-foot"><div class="feedback" id="p-feedback" hidden></div><div class="foot-actions" id="p-actions"></div></div>';
      root.hidden = false;
      document.body.classList.add('player-open');
      requestAnimationFrame(function () { root.classList.add('open'); });
      document.getElementById('p-close').onclick = function () {
        if (run.finished || run.i === 0) return Player.close();
        A.openSheet('<h2>Leave this ' + (run.opts.kind || 'lesson') + '?</h2><p class="sheet-p">Your answers so far will not be saved.</p>' +
          '<div class="sheet-actions"><button class="btn btn-ghost" data-close-sheet>Keep going</button><button class="btn btn-danger" id="p-quit">Leave</button></div>',
          function (sh) { sh.querySelector('#p-quit').onclick = function () { A.closeSheet(); Player.close(); }; });
      };
      document.addEventListener('keydown', Player.onKey);
      Player.show();
    },

    close: function () {
      var root = document.getElementById('player');
      Speech.stop();
      root.classList.remove('open');
      document.body.classList.remove('player-open');
      document.removeEventListener('keydown', Player.onKey);
      var closing = Player.run;
      setTimeout(function () {
        if (Player.run !== closing) return; // a new lesson opened meanwhile
        root.hidden = true; root.innerHTML = '';
      }, 260);
      A.refresh();
    },

    onKey: function (e) {
      if (!document.getElementById('sheet').hidden) return;
      if (e.key === 'Enter') {
        var b = document.querySelector('#p-actions .btn-primary:not([disabled])');
        if (b) { e.preventDefault(); b.click(); }
      } else if (/^[1-4]$/.test(e.key)) {
        var opts = document.querySelectorAll('#p-stage .opt:not([disabled])');
        if (opts[Number(e.key) - 1]) opts[Number(e.key) - 1].click();
      } else if (e.key === ' ' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
        var say = document.querySelector('#p-stage [data-say]');
        if (say) { e.preventDefault(); say.click(); }
      }
    },

    show: function () {
      var run = Player.run;
      var stage = document.getElementById('p-stage');
      document.getElementById('p-bar').style.width = Math.round(100 * run.i / run.steps.length) + '%';
      var fb = document.getElementById('p-feedback');
      fb.hidden = true; fb.className = 'feedback';
      document.getElementById('p-foot').className = 'player-foot';
      if (run.i >= run.steps.length) return Player.finish();
      var step = run.steps[run.i];
      run.locked = false;
      stage.className = 'stage step-' + step.type;
      stage.innerHTML = '';
      stage.classList.remove('enter'); void stage.offsetWidth; stage.classList.add('enter');
      Player.actions('');
      step.render(stage, Player.ctx(step));
      document.querySelector('.player-body').scrollTop = 0;
    },

    ctx: function (step) {
      return {
        next: function (label) { Player.actions('<button class="btn btn-primary btn-block" id="p-next">' + (label || 'Continue') + '</button>'); document.getElementById('p-next').onclick = Player.advance; },
        waitNext: function (label) { Player.actions('<button class="btn btn-primary btn-block" id="p-next" disabled>' + (label || 'Check') + '</button>'); return document.getElementById('p-next'); },
        actions: Player.actions,
        advance: Player.advance,
        answer: function (correct, info) { Player.answer(step, correct, info || {}); }
      };
    },

    actions: function (html) { document.getElementById('p-actions').innerHTML = html; },

    advance: function () { Player.run.i++; Player.show(); },

    answer: function (step, correct, info) {
      var run = Player.run;
      if (run.locked) return;
      run.locked = true;
      if (!step.retry) { run.asked++; if (correct) run.firstTry++; }
      if (info.key) { run.keys[info.key] = true; Store.record(info.key, correct); }
      if (info.tone) Store.recordTone(info.tone, correct);
      if (!correct && !step.retry && step.make) {
        var again = step.make(); again.retry = true;
        run.steps.push(again);
      }
      var fb = document.getElementById('p-feedback');
      var foot = document.getElementById('p-foot');
      foot.className = 'player-foot ' + (correct ? 'is-right' : 'is-wrong');
      fb.className = 'feedback ' + (correct ? 'right' : 'wrong');
      var praise = ['Nice!', 'Correct!', '很好！ Great!', 'Exactly!', 'You got it!'];
      fb.innerHTML = '<span class="fb-ico">' + icon(correct ? 'check' : 'close') + '</span><div><b>' +
        (correct ? praise[Math.floor(Math.random() * praise.length)] : 'Not quite') + '</b>' +
        (info.reveal ? '<div class="fb-reveal">' + info.reveal + '</div>' : '') + '</div>';
      fb.hidden = false;
      if (navigator.vibrate && !correct) { try { navigator.vibrate(60); } catch (e) {} }
      Player.actions('<button class="btn ' + (correct ? 'btn-success' : 'btn-danger') + ' btn-block btn-primary" id="p-next">Continue</button>');
      document.getElementById('p-next').onclick = Player.advance;
    },

    finish: function () {
      var run = Player.run;
      run.finished = true;
      var acc = run.asked ? run.firstTry / run.asked : 1;
      var stars = acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : 1;
      var xp = 5 + run.firstTry * 2 + (run.opts.lessonId ? 10 : 0);
      Store.addXP(xp);
      var res = run.opts.onFinish ? run.opts.onFinish({ stars: stars, acc: acc, xp: xp }) : {};
      document.getElementById('p-bar').style.width = '100%';
      var stage = document.getElementById('p-stage');
      stage.className = 'stage step-finish enter';
      stage.innerHTML =
        '<div class="confetti" aria-hidden="true">' + Array.from({ length: 18 }).map(function (_, i) { return '<i style="--i:' + i + '"></i>'; }).join('') + '</div>' +
        '<div class="finish-stars">' + [1, 2, 3].map(function (s) { return '<span class="fs ' + (s <= stars ? 'on' : '') + '" style="--d:' + s + '">' + icon('star') + '</span>'; }).join('') + '</div>' +
        '<h1>' + (run.opts.finishTitle || (stars === 3 ? '太棒了！ Brilliant!' : stars === 2 ? '很好！ Well done!' : 'Done! Keep practising')) + '</h1>' +
        '<div class="finish-stats">' +
          '<div><b>' + Math.round(acc * 100) + '%</b><small>accuracy</small></div>' +
          '<div><b>+' + xp + '</b><small>XP</small></div>' +
          (res && res.added ? '<div><b>' + res.added + '</b><small>new review cards</small></div>' : '<div><b>' + Store.streak() + '</b><small>day streak</small></div>') +
        '</div>' +
        (res && res.note ? '<p class="finish-note">' + res.note + '</p>' : '');
      Player.actions('<button class="btn btn-primary btn-block" id="p-done">Continue</button>');
      document.getElementById('p-done').onclick = Player.close;
      document.getElementById('p-foot').className = 'player-foot';
    }
  };

  /* ------------------------------------------------------------------ */
  /* Steps                                                                */
  /* ------------------------------------------------------------------ */
  function contour(t) {
    var d = { 1: 'M6 10 H42', 2: 'M6 32 L42 8', 3: 'M6 20 Q16 40 28 34 T42 12', 4: 'M6 8 L42 38', 5: '' }[t];
    return '<svg class="contour t' + t + '" viewBox="0 0 48 46" aria-hidden="true">' +
      '<path d="M4 4H44M4 23H44M4 42H44" class="grid"/>' + (d ? '<path d="' + d + '" class="line"/>' : '<circle cx="24" cy="30" r="5" class="dot"/>') + '</svg>';
  }

  var S = {
    intro: function (l, sub) {
      return { type: 'intro', render: function (st, ctx) {
        st.innerHTML = '<div class="intro-card"><span class="eyebrow">Lesson ' + l.order + ' · ' + esc(l.unit_title) + '</span><h1>' + esc(l.title) + '</h1><p>' + esc(l.goal) + '</p>' +
          (sub ? '<div class="intro-sub">' + sub + '</div>' : '') + '</div>';
        ctx.next('Let\'s go');
      } };
    },

    /* Teaching card for a word, phrase or dialogue line */
    learn: function (card, tag) {
      return { type: 'learn', render: function (st, ctx) {
        var note = card.src && card.src.note;
        st.innerHTML = '<div class="teach">' +
          '<span class="tag">' + esc(tag || 'New word') + '</span>' +
          '<div class="teach-hz">' + hz(card.hanzi, card.pinyin) + '</div>' +
          py(card.pinyin, 'teach-py') +
          '<div class="teach-en">' + esc(card.meaning) + '</div>' +
          (card.src && card.src.part_of_speech ? '<span class="pos">' + esc(card.src.part_of_speech) + '</span>' : '') +
          (note ? '<p class="teach-note">' + esc(note) + '</p>' : '') +
          playBtn(card.hanzi, 'xl', 'Hear it again') + '</div>';
        Speech.speak(card.hanzi);
        ctx.next();
      } };
    },

    char: function (c) {
      return { type: 'learn', render: function (st, ctx) {
        st.innerHTML = '<div class="teach char-teach">' +
          '<span class="tag">New character · ' + esc(c.kind) + '</span>' +
          '<div class="writer-box lg" id="p-writer"></div>' +
          py(c.pinyin, 'teach-py') + '<div class="teach-en">' + esc(c.meaning) + '</div>' +
          '<p class="memory-tip">' + icon('star') + esc(c.memory_tip) + '</p>' +
          '<div class="example-row">' + hz(c.example_word, c.example_pinyin) + '<span>' + py(c.example_pinyin) + '<span class="en">' + esc(c.example_meaning) + '</span></span>' + playBtn(c.example_word, 'sm') + '</div>' +
          '<div class="row-btns"><button class="btn btn-ghost sm" data-say="' + esc(c.char) + '">' + icon('speaker') + 'Hear</button><button class="btn btn-ghost sm" id="p-replay">' + icon('replay') + 'Strokes</button></div>' +
        '</div>';
        var wp = A.mountWriter(st.querySelector('#p-writer'), c.char, 216);
        wp.then(function (w) { if (w) w.animateCharacter(); });
        st.querySelector('#p-replay').onclick = function () { wp.then(function (w) { if (w) { w.showCharacter(); w.animateCharacter(); } }); };
        Speech.speak(c.char);
        ctx.next();
      } };
    },

    grammar: function (g) {
      return { type: 'learn', render: function (st, ctx) {
        st.innerHTML = '<div class="teach grammar-teach"><span class="tag">Grammar</span><h2>' + esc(g.title) + '</h2>' +
          '<code class="pattern" lang="zh-CN">' + esc(g.pattern) + '</code><p>' + esc(g.explanation) + '</p>' +
          '<div class="ex big">' + hz(g.example_hanzi, g.example_pinyin) + py(g.example_pinyin) + '<span class="en">' + esc(g.example_meaning) + '</span>' + playBtn(g.example_hanzi) + '</div></div>';
        Speech.speak(g.example_hanzi);
        ctx.next('Got it');
      } };
    },

    tone: function (t) {
      return { type: 'learn', render: function (st, ctx) {
        st.innerHTML = '<div class="teach tone-teach t' + t.tone + '"><span class="tag">' + esc(t.name) + '</span>' +
          '<div class="tone-mark t' + t.tone + '">' + esc(t.mark) + '</div>' + contour(t.tone) +
          '<h2>' + esc(t.contour) + '</h2><p>' + esc(t.how_to_say) + '</p>' +
          '<div class="example-row">' + hz(t.example_hanzi, t.example_pinyin) + '<span>' + py(t.example_pinyin) + '<span class="en">' + esc(t.example_meaning) + '</span></span>' + playBtn(t.example_hanzi, 'sm') + '</div></div>';
        Speech.speak(t.example_hanzi);
        ctx.next();
      } };
    },

    toneCompare: function (tones) {
      return { type: 'learn', render: function (st, ctx) {
        st.innerHTML = '<div class="teach"><span class="tag">Hear the difference</span><h2>Same sound, four meanings</h2><p>Tap each one. Only the tone changes.</p>' +
          '<div class="compare-grid">' + tones.filter(function (t) { return t.tone < 5; }).map(function (t) {
            return '<button class="compare t' + t.tone + '" data-say="' + esc(t.example_hanzi) + '">' + contour(t.tone) + '<b>' + P.pinyinHTML(t.example_pinyin) + '</b><span lang="zh-CN">' + esc(t.example_hanzi) + '</span><small>' + esc(t.example_meaning) + '</small></button>';
          }).join('') + '</div></div>';
        ctx.next();
      } };
    },

    sounds: function (rows, title) {
      return { type: 'learn', render: function (st, ctx) {
        st.innerHTML = '<div class="teach"><span class="tag">' + esc(title) + '</span><h2>Tap each sound</h2><p>You hear a word that uses it.</p>' +
          '<div class="sound-grid">' + rows.map(function (r) {
            return '<button class="sound" data-say="' + esc(r.example_hanzi) + '"><b>' + esc(r.sound) + '</b><span>' + P.pinyinHTML(r.example_pinyin) + ' <i lang="zh-CN">' + esc(r.example_hanzi) + '</i></span><small>' + esc(r.sounds_like) + '</small></button>';
          }).join('') + '</div></div>';
        st.querySelectorAll('.sound').forEach(function (b) { b.addEventListener('click', function () { b.classList.add('heard'); }); });
        ctx.next();
      } };
    },

    dialogue: function (lines, title) {
      return { type: 'dialogue', render: function (st, ctx) {
        st.innerHTML = '<div class="dialogue"><span class="tag">Conversation</span><h2>' + esc(title) + '</h2>' +
          '<button class="btn btn-ghost sm" id="p-playall">' + icon('play') + 'Play all</button>' +
          '<div class="chat">' + lines.map(function (l, i) {
            return '<div class="bubble ' + (l.side === 'me' ? 'me' : 'them') + '" style="--d:' + i + '" data-say="' + esc(l.hanzi) + '">' +
              '<small>' + esc(l.speaker) + '</small>' + hz(l.hanzi, l.pinyin) + py(l.pinyin) + '<span class="en">' + esc(l.meaning) + '</span></div>';
          }).join('') + '</div></div>';
        var bubbles = st.querySelectorAll('.bubble');
        st.querySelector('#p-playall').onclick = function () {
          var i = 0;
          (function nextLine() {
            bubbles.forEach(function (b) { b.classList.remove('speaking'); });
            if (i >= lines.length || !document.contains(st)) return;
            bubbles[i].classList.add('speaking');
            bubbles[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            Speech.speak(lines[i].hanzi).then(function () { i++; setTimeout(nextLine, 350); });
          })();
        };
        ctx.next();
      } };
    }
  };

  /* ------------------------------------------------------------------ */
  /* Questions                                                            */
  /* ------------------------------------------------------------------ */
  function distract(card, pool, field, n) {
    var seen = {}; seen[card[field]] = true;
    var out = [];
    A.shuffle(pool).forEach(function (p) {
      if (out.length >= n || !p[field] || seen[p[field]]) return;
      if (p.hanzi === card.hanzi) return;
      seen[p[field]] = true; out.push(p);
    });
    return out;
  }

  function mcq(o) {
    /* o: prompt(html), say, options [{html, correct}], key, reveal, tone, label */
    function make() {
      return { type: 'mcq', make: make, render: function (st, ctx) {
        var opts = A.shuffle(o.options);
        st.innerHTML = '<div class="question">' + '<span class="q-label">' + esc(o.label || 'Choose the answer') + '</span>' + o.prompt +
          '<div class="opts ' + (o.grid ? 'grid' : '') + '">' + opts.map(function (op, i) {
            return '<button class="opt" data-i="' + i + '"><kbd>' + (i + 1) + '</kbd><span class="opt-body">' + op.html + '</span></button>';
          }).join('') + '</div></div>';
        if (o.say && o.autoplay !== false) setTimeout(function () { Speech.speak(o.say); }, 250);
        st.querySelectorAll('.opt').forEach(function (b) {
          b.onclick = function () {
            if (Player.run.locked) return;
            var op = opts[Number(b.dataset.i)];
            st.querySelectorAll('.opt').forEach(function (x) {
              x.disabled = true;
              if (opts[Number(x.dataset.i)].correct) x.classList.add('right');
            });
            if (!op.correct) b.classList.add('wrong'); else b.classList.add('picked');
            if (op.correct && o.say && o.sayOnRight !== false) Speech.speak(o.say);
            ctx.answer(op.correct, { key: o.key, tone: o.tone, reveal: op.correct ? '' : o.reveal });
          };
        });
      } };
    }
    return make();
  }

  function cardReveal(c) {
    if (speakOn()) return P.pinyinHTML(c.pinyin) + ' · ' + esc(c.meaning);
    return '<span lang="zh-CN">' + esc(c.hanzi) + '</span> · ' + P.pinyinHTML(c.pinyin) + ' · ' + esc(c.meaning);
  }

  var Q = {
    hear: function (card, pool) {
      return mcq({
        label: 'Listen. What does it mean?', key: card.key, say: card.hanzi, sayOnRight: false,
        prompt: '<button class="big-play" data-say="' + esc(card.hanzi) + '" aria-label="Play again">' + icon('speaker') + '</button>',
        options: [{ html: esc(card.meaning), correct: true }].concat(distract(card, pool, 'meaning', 3).map(function (d) { return { html: esc(d.meaning) }; })),
        reveal: cardReveal(card)
      });
    },
    say: function (card) {
      function make() {
        return { type: 'say', make: make, render: function (st, ctx) {
          st.innerHTML = '<div class="question"><span class="q-label">Say it in Chinese</span><div class="q-en">“' + esc(card.meaning) + '”</div>' +
            '<p class="q-sub">Say it out loud first, then check.</p>' +
            '<div class="say-answer" id="s-ans" hidden>' + py(card.pinyin, 'q-py py-keep') + playBtn(card.hanzi, 'sm q-play', 'Hear it again') + '</div></div>';
          ctx.actions('<button class="btn btn-primary btn-block" id="s-show">' + icon('mic') + 'I said it. Check</button>');
          document.getElementById('s-show').onclick = function () {
            st.querySelector('#s-ans').hidden = false;
            Speech.speak(card.hanzi);
            ctx.actions('<div class="rate-row two"><button class="btn rate again" id="s-no"><b>Not quite</b><small>Try again later</small></button>' +
              '<button class="btn rate good btn-primary" id="s-yes"><b>Got it</b><small>It matched</small></button></div>');
            document.getElementById('s-no').onclick = function () { ctx.answer(false, { key: card.key }); };
            document.getElementById('s-yes').onclick = function () { ctx.answer(true, { key: card.key }); };
          };
        } };
      }
      return make();
    },
    meaning: function (card, pool) {
      return mcq({
        label: 'What does this mean?', key: card.key, say: card.hanzi, autoplay: true,
        prompt: '<div class="q-hz">' + hz(card.hanzi, card.pinyin) + '</div>' + py(card.pinyin, 'q-py') + playBtn(card.hanzi, 'sm q-play'),
        options: [{ html: esc(card.meaning), correct: true }].concat(distract(card, pool, 'meaning', 3).map(function (d) { return { html: esc(d.meaning) }; })),
        reveal: cardReveal(card)
      });
    },
    hanzi: function (card, pool) {
      return mcq({
        label: 'Which one means…', key: card.key, say: card.hanzi, autoplay: false, grid: true,
        prompt: '<div class="q-en">“' + esc(card.meaning) + '”</div>',
        options: [{ html: hz(card.hanzi, card.pinyin, 'opt-hz'), correct: true }].concat(distract(card, pool, 'hanzi', 3).map(function (d) { return { html: hz(d.hanzi, d.pinyin, 'opt-hz') }; })),
        reveal: cardReveal(card)
      });
    },
    listen: function (card, pool) {
      return mcq({
        label: 'What did you hear?', key: card.key, say: card.hanzi, sayOnRight: false, grid: true,
        prompt: '<button class="big-play" data-say="' + esc(card.hanzi) + '" aria-label="Play again">' + icon('speaker') + '</button>',
        options: [{ html: hz(card.hanzi, card.pinyin, 'opt-hz') + py(card.pinyin, 'opt-py'), correct: true }].concat(distract(card, pool, 'hanzi', 3).map(function (d) { return { html: hz(d.hanzi, d.pinyin, 'opt-hz') + py(d.pinyin, 'opt-py') }; })),
        reveal: cardReveal(card)
      });
    },
    sound: function (row, pool) {
      var c = { hanzi: row.example_hanzi, pinyin: row.example_pinyin };
      var others = distract({ hanzi: c.hanzi, example_pinyin: row.example_pinyin }, pool, 'example_pinyin', 3);
      return mcq({
        label: 'Which syllable did you hear?', say: row.example_hanzi, sayOnRight: false, grid: true,
        prompt: '<button class="big-play" data-say="' + esc(row.example_hanzi) + '" aria-label="Play again">' + icon('speaker') + '</button>',
        options: [{ html: '<b class="opt-pin">' + P.pinyinHTML(row.example_pinyin) + '</b>', correct: true }].concat(others.map(function (d) { return { html: '<b class="opt-pin">' + P.pinyinHTML(d.example_pinyin) + '</b>' }; })),
        reveal: '<span lang="zh-CN">' + esc(row.example_hanzi) + '</span> · ' + P.pinyinHTML(row.example_pinyin) + ' (' + esc(row.sound) + ')'
      });
    },
    tone: function (item) {
      /* item: {hanzi, pinyin, meaning, key} single syllable */
      var t = P.toneOf(item.pinyin);
      function make() {
        return { type: 'tone', make: make, render: function (st, ctx) {
          st.innerHTML = '<div class="question"><span class="q-label">Which tone is it?</span>' +
            '<button class="big-play" data-say="' + esc(item.hanzi) + '" aria-label="Play again">' + icon('speaker') + '</button>' +
            '<div class="q-sub" lang="zh-CN">' + esc(item.hanzi) + ' · ' + esc(item.meaning) + '</div>' +
            '<div class="opts tones4">' + [1, 2, 3, 4].map(function (n) {
              return '<button class="opt tone-opt t' + n + '" data-t="' + n + '"><kbd>' + n + '</kbd>' + contour(n) + '<b>' + ['', 'High', 'Rising', 'Dip', 'Falling'][n] + '</b></button>';
            }).join('') + '</div></div>';
          setTimeout(function () { Speech.speak(item.hanzi); }, 250);
          st.querySelectorAll('.tone-opt').forEach(function (b) {
            b.onclick = function () {
              if (Player.run.locked) return;
              var pick = Number(b.dataset.t);
              st.querySelectorAll('.tone-opt').forEach(function (x) { x.disabled = true; if (Number(x.dataset.t) === t) x.classList.add('right'); });
              if (pick !== t) b.classList.add('wrong');
              ctx.answer(pick === t, { key: item.key, tone: t, reveal: '<span lang="zh-CN">' + esc(item.hanzi) + '</span> is ' + P.pinyinHTML(item.pinyin) + ', tone ' + t });
            };
          });
        } };
      }
      return make();
    },
    build: function (card) {
      var han = P.hanOnly(card.hanzi);
      var tiles = han, sayTile = han;
      if (speakOn()) {
        tiles = P.syllables(card.pinyin).filter(function (x) { return !x.sep; }).map(function (x) { return x.text.toLowerCase(); });
        sayTile = tiles.length === han.length ? han : null;
      }
      function make() {
        return { type: 'build', make: make, render: function (st, ctx) {
          var order = A.shuffle(tiles.map(function (t, i) { return { t: t, i: i }; }));
          if (tiles.length > 1 && order.every(function (o, i) { return o.i === i; })) order.reverse();
          st.innerHTML = '<div class="question"><span class="q-label">Build the sentence</span><div class="q-en">“' + esc(card.meaning) + '”</div>' +
            '<div class="build-line" id="b-line"></div><div class="build-bank" id="b-bank">' +
            order.map(function (o, k) { return '<button class="tile' + (tiles !== han ? ' py-tile' : '') + '" data-k="' + k + '" data-i="' + o.i + '" lang="zh-CN">' + esc(o.t) + '</button>'; }).join('') + '</div></div>';
          var line = st.querySelector('#b-line'), bank = st.querySelector('#b-bank');
          var btn = ctx.waitNext('Check');
          function update() { btn.disabled = line.children.length !== tiles.length; }
          bank.onclick = function (e) {
            var t = e.target.closest('.tile'); if (!t || Player.run.locked) return;
            line.appendChild(t); if (sayTile) Speech.speak(sayTile[Number(t.dataset.i)], { rate: 1 }); update();
          };
          line.onclick = function (e) {
            var t = e.target.closest('.tile'); if (!t || Player.run.locked) return;
            bank.appendChild(t); update();
          };
          btn.onclick = function () {
            var got = Array.from(line.children).map(function (x) { return x.textContent; }).join('');
            var ok = got === tiles.join('');
            line.classList.add(ok ? 'right' : 'wrong');
            Speech.speak(card.hanzi);
            ctx.answer(ok, { key: card.key, reveal: cardReveal(card) });
          };
        } };
      }
      return make();
    },
    write: function (c) {
      function make() {
        return { type: 'write', make: make, render: function (st, ctx) {
          st.innerHTML = '<div class="question"><span class="q-label">Write the character</span><div class="q-en">' + esc(c.meaning) + ' · ' + P.pinyinHTML(c.pinyin) + '</div>' +
            '<div class="writer-box lg quiz" id="w-box"></div><p class="q-sub">Draw each stroke in order. After 3 misses you get a hint.</p></div>';
          ctx.actions('<button class="btn btn-ghost btn-block" id="w-skip">I can\'t write it yet</button>');
          var box = st.querySelector('#w-box');
          A.mountWriter(box, c.char, 216, { showCharacter: false, showHintAfterMisses: 3 }).then(function (w) {
            if (!w) {
              box.innerHTML = '<div class="writer-fallback" lang="zh-CN">' + esc(c.char) + '</div>';
              ctx.actions('<button class="btn btn-primary btn-block" id="p-next">Continue</button>');
              document.getElementById('p-next').onclick = ctx.advance;
              return;
            }
            w.quiz({ onComplete: function (sum) {
              Speech.speak(c.char);
              ctx.answer(sum.totalMistakes <= 2, { key: 'c:' + c.char, reveal: sum.totalMistakes + ' slips. Watch the stroke order and try again later.' });
            } });
            document.getElementById('w-skip').onclick = function () {
              w.cancelQuiz(); w.showCharacter(); w.animateCharacter();
              ctx.answer(false, { key: 'c:' + c.char, reveal: 'Watch how it is written.' });
            };
          });
        } };
      }
      return make();
    }
  };

  /* ------------------------------------------------------------------ */
  /* Building lessons                                                     */
  /* ------------------------------------------------------------------ */
  function pools() {
    var r = C.registry;
    var words = [], chars = [];
    Object.keys(r).forEach(function (k) {
      if (r[k].type === 'char') chars.push(r[k]); else if (r[k].type !== 'line') words.push(r[k]);
    });
    return { words: words, chars: chars, all: words.concat(chars) };
  }

  function singleSyllables() {
    var out = [], seen = {};
    pools().all.forEach(function (c) {
      var h = P.hanOnly(c.hanzi);
      if (h.length !== 1 || seen[c.hanzi]) return;
      var t = P.toneOf(c.pinyin);
      if (t < 1 || t > 4) return;
      seen[c.hanzi] = true; out.push(c);
    });
    return out;
  }

  function chunk(a, n) { var o = []; for (var i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; }

  function buildLesson(l) {
    var it = C.items(l.lesson_id), d = C.data, pl = pools();
    var steps = [S.intro(l)], keys = [];

    if (l.kind === 'tones') {
      d.Tones.forEach(function (t) { steps.push(S.tone(t)); });
      steps.push(S.toneCompare(d.Tones));
      var pick = d.Tones.filter(function (t) { return t.tone < 5; }).map(function (t) { return { hanzi: t.example_hanzi, pinyin: t.example_pinyin, meaning: t.example_meaning }; });
      A.shuffle(pick.concat(A.shuffle(singleSyllables()).slice(0, 4))).forEach(function (x) { steps.push(Q.tone(x)); });
    } else if (l.kind === 'initials' || l.kind === 'finals') {
      chunk(it.pinyin, 8).forEach(function (grp, gi, all) {
        steps.push(S.sounds(grp, (l.kind === 'initials' ? 'Starting sounds ' : 'Ending sounds ') + (gi + 1) + ' of ' + all.length));
        A.shuffle(grp).slice(0, 3).forEach(function (r) { steps.push(Q.sound(r, it.pinyin)); });
      });
    } else if (l.kind === 'tone_drill') {
      A.shuffle(singleSyllables()).slice(0, 12).forEach(function (x) { steps.push(Q.tone(x)); });
    } else if (l.kind === 'characters') {
      var cs = it.chars.map(function (c) { return C.card('c:' + c.char); });
      chunk(it.chars, 4).forEach(function (grp) {
        grp.forEach(function (c) { steps.push(S.char(c)); keys.push('c:' + c.char); });
        A.shuffle(grp).forEach(function (c, i) {
          var card = C.card('c:' + c.char);
          steps.push(i % 2 ? Q.hanzi(card, pl.chars) : Q.meaning(card, pl.chars));
        });
      });
      A.shuffle(cs).slice(0, 4).forEach(function (card) { steps.push(Q.listen(card, cs.length >= 4 ? cs : pl.chars)); });
      A.shuffle(it.chars).slice(0, 2).forEach(function (c) { steps.push(Q.write(c)); });
    } else if (l.kind === 'dialogue') {
      var title = it.dialogue[0] ? it.dialogue[0].title : l.title;
      steps.push(S.dialogue(it.dialogue, title));
      var lines = it.dialogue.map(function (x) { return C.card('l:' + x.hanzi); });
      var mine = it.dialogue.filter(function (x) { return x.side === 'me'; }).map(function (x) { return C.card('l:' + x.hanzi); });
      var sp = speakOn();
      A.shuffle(lines).slice(0, sp ? 6 : 4).forEach(function (c) { steps.push((sp ? Q.hear : Q.meaning)(c, lines)); });
      mine.forEach(function (c, i) {
        var n = P.hanOnly(c.hanzi).length;
        if (sp) steps.push(Q.say(c));
        else steps.push(n >= 3 && n <= 9 && i % 2 === 0 ? Q.build(c) : Q.listen(c, lines));
        keys.push(c.key);
      });
      steps.push(S.dialogue(it.dialogue, title + ' · once more'));
    } else {
      /* vocab and phrase lessons */
      var vocab = it.vocab.map(function (w) { return C.card('w:' + w.hanzi); });
      var phr = it.phrases.map(function (p) { return C.card('p:' + p.hanzi); });
      var gr = it.grammar.slice();
      var sp = speakOn();
      var wordQs = sp ? [Q.hear, Q.meaning, Q.listen] : [Q.meaning, Q.hanzi, Q.listen];
      chunk(vocab, 5).forEach(function (grp) {
        grp.forEach(function (c) { steps.push(S.learn(c, 'New word')); keys.push(c.key); });
        A.shuffle(grp).forEach(function (c, i) { steps.push(wordQs[i % 3](c, grp.length >= 4 ? vocab : pl.words)); });
        if (sp) A.shuffle(grp).slice(0, 2).forEach(function (c) { steps.push(Q.say(c)); });
        if (gr.length) steps.push(S.grammar(gr.shift()));
      });
      chunk(phr, 4).forEach(function (grp) {
        grp.forEach(function (c) { steps.push(S.learn(c, 'Useful phrase')); keys.push(c.key); });
        A.shuffle(grp).forEach(function (c, i) {
          var n = P.hanOnly(c.hanzi).length, pool = phr.length >= 4 ? phr : pl.words;
          if (sp) steps.push(i % 3 === 0 ? Q.say(c) : i % 3 === 1 ? Q.hear(c, pool) : (n >= 3 && n <= 8 ? Q.build(c) : Q.say(c)));
          else if (i % 2 === 0 && n >= 3 && n <= 8) steps.push(Q.build(c));
          else steps.push(Q.meaning(c, pool));
        });
        if (gr.length) steps.push(S.grammar(gr.shift()));
      });
      gr.forEach(function (g) { steps.push(S.grammar(g)); });
      var mix = A.shuffle(vocab.concat(phr)).slice(0, 4);
      mix.forEach(function (c, i) { steps.push((sp && i % 2 ? Q.hear : Q.listen)(c, vocab.concat(phr).length >= 4 ? vocab.concat(phr) : pl.words)); });
    }
    return { steps: steps, keys: keys };
  }

  /* ------------------------------------------------------------------ */
  /* Review (flashcards with spaced repetition)                           */
  /* ------------------------------------------------------------------ */
  function flash(card) {
    return { type: 'flash', render: function (st, ctx) {
      var extra = '';
      if (card.type === 'char' && card.src) extra = '<p class="memory-tip">' + icon('star') + esc(card.src.memory_tip) + '</p>';
      if (card.src && card.src.note) extra = '<p class="teach-note">' + esc(card.src.note) + '</p>';
      var front = speakOn() && card.type !== 'char'
        ? '<div class="q-en fc-en">“' + esc(card.meaning) + '”</div><p class="q-sub">Say it in Chinese, then flip</p>'
        : '<div class="fc-hz">' + hz(card.hanzi, card.pinyin) + '</div><p class="q-sub">Say it out loud, then flip</p>';
      st.innerHTML = '<div class="flashcard" id="fc">' +
        '<div class="fc-face fc-front"><span class="tag">' + ({ char: 'Character', word: 'Word', phrase: 'Phrase', line: 'Sentence' }[card.type] || '') + '</span>' +
          front + '</div>' +
        '<div class="fc-face fc-back"><div class="fc-hz sm">' + hz(card.hanzi, card.pinyin) + '</div>' + py(card.pinyin, 'teach-py py-keep') +
          '<div class="teach-en">' + esc(card.meaning) + '</div>' + extra + playBtn(card.hanzi, 'xl') + '</div>' +
      '</div>';
      var fc = st.querySelector('#fc');
      function flip() {
        if (fc.classList.contains('flipped')) return;
        fc.classList.add('flipped');
        Speech.speak(card.hanzi);
        ctx.actions('<div class="rate-row">' +
          '<button class="btn rate again" data-g="0"><b>Again</b><small>&lt; 1 min</small></button>' +
          '<button class="btn rate good btn-primary" data-g="1"><b>Good</b><small>' + nextText(card.key, 1) + '</small></button>' +
          '<button class="btn rate easy" data-g="2"><b>Easy</b><small>' + nextText(card.key, 2) + '</small></button></div>');
        document.querySelectorAll('#p-actions .rate').forEach(function (b) {
          b.onclick = function () {
            var g = Number(b.dataset.g);
            Store.rate(card.key, g);
            Player.run.asked++; if (g > 0) Player.run.firstTry++;
            if (g === 0) { Player.run.steps.push(flash(card)); }
            ctx.advance();
          };
        });
      }
      fc.onclick = function (e) { if (!e.target.closest('[data-say]')) flip(); };
      ctx.actions('<button class="btn btn-primary btn-block" id="p-flip">Show answer</button>');
      document.getElementById('p-flip').onclick = flip;
    } };
  }
  function nextText(key, g) {
    var c = Store.card(key) || { box: 0 };
    var days = [0, 1, 3, 7, 14, 30, 75][Math.min(6, c.box + g)] * (g === 2 ? 1.3 : 1);
    days = Math.max(1, Math.round(days));
    return days === 1 ? '1 day' : days + ' days';
  }

  /* ------------------------------------------------------------------ */
  /* Public                                                               */
  /* ------------------------------------------------------------------ */
  window.Lesson = {
    start: function (id) {
      var l = C.lesson(id);
      if (!l) return;
      var b = buildLesson(l);
      Player.open(b.steps, {
        title: 'Lesson ' + l.order, lessonId: id, kind: 'lesson',
        onFinish: function (r) {
          var before = Store.allKeys().length;
          Store.addCards(b.keys);
          Store.completeLesson(id, r.stars);
          var added = Store.allKeys().length - before;
          var next = C.nextLesson();
          return { added: added, note: next ? 'Next up: <b>' + esc(next.title) + '</b>' : 'That was the last lesson. Keep reviewing to lock it all in.' };
        }
      });
    },

    review: function () {
      var due = Store.dueKeys().filter(function (k) { return C.card(k) && !(speakOn() && C.card(k).type === 'char'); }).slice(0, 20);
      if (!due.length) return A.toast('Nothing due right now');
      Player.open(A.shuffle(due).map(function (k) { return flash(C.card(k)); }), {
        title: 'Review', kind: 'review', finishTitle: 'Review done!',
        onFinish: function () {
          var left = Store.dueKeys().length;
          return { note: left ? left + ' more cards are due. Come back for another round.' : 'Your deck is clear for now.' };
        }
      });
    },

    practice: function (mode) {
      var pl = pools();
      var learned = Store.allKeys().map(function (k) { return C.card(k); }).filter(Boolean).filter(function (c) { return c.type !== 'line' || P.hanOnly(c.hanzi).length < 8; });
      var base = learned.length >= 6 ? learned : learned.concat(C.items('L09').vocab.concat(C.items('L10').vocab).map(function (w) { return C.card('w:' + w.hanzi); }));
      var steps = [];
      var titles = { tones: 'Tone trainer', listen: 'Listening', meaning: 'Meanings', write: 'Writing', speak: 'Speaking' };
      var sp = speakOn();
      if (sp) base = base.filter(function (c) { return c.type !== 'char'; });
      if (mode === 'tones') {
        A.shuffle(singleSyllables()).slice(0, 15).forEach(function (x) { steps.push(Q.tone(x)); });
      } else if (mode === 'listen') {
        A.shuffle(base).slice(0, 10).forEach(function (c, i) { steps.push((sp && i % 2 === 0 ? Q.hear : Q.listen)(c, c.type === 'char' ? pl.chars : base.length >= 8 ? base : pl.words)); });
      } else if (mode === 'meaning') {
        A.shuffle(base).slice(0, 10).forEach(function (c, i) { steps.push(i % 2 ? (sp ? Q.hear : Q.hanzi)(c, c.type === 'char' ? pl.chars : pl.words) : Q.meaning(c, c.type === 'char' ? pl.chars : pl.words)); });
      } else if (mode === 'speak') {
        A.shuffle(base).slice(0, 10).forEach(function (c) { steps.push(Q.say(c)); });
      } else if (mode === 'write') {
        var cs = C.data.Characters.filter(function (c) { return Store.card('c:' + c.char); });
        if (cs.length < 3) cs = C.items('L05').chars;
        A.shuffle(cs).slice(0, 5).forEach(function (c) { steps.push(Q.write(c)); });
      }
      Player.open(steps, { title: titles[mode], kind: 'practice', finishTitle: titles[mode] + ' done!' });
    }
  };
})();
