/* Ink Orchid Painting Generator — making-of page */
(() => {
  'use strict';
  const MK = window.MK || {};
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, attrs = {}, html) => {
    const e = document.createElement(tag);
    for (const k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'style') e.style.cssText = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    if (html != null) e.innerHTML = html;
    return e;
  };

  /* ------------------------------------------------------------------ data */
  // Gallery order (curated so formats and paper tones alternate). Ids are file stems without "nanhwa-".
  const ORDER = ['603184', '102', '252861', '243155', '279844', '418083', '499022', '294506', '111840', '302839', '46594', '467512',
    '336278', '185', '47024', '592346', '83993', '841273', '302123', '211432', '290107', '277912', '412622', '352395', '390147', '385218', '103', '68339',
    '301217', '492228', '214130', '863376', '87683'];
  const STRIP = ['102', '111840', '185', '603184', '294506', '243155', '467512', '277912', '83993'];
  const all = MK.gallery || [];
  const bySeed = s => all.find(g => g.id.split('-')[0] === s);
  const gallery = ORDER.map(bySeed).filter(Boolean).concat(all.filter(g => !ORDER.includes(g.id.split('-')[0])));
  const gsrc = (g, L) => `assets/gallery/${g.id}-${L}.webp`;

  // Ten styles: generator names come from the generator's own English UI (engine/i18n.js).
  const STYLES = [
    { r: 1, s: 897823, name: 'Neat, even arcs', ref: ['Joseon dynasty', 'Min Yeong-ik', 'Ink Orchid Album, leaf 9 (detail)', 'National Museum of Korea'] },
    { r: 2, s: 1, name: 'Long, sparse sweeps', ref: ['Ming dynasty', 'Ma Shouzhen', 'Orchid and Rock', 'The Metropolitan Museum of Art'] },
    { r: 3, s: 5, name: 'A few angular leaves', ref: ['1850s', 'Kim Jeong-hui', 'Buliseollando (Orchid of Non-duality)', 'National Museum of Korea'] },
    { r: 6, s: 4, name: 'Windswept band', ref: ['Joseon dynasty', 'Unknown artist', 'Ink Orchids', 'National Museum of Korea'] },
    { r: 4, s: 3, name: 'Dark, broad-leaf thicket', ref: ['Joseon dynasty', 'Jo Hui-ryong', 'Ink Orchids, leaf 3', 'National Museum of Korea'] },
    { r: 5, s: 1, name: 'Lush mass of pale leaves', ref: ['Joseon dynasty', 'Yi Ha-eung', 'Ink Orchids, ten-panel screen, panel 5', 'National Museum of Korea'] },
    { r: 9, s: 3, name: 'Bold wet ink', ref: ['Joseon dynasty', 'Heo Ryeon', 'Ink Orchids', 'National Museum of Korea'] },
    { r: 7, s: 392731, name: 'Tiers on cliffs and pillars', ref: ['Joseon, late 19th–early 20th century', 'Kim Eung-won', 'Orchids and Rocks', 'Los Angeles County Museum of Art'] },
    { r: 8, s: 4, name: 'Scattered small clumps', ref: ['Qing dynasty', 'Zheng Xie', 'Ink Orchids', 'Shanghai Museum'] },
    { r: 10, s: 767904, name: 'Quick, sparse brushwork', ref: ['1900–1914', 'Min Yeong-ik', 'Ink Orchid 墨蘭', 'Hwajeong Museum'] },
  ];
  const ROWS = [[0, 1, 2], [3], [4, 5, 6], [7, 8, 9]];

  const REFS = [
    ['Min Yeong-ik', 'Ink Orchid Album, leaf 9 (detail).', 'National Museum of Korea, Geonhui 3915 (KOGL Type 1).'],
    ['Ma Shouzhen', 'Orchid and Rock. Ming dynasty.', 'The Metropolitan Museum of Art, 48932 (public domain).', 'https://www.metmuseum.org/art/collection/search/48932'],
    ['Kim Jeong-hui', 'Buliseollando, 1850s.', 'National Museum of Korea, gift of Son Chang-keun.'],
    ['Jo Hui-ryong', 'Ink Orchids, leaf 3.', 'National Museum of Korea, Deoksu 3915 (KOGL Type 1).'],
    ['Yi Ha-eung', 'Ink Orchids, ten-panel screen, panel 5.', 'National Museum of Korea, Geonhui 3682 (KOGL Type 1).'],
    ['Unknown artist', 'Ink Orchids. Joseon dynasty.', 'National Museum of Korea, Bongwan 4409 (KOGL Type 1).'],
    ['Kim Eung-won', 'Orchids and Rocks.', 'Los Angeles County Museum of Art, M.2012.121.'],
    ['Zheng Xie', 'Ink Orchids, hanging scroll. Qing dynasty.', 'Shanghai Museum.', 'https://www.shanghaimuseum.net/mu/frontend/pg/m/article/id/CI00166256'],
    ['Heo Ryeon', 'Ink Orchids.', 'National Museum of Korea, Dongwon 2776 (KOGL Type 1).'],
    ['Min Yeong-ik', 'Ink Orchid 墨蘭. 1900–1914.', 'Hwajeong Museum, Seoul, via Google Arts & Culture.', 'https://artsandculture.google.com/asset/EwG5Gdzv5E8njA'],
  ];

  // Korean page (index.ko.html, <html lang="ko">): same data, Korean names and captions. Style names follow the generator's Korean UI.
  const KO = document.documentElement.lang === 'ko';
  if (KO) {
    const KS = {
      1: ['고르게 휜 단정한 포기', ['조선', '민영익(閔泳翊)', '묵란화첩 낱장 9 (부분)', '국립중앙박물관']],
      2: ['긴 호의 성근 포기', ['명', '마수진(馬守眞)', '난석도(蘭石圖)', '메트로폴리탄 미술관']],
      3: ['꺾인 잎 몇 가닥', ['1850년대', '김정희(金正喜)', '불이선란도(不二禪蘭圖)', '국립중앙박물관']],
      4: ['검고 넓은 잎 덤불', ['조선', '조희룡(趙熙龍)', '묵란도 낱장 3', '국립중앙박물관']],
      5: ['가는 담묵 잎의 무성한 덩이', ['조선', '이하응(李昰應)', '묵란도 10폭 병풍 중 제5폭', '국립중앙박물관']],
      6: ['바람에 쏠린 띠와 풀밭', ['조선', '작가 미상', '묵란도', '국립중앙박물관']],
      7: ['바위 기둥·절벽의 층층 포기', ['조선 말~20세기 초', '김응원(金應元)', '석란도(石蘭圖)', 'LA 카운티 미술관']],
      8: ['흩어진 작은 포기들', ['청', '정섭(鄭燮)', '묵란도', '상하이박물관']],
      9: ['젖은 먹의 굵고 대담한 붓', ['조선', '허련(許鍊)', '묵란도', '국립중앙박물관']],
      10: ['빠른 붓의 성긴 포기', ['1900~1914', '민영익(閔泳翊)', '묵란(墨蘭)', '화정박물관']],
    };
    STYLES.forEach(s => { [s.name, s.ref] = KS[s.r]; });
    const KR = [
      ['민영익', '묵란화첩 낱장 9 (부분).', '국립중앙박물관 건희3915 (공공누리 제1유형).'],
      ['마수진', '난석도. 명.', '메트로폴리탄 미술관 48932 (퍼블릭 도메인).'],
      ['김정희', '불이선란도, 1850년대.', '국립중앙박물관, 손창근 기증.'],
      ['조희룡', '묵란도 낱장 3.', '국립중앙박물관 덕수3915 (공공누리 제1유형).'],
      ['이하응', '묵란도 10폭 병풍 중 제5폭.', '국립중앙박물관 건희3682 (공공누리 제1유형).'],
      ['작가 미상', '묵란도. 조선.', '국립중앙박물관 본관4409 (공공누리 제1유형).'],
      ['김응원', '석란도.', 'LA 카운티 미술관(LACMA) M.2012.121.'],
      ['정섭', '묵란도 족자. 청.', '상하이박물관.'],
      ['허련', '묵란도.', '국립중앙박물관 동원2776 (공공누리 제1유형).'],
      ['민영익', '묵란(墨蘭). 1900~1914.', '화정박물관(서울), Google Arts & Culture.'],
    ];
    KR.forEach((k, i) => { REFS[i] = k.concat(REFS[i].slice(3)); });
  }
  const TX = KO ? {
    seg: { plan: '구도', rock: '바위', orchid: '난', closeup: '난, 가까이', text: '글씨', seal: '인장', wind: '바람' },
    play: '재생', pause: '일시 정지',
    pic: g => `그림, 시드 ${g.seed}`, open: (i, n) => `그림 ${i}/${n} 크게 보기`,
    styleAlt: s => `“${s.name}” 양식으로 생성한 그림`, refAlt: s => `레퍼런스: ${s.ref[1]}, ${s.ref[2]}`,
  } : {
    seg: { plan: 'Composition', rock: 'Rocks', orchid: 'Orchids', closeup: 'Orchids, close-up', text: 'Calligraphy', seal: 'Seal', wind: 'Wind' },
    play: 'Play', pause: 'Pause',
    pic: g => `Painting, seed ${g.seed}`, open: (i, n) => `Open painting ${i} of ${n}`,
    styleAlt: s => `Generated painting in the style “${s.name}”`, refAlt: s => `Reference: ${s.ref[1]}, ${s.ref[2]}`,
  };

  document.documentElement.classList.remove('no-js');

  /* ---------------------------------------------------------------- reveal */
  const revealIO = 'IntersectionObserver' in window && !reduce
    ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); revealIO.unobserve(e.target); } }),
      { rootMargin: '0px 0px -8% 0px', threshold: 0.06 })
    : null;
  const watchReveal = n => revealIO ? revealIO.observe(n) : n.classList.add('is-in');

  /* ------------------------------------------------------------------ hero */
  const hero = $('.hero-video');
  if (hero) {
    if (reduce) { hero.removeAttribute('autoplay'); hero.pause(); }
    else {
      const p = hero.play(); if (p) p.catch(() => {});
      new IntersectionObserver(([e]) => { e.isIntersecting ? hero.play().catch(() => {}) : hero.pause(); }).observe(hero);
    }
  }

  /* ----------------------------------------------------------------- strip */
  function initStrip(root) {
    const items = STRIP.map(bySeed).filter(Boolean);
    if (!items.length) return;
    const N = items.length, SETS = 3;
    const frag = document.createDocumentFragment();
    for (let k = 0; k < SETS; k++) items.forEach((g, i) => {
      const f = el('figure', { class: 'strip-item', 'data-i': i, style: `aspect-ratio:${g.w}/${g.h}` });
      if (k !== 1) f.setAttribute('aria-hidden', 'true');
      const img = el('img', {
        src: gsrc(g, 700), srcset: `${gsrc(g, 700)} ${g.tw}w, ${gsrc(g, 1400)} ${g.w}w`,
        sizes: `${Math.round(460 * g.w / g.h)}px`, width: g.tw, height: g.th, alt: k === 1 ? TX.pic(g) : '',
        draggable: 'false', decoding: 'async', loading: k === 1 && i < 4 ? 'eager' : 'lazy'
      });
      f.append(img); frag.append(f);
    });
    root.append(frag);
    const figs = $$('.strip-item', root);
    const center = f => f.offsetLeft + f.offsetWidth / 2;
    const setW = () => figs[N].offsetLeft - figs[0].offsetLeft;
    const nearest = x => {
      let best = 0, bd = Infinity;
      figs.forEach((f, i) => { const d = Math.abs(center(f) - x); if (d < bd) { bd = d; best = i; } });
      return best;
    };
    const go = (i, smooth) => root.scrollTo({ left: center(figs[i]) - root.clientWidth / 2, behavior: smooth ? 'smooth' : 'instant' });
    // start on the second painting of the middle set, so both sides are filled
    const start = () => go(N + 1, false);
    requestAnimationFrame(start);
    window.addEventListener('load', start, { once: true });

    // on phones the first painting fills the width, so nothing hints that the strip scrolls:
    // the first time it rises to the middle of the screen, slide it a little to the left and back, once
    if (matchMedia('(max-width: 680px)').matches && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => {
        if (!es.some(e => e.isIntersecting)) return;
        io.disconnect();
        setTimeout(() => {
          if (dragging) return;
          const base = root.scrollLeft, D = 56, T = 1100, t0 = performance.now();
          root.classList.add('is-drag');                               // no snapping while it moves
          const step = now => {
            const k = Math.min(1, (now - t0) / T);
            root.scrollLeft = base + D * Math.sin(Math.PI * k) * (1 - 0.15 * k);   // out and back
            if (k < 1 && !dragging) requestAnimationFrame(step);
            else { root.scrollLeft = base; root.classList.remove('is-drag'); }
          };
          requestAnimationFrame(step);
        }, 400);
      }, { rootMargin: '-42% 0px -42% 0px', threshold: 0 });   // only once it reaches the middle band of the screen
      io.observe(root);
    }

    // keep the loop endless: when we drift into the outer copies, jump by one set (invisible)
    const recenter = () => {
      if (dragging) return;
      const i = nearest(root.scrollLeft + root.clientWidth / 2);
      if (i < N) root.scrollLeft += setW();
      else if (i >= 2 * N) root.scrollLeft -= setW();
    };
    let st;
    if ('onscrollend' in window) root.addEventListener('scrollend', recenter);
    else root.addEventListener('scroll', () => { clearTimeout(st); st = setTimeout(recenter, 160); }, { passive: true });

    // mouse drag with a little momentum, then settle on the nearest painting
    let dragging = false, moved = 0, x0 = 0, s0 = 0, lastX = 0, lastT = 0, v = 0;
    root.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      dragging = true; moved = 0; x0 = lastX = e.clientX; s0 = root.scrollLeft; lastT = performance.now(); v = 0;
      root.classList.add('is-drag'); root.setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointermove', e => {
      if (!dragging) return;
      const now = performance.now(), dx = e.clientX - x0;
      moved = Math.max(moved, Math.abs(dx));
      root.scrollLeft = s0 - dx;
      const dt = Math.max(1, now - lastT);
      v = 0.8 * ((lastX - e.clientX) / dt) + 0.2 * v; lastX = e.clientX; lastT = now;
    });
    const end = e => {
      if (!dragging) return;
      dragging = false;
      try { root.releasePointerCapture(e.pointerId); } catch (_) {}
      setTimeout(() => { moved = 0; }, 0);   // the click that follows a drag is swallowed, later clicks are not
      const target = root.scrollLeft + root.clientWidth / 2 + v * 260;
      const i = nearest(target);
      go(i, true);
      const restore = () => { root.classList.remove('is-drag'); recenter(); };
      if ('onscrollend' in window) root.addEventListener('scrollend', restore, { once: true });
      else setTimeout(restore, 450);
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('click', e => {
      if (moved > 6) { e.preventDefault(); e.stopPropagation(); moved = 0; return; }
      const f = e.target.closest('.strip-item'); if (!f) return;
      const g = items[+f.dataset.i];
      openLightbox(gallery.indexOf(g));
    }, true);
    root.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      go(nearest(root.scrollLeft + root.clientWidth / 2) + (e.key === 'ArrowRight' ? 1 : -1), true);
    });
    let rw = innerWidth;
    window.addEventListener('resize', () => { if (Math.abs(innerWidth - rw) > 40) { rw = innerWidth; go(nearest(root.scrollLeft + root.clientWidth / 2), false); } });
  }

  /* ---------------------------------------------------------------- player */
  function initPlayer(root) {
    const P = MK.process; if (!P) return;
    const video = $('.pv', root), segsBox = $('[data-segs]', root), steps = $$('.step', root), pp = $('[data-pp]', root);
    const STEP_OF = { plan: 0, rock: 1, orchid: 2, closeup: 2, text: 3, seal: 4, wind: 5 };
    const NAMES = TX.seg;
    let fmt = 'wide', cur = P[fmt], segs = [], userPaused = false, visible = false, loaded = false, raf = 0, activeStep = -1;

    function buildSegs() {
      segsBox.innerHTML = '';
      const ch = cur.chapters;
      segs = ch.map((c, i) => {
        const t1 = i + 1 < ch.length ? ch[i + 1].t : cur.duration;
        const b = el('button', { type: 'button', class: 'seg' + (c.id === 'closeup' ? ' is-sub' : ''), style: `--d:${(t1 - c.t).toFixed(2)}`, 'aria-label': NAMES[c.id], title: NAMES[c.id] });
        b.append(el('i'));
        b.addEventListener('click', () => seek(c.t + 0.01, true));
        segsBox.append(b);
        return { b, t0: c.t, t1, step: STEP_OF[c.id] };
      });
    }
    function load() {
      if (loaded) return; loaded = true;
      video.preload = 'auto'; video.poster = cur.poster; video.src = cur.src;
    }
    function seek(t, play) {
      load();
      const doit = () => { video.currentTime = t; paint(); if (play) { userPaused = false; video.play().catch(() => {}); } };
      video.readyState >= 1 ? doit() : video.addEventListener('loadedmetadata', doit, { once: true });
    }
    function setStep(i) {
      if (i === activeStep) return; activeStep = i;
      steps.forEach((s, k) => { s.classList.toggle('is-active', k === i); $('.step-btn', s).setAttribute('aria-current', k === i ? 'step' : 'false'); });
    }
    function paint() {
      const t = video.currentTime || 0;
      let st = 0;
      segs.forEach(s => {
        const p = t <= s.t0 ? 0 : t >= s.t1 ? 1 : (t - s.t0) / (s.t1 - s.t0);
        s.b.style.setProperty('--p', p.toFixed(4));
        if (t >= s.t0 - 0.001) st = s.step;
      });
      setStep(st);
    }
    function tick() {
      // seamless ending: the file ends with the first frames of the wind clip again, so jump back to `loop`
      if (video.currentTime >= cur.duration - 0.045) video.currentTime = cur.loop;
      paint();
      raf = requestAnimationFrame(tick);
    }
    video.addEventListener('play', () => { root.classList.add('is-playing'); pp.setAttribute('aria-label', TX.pause); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); });
    video.addEventListener('pause', () => { root.classList.remove('is-playing'); pp.setAttribute('aria-label', TX.play); cancelAnimationFrame(raf); paint(); });
    video.addEventListener('ended', () => { video.currentTime = cur.loop; video.play().catch(() => {}); });
    video.addEventListener('seeked', paint);
    const toggle = () => {
      load();
      if (video.paused) { userPaused = false; video.play().catch(() => {}); }
      else { userPaused = true; video.pause(); }
    };
    pp.addEventListener('click', toggle);
    video.addEventListener('click', toggle);
    steps.forEach((s, k) => $('.step-btn', s).addEventListener('click', () => {
      const c = cur.chapters.find(c => STEP_OF[c.id] === k);
      seek(c.t + 0.01, true);
    }));
    $$('.fmt-btn', root).forEach(b => b.addEventListener('click', () => {
      const f = b.dataset.fmt; if (f === fmt) return;
      fmt = f; cur = P[fmt]; root.dataset.format = fmt;
      $$('.fmt-btn', root).forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      const wasPlaying = !video.paused || (!userPaused && visible && !reduce);
      buildSegs();
      loaded = false; load();
      seek(0, wasPlaying);   // switching Wide/Tall restarts the film from the beginning
    }));
    buildSegs(); setStep(0);
    video.poster = cur.poster;

    // load when near, play when in view (unless the reader paused it), pause when it leaves
    new IntersectionObserver(([e]) => { if (e.isIntersecting) load(); }, { rootMargin: '900px 0px' }).observe(root);
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !userPaused && !reduce) { load(); video.play().catch(() => {}); }
      else if (!visible && !video.paused) video.pause();
    }, { threshold: 0.45 }).observe($('.screen', root));
  }

  /* ----------------------------------------------------------------- poems */
  function initPoems() {
    const poems = $$('[data-poem]');
    poems.forEach(p => p.addEventListener('click', () => p.classList.toggle('is-marked')));
    if (reduce || !('IntersectionObserver' in window)) { poems.forEach(p => p.classList.add('is-marked')); return; }
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      const i = poems.indexOf(e.target);
      setTimeout(() => e.target.classList.add('is-marked'), 700 + i * 350);
      io.unobserve(e.target);
    }), { threshold: 0.55 });
    poems.forEach(p => io.observe(p));
  }

  /* ---------------------------------------------------------------- styles */
  function initStyles(root) {
    const sz = MK.img || {};
    const ratio = k => sz[k] ? sz[k][0] / sz[k][1] : 0.42;
    ROWS.forEach(row => {
      const r = el('div', { class: 'srow' });
      row.forEach(i => {
        const s = STYLES[i], gk = `style_R${s.r}_s${s.s}`, rk = `ref_R${s.r}`;
        const rg = ratio(gk), rr = ratio(rk);
        const f = el('figure', { class: 'style reveal', style: `--r:${(rg + rr).toFixed(4)}` });
        const pr = el('div', { class: 'pair-row' });
        pr.append(
          el('div', { class: 'pr', style: `--r:${rg.toFixed(4)}` }, `<img src="assets/img/${gk}.webp" width="${sz[gk][0]}" height="${sz[gk][1]}" loading="lazy" alt="${TX.styleAlt(s)}">`),
          el('div', { class: 'pr', style: `--r:${rr.toFixed(4)}` }, `<img src="assets/img/${rk}.webp" width="${sz[rk][0]}" height="${sz[rk][1]}" loading="lazy" alt="${TX.refAlt(s)}">`)
        );
        const cap = el('figcaption');
        cap.append(el('p', { class: 'style-name' }, s.name),
          el('p', { class: 'style-ref' }, `${s.ref[0]} · <em>${s.ref[1]}</em> · ${s.ref[2]} · ${s.ref[3]}`));
        f.append(pr, cap); r.append(f); watchReveal(f);
      });
      root.append(r);
    });
    // equal heights inside each row: H = free width / sum of aspect ratios, capped so one wide pair never towers
    const num = (e, k) => parseFloat(e.style.getPropertyValue(k));
    const fit = () => {
      $$('.srow', root).forEach(r => {
        const figs = $$('.style', r), cs = getComputedStyle(r), col = cs.flexDirection === 'column';
        const gapO = parseFloat(cs.columnGap) || 0;
        const gapI = parseFloat(getComputedStyle($('.pair-row', figs[0])).columnGap) || 0;
        const W = r.clientWidth;
        const set = (f, H) => { $$('.pr', f).forEach(pr => { pr.style.flex = 'none'; pr.style.width = (H * num(pr, '--r')).toFixed(1) + 'px'; }); f.style.width = (H * num(f, '--r') + gapI + 1).toFixed(1) + 'px'; };
        if (col) { figs.forEach(f => { set(f, Math.min(560, (W - gapI) / num(f, '--r'))); f.style.flex = 'none'; }); return; }
        const R = figs.reduce((a, f) => a + num(f, '--r'), 0);
        const H = Math.min(440, (W - gapO * (figs.length - 1) - gapI * figs.length - 2) / R);
        figs.forEach(f => { set(f, H); f.style.flex = 'none'; });
      });
    };
    fit(); window.addEventListener('resize', fit);
  }

  function initRefs(root) {
    REFS.forEach(([who, what, where, url]) => {
      const li = el('li');
      li.innerHTML = `<b>${who}</b>, ${what} ${url ? `<a href="${url}" rel="noopener">${where}</a>` : where}`;
      root.append(li);
    });
  }

  /* --------------------------------------------------------------- gallery */
  function initMasonry(root) {
    const figs = gallery.map((g, i) => {
      const f = el('figure', { class: 'mitem', tabindex: '0', role: 'button', 'aria-label': TX.open(i + 1, gallery.length), style: `aspect-ratio:${g.w}/${g.h}` });
      const img = el('img', {
        src: gsrc(g, 700), srcset: `${gsrc(g, 700)} ${g.tw}w, ${gsrc(g, 1400)} ${g.w}w`,
        sizes: '(min-width: 1100px) 400px, (min-width: 640px) 46vw, 50vw', width: g.tw, height: g.th,
        loading: 'lazy', decoding: 'async', alt: TX.pic(g)
      });
      const done = () => img.classList.add('is-loaded');
      img.complete ? done() : img.addEventListener('load', done, { once: true });
      f.append(img);
      f.addEventListener('click', () => openLightbox(i));
      f.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLightbox(i); } });
      return f;
    });
    // justified rows: every row shares one height, so a tall scroll stands narrow beside wide ones
    // and no painting is cropped. Rows fill the width; the last row keeps the target height.
    let lastW = 0;
    const layout = () => {
      const W = root.clientWidth;
      if (!W || Math.abs(W - lastW) < 2) return; lastW = W;
      const gap = parseFloat(getComputedStyle(root).columnGap) || 12;
      const T = W >= 1000 ? 330 : W >= 640 ? 250 : 190;          // target row height
      root.innerHTML = '';
      let row = [], sum = 0;
      const flush = last => {
        if (!row.length) return;
        const free = W - gap * (row.length - 1);
        const H = last ? Math.min(T, free / sum) : free / sum;
        const r = el('div', { class: 'jrow' + (last ? ' is-last' : '') });
        row.forEach(i => {
          const g = gallery[i], f = figs[i];
          f.style.width = (H * g.w / g.h).toFixed(2) + 'px'; f.style.height = H.toFixed(2) + 'px';
          r.append(f);
        });
        root.append(r); row = []; sum = 0;
      };
      // close a row where its height lands nearest the target (with or without the painting that overflows it)
      gallery.forEach((g, i) => {
        const a = g.w / g.h;
        if (row.length && (sum + a) * T + gap * row.length >= W) {
          const hIn = (W - gap * row.length) / (sum + a), hOut = (W - gap * (row.length - 1)) / sum;
          if (Math.abs(hOut - T) < Math.abs(hIn - T)) { flush(false); row.push(i); sum = a; return; }
          row.push(i); sum += a; flush(false); return;
        }
        row.push(i); sum += a;
      });
      flush(true);
    };
    layout();
    window.addEventListener('resize', layout);
  }

  /* -------------------------------------------------------------- lightbox */
  const lb = $('[data-lb]'), lbImg = $('.lb-img'), lbCount = $('[data-lb-count]');
  let lbI = 0, lastFocus = null;
  function showLb(i, animate) {
    lbI = (i + gallery.length) % gallery.length;
    const g = gallery[lbI];
    const set = () => {
      lbImg.src = gsrc(g, 1400); lbImg.width = g.w; lbImg.height = g.h; lbImg.alt = TX.pic(g);
      lbCount.textContent = `${lbI + 1} / ${gallery.length}`;
      const done = () => lbImg.classList.remove('is-swap');
      lbImg.complete ? done() : lbImg.addEventListener('load', done, { once: true });
      [1, -1].forEach(d => { const n = gallery[(lbI + d + gallery.length) % gallery.length]; new Image().src = gsrc(n, 1400); });
    };
    if (animate) { lbImg.classList.add('is-swap'); setTimeout(set, 180); } else set();
  }
  function openLightbox(i) {
    if (i < 0) return;
    lastFocus = document.activeElement;
    lb.hidden = false; document.body.style.overflow = 'hidden';
    showLb(i, false);
    requestAnimationFrame(() => lb.classList.add('is-open'));
    $('[data-lb-close]').focus({ preventScroll: true });
  }
  function closeLightbox() {
    lb.classList.remove('is-open'); document.body.style.overflow = '';
    setTimeout(() => { lb.hidden = true; }, 300);
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }
  if (lb) {
    $('[data-lb-close]').addEventListener('click', closeLightbox);
    $('[data-lb-prev]').addEventListener('click', () => showLb(lbI - 1, true));
    $('[data-lb-next]').addEventListener('click', () => showLb(lbI + 1, true));
    lb.addEventListener('click', e => { if (e.target === lb || e.target.classList.contains('lb-fig')) closeLightbox(); });
    document.addEventListener('keydown', e => {
      if (lb.hidden) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowRight') showLb(lbI + 1, true);
      else if (e.key === 'ArrowLeft') showLb(lbI - 1, true);
      else if (e.key === 'Tab') {   // keep focus inside
        const f = $$('button', lb).filter(b => b.offsetParent);
        const i = f.indexOf(document.activeElement);
        e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    });
    let tx = 0, ty = 0;
    lb.addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
    lb.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) showLb(lbI + (dx < 0 ? 1 : -1), true);
      else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) closeLightbox();
    }, { passive: true });
  }

  /* ------------------------------------------------------------------ boot */
  const strip = $('[data-strip]'); if (strip) initStrip(strip);
  const player = $('[data-player]'); if (player) initPlayer(player);
  const styles = $('[data-styles]'); if (styles) initStyles(styles);
  const refs = $('[data-refs]'); if (refs) initRefs(refs);
  const mas = $('[data-masonry]'); if (mas) initMasonry(mas);
  initPoems();
  $$('.reveal').forEach(watchReveal);
})();
