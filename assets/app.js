/* =====================================================================
   app.js — 화면 배선 · 상태 · 저장 · 내보내기
   ===================================================================== */
(function (CS) {
  'use strict';

  const Store = CS.Store;
  const Engine = CS.Engine;
  const Render = CS.Render;
  const Scrape = CS.Scrape;
  const AI = CS.AI;

  const S = {
    brands: [],
    brandId: null,
    bank: {},          // 브랜드별 작업 슬라이드 캐시 (세션 내)
    slides: [],
    idx: 0,
    pool: [],
    vision: null,
    scale: 1,
    busy: false,
  };

  const $ = id => document.getElementById(id);
  const isMobile = () => window.matchMedia('(max-width: 1023px)').matches;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const activeBrand = () => S.brands.find(b => b.id === S.brandId) || S.brands[0];

  /* ------------------------------------------------------------------
     토스트 · 모달
     ------------------------------------------------------------------ */
  let toastTimer = null;
  function toast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2400);
  }

  function openModal(opts) {
    return new Promise(resolve => {
      const root = $('modal-root');
      const buttons = opts.buttons || [{ label: '확인', value: true, kind: 'primary' }];
      root.innerHTML = ''
        + '<div class="backdrop" data-close="1"></div>'
        + '<div class="sheet" role="dialog" aria-modal="true">'
        + '<h3>' + (opts.title || '') + '</h3>'
        + (opts.html || (opts.message ? '<p>' + opts.message + '</p>' : ''))
        + (opts.input ? '<input id="__modal_input" type="text" value="' + (opts.input.value || '').replace(/"/g, '&quot;') + '" placeholder="' + (opts.input.placeholder || '') + '" />' : '')
        + '<div class="acts">' + buttons.map((b, i) => '<button class="btn ' + (b.kind || '') + '" data-i="' + i + '">' + b.label + '</button>').join('') + '</div>'
        + '</div>';

      root.classList.add('open');
      const inputEl = $('__modal_input');
      if (inputEl) setTimeout(() => { inputEl.focus(); inputEl.select(); }, 60);
      if (typeof opts.onReady === 'function') opts.onReady(root);

      function close(value) {
        root.classList.remove('open');
        root.innerHTML = '';
        resolve(value);
      }
      root.querySelector('.backdrop').addEventListener('click', () => close(null));
      root.querySelectorAll('.acts .btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const spec = buttons[Number(btn.dataset.i)];
          if (inputEl) close({ action: spec.value, text: inputEl.value.trim() });
          else close(spec.value);
        });
      });
      if (inputEl) {
        inputEl.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            const spec = buttons[0];
            close({ action: spec.value, text: inputEl.value.trim() });
          }
        });
      }
    });
  }

  function confirmDialog(title, message, okLabel, danger) {
    return openModal({
      title: title,
      message: message,
      buttons: [
        { label: '취소', value: false, kind: 'ghost' },
        { label: okLabel || '확인', value: true, kind: danger ? 'danger' : 'primary' },
      ],
    }).then(v => v === true);
  }

  /* ------------------------------------------------------------------
     화면 전환
     ------------------------------------------------------------------ */
  function setView(name) {
    document.body.dataset.view = name;
    ['studio', 'templates', 'brands'].forEach(v => {
      $('view-' + v).classList.toggle('hidden', v !== name);
    });
    document.querySelectorAll('[data-view-btn]').forEach(b => {
      b.classList.toggle('on', b.dataset.viewBtn === name);
    });
    if (name === 'templates') renderTemplates();
    if (name === 'brands') { renderBrandList(); fillBrandForm(S.brandId); }
    if (name === 'studio') requestAnimationFrame(fitCanvas);
  }

  function setPanel(name) {
    document.body.dataset.panel = name;
    document.querySelectorAll('[data-panel-btn]').forEach(b => {
      b.classList.toggle('on', b.dataset.panelBtn === name);
    });
    if (name === 'canvas') requestAnimationFrame(fitCanvas);
  }

  /* ------------------------------------------------------------------
     캔버스 크기 맞춤 (모바일 390px 대응)
     ------------------------------------------------------------------ */
  function fitCanvas() {
    const stage = $('canvas-stage');
    if (!stage) return;
    const availW = Math.max(120, stage.clientWidth - 24);
    const availH = Math.max(120, stage.clientHeight - 46);
    const s = Math.min(1, availW / 432, availH / 540);
    S.scale = s;
    const scaler = $('canvas-scale');
    scaler.style.transform = 'scale(' + s + ')';
    $('canvas-fit').style.width = Math.round(432 * s) + 'px';
    $('canvas-fit').style.height = Math.round(540 * s) + 'px';
  }

  /* 카드 밖으로 글이 넘치면 본문(그다음 제목) 글자를 줄여서 레이아웃을 지킨다 */
  function fitCardText() {
    const sl = document.querySelector('#canvas-mount .sl');
    if (!sl) return;
    const body = sl.querySelector('.sl-body');
    const title = sl.querySelector('.sl-title');
    const overflow = () => sl.scrollHeight > sl.clientHeight + 1;
    let guard = 0;
    while (overflow() && body && guard++ < 14) {
      const cur = parseFloat(getComputedStyle(body).fontSize) || 14;
      if (cur <= 11) break;
      body.style.fontSize = (cur - 0.5) + 'px';
    }
    guard = 0;
    while (overflow() && title && guard++ < 8) {
      const cur = parseFloat(getComputedStyle(title).fontSize) || 27;
      if (cur <= 20) break;
      title.style.fontSize = (cur - 1) + 'px';
    }
  }

  /* ------------------------------------------------------------------
     렌더
     ------------------------------------------------------------------ */
  function emptyStateHTML() {
    return ''
      + '<div class="empty-canvas">'
      + '<div class="ec-ico">🔗</div>'
      + '<h3>블로그 링크를 넣으면<br/>카드뉴스가 자동으로 만들어집니다</h3>'
      + '<p>위 칸에 네이버 블로그 주소를 붙여넣고 <b>[생성]</b>을 누르세요.<br/>본문을 장마다 나누고, 포스팅 사진을 배경으로 자동 배정합니다.</p>'
      + '<div class="ec-acts">'
      + '<button class="btn primary" data-empty-action="url">블로그 링크 넣기</button>'
      + '<button class="btn ghost tiny" data-empty-action="sample">샘플로 먼저 보기</button>'
      + '</div></div>';
  }

  function render() {
    const brand = activeBrand();
    if (!brand) return;
    const mount = $('canvas-mount');
    document.body.classList.toggle('no-slides', !S.slides.length);
    if (!S.slides.length) {
      mount.innerHTML = emptyStateHTML();
      renderStrip();
      renderQuick();
      fitCanvas();
      return;
    }
    S.idx = clamp(S.idx, 0, S.slides.length - 1);
    mount.innerHTML = Render.buildSlideHTML(S.slides[S.idx], brand, S.idx, S.slides.length);
    attachDrag();
    fitCardText();
    renderStrip();
    renderQuick();
    fitCanvas();
  }

  function renderStrip() {
    const strip = $('slide-strip');
    strip.innerHTML = '';
    S.slides.forEach((s, i) => {
      const b = document.createElement('button');
      b.className = 'thumb' + (i === S.idx ? ' on' : '');
      b.dataset.i = String(i);
      const head = document.createElement('div');
      head.className = 'n';
      head.innerHTML = '<span>' + String(i + 1).padStart(2, '0') + '</span><span>' + (s.image_url ? '📷' : '📝') + '</span>';
      const t = document.createElement('div');
      t.className = 't';
      t.textContent = s.title || '(빈 제목)';
      b.appendChild(head);
      b.appendChild(t);
      b.addEventListener('click', () => selectSlide(i));
      strip.appendChild(b);
    });
    const on = strip.querySelector('.thumb.on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function selectSlide(i) {
    S.idx = i;
    syncInspector();
    render();
    persistSoon();
  }

  /* ------------------------------------------------------------------
     캔버스 퀵 에디터 (사진 교체 + 글 수정)
     ------------------------------------------------------------------ */
  function renderQuick() {
    const box = $('qe-photos');
    if (!box) return;
    const s = S.slides[S.idx];
    const cur = s ? s.image_url : '';
    let html = '<label class="ph add" title="내 사진 추가">+<input id="file-quick-strip" type="file" accept="image/*" multiple hidden /></label>';
    if (!S.pool.length) {
      html += '<div class="empty-qe">포스팅에서 긁어온 사진이 여기에 뜨고,<br/>사진을 누르면 이 장 배경으로 바로 바뀝니다.</div>';
    } else {
      html += S.pool.map((src, i) => '<button class="ph' + (cur === src ? ' sel' : '') + '" data-qi="' + i + '" title="이 사진을 이 장 배경으로"><img src="' + src + '" alt="사진 ' + (i + 1) + '"/></button>').join('');
      html += '<button class="ph none' + (cur ? '' : ' sel') + '" data-qi="none" title="사진 없이 단색 배경"><span>사진<br/>없음</span></button>';
    }
    box.innerHTML = html;

    $('qe-page').textContent = S.slides.length
      ? String(S.idx + 1).padStart(2, '0') + ' / ' + String(S.slides.length).padStart(2, '0')
      : '—';
    const tEl = $('qe-title');
    const bEl = $('qe-body');
    if (document.activeElement !== tEl) tEl.value = s ? (s.title || '') : '';
    if (document.activeElement !== bEl) bEl.value = s ? (s.body || '') : '';
    tEl.disabled = !s;
    bEl.disabled = !s;
  }

  function setQuickTab(name) {
    document.querySelectorAll('[data-qe]').forEach(b => b.classList.toggle('on', b.dataset.qe === name));
    $('qe-pane-photo').classList.toggle('hidden', name !== 'photo');
    $('qe-pane-text').classList.toggle('hidden', name !== 'text');
  }

  function syncInspector() {
    const s = S.slides[S.idx];
    if (!s) { $('inspector-page-badge').textContent = '—'; return; }
    const d = Engine.ensureSlideDesign(s, activeBrand());

    $('inspector-page-badge').textContent = String(S.idx + 1).padStart(2, '0') + ' / ' + String(S.slides.length).padStart(2, '0');
    $('ed-badge') && ($('ed-badge').value = s.badge || '');
    $('ed-stat').value = s.highlight_stat || '';
    const frEl = $('ed-footer-right');
    if (frEl) frEl.value = d.footer_right_text == null ? '' : d.footer_right_text;
    $('ed-title') && (document.activeElement !== $('ed-title') && ($('ed-title').value = s.title || ''));
    $('ed-body') && (document.activeElement !== $('ed-body') && ($('ed-body').value = s.body || ''));

    $('ed-overlay').value = s.overlay_opacity == null ? 0.72 : s.overlay_opacity;
    $('val-overlay').textContent = Math.round((s.overlay_opacity == null ? 0.72 : s.overlay_opacity) * 100);
    $('ed-tsize').value = s.title_size || 30;
    $('val-tsize').textContent = s.title_size || 30;
    $('ed-bsize').value = s.body_size || 14;
    $('val-bsize').textContent = s.body_size || 14;
    $('ed-padding').value = d.padding || 36;
    $('val-padding').textContent = d.padding || 36;

    $('ed-title-font').value = d.title_font;
    $('ed-body-font').value = d.body_font;
    $('ed-title-color').value = Render.hex6(d.title_color);
    $('ed-body-color').value = Render.hex6(d.body_color);
    $('ed-accent-color').value = Render.hex6(d.accent_color);
    $('ed-bg-color').value = Render.hex6(d.bg_color);

    ['pill', 'plain', 'hidden'].forEach(st => {
      const el = $('btn-badge-' + st);
      if (el) el.classList.toggle('on', d.badge_style === st);
    });
    const setTog = (id, on) => {
      const el = $(id);
      if (!el) return;
      el.textContent = on ? '표시 중' : '숨김';
      el.classList.toggle('on', !!on);
    };
    setTog('btn-toggle-page', d.show_page_num);
    setTog('btn-toggle-bar', d.show_accent_bar);
    setTog('btn-toggle-footer', d.show_footer);

    ['left', 'center', 'right'].forEach(al => {
      const el = $('align-' + al);
      if (el) el.classList.toggle('on', d.text_align === al);
    });
    ['photo_full', 'photo_split', 'solid'].forEach(m => {
      const el = $('mode-' + m);
      if (el) el.classList.toggle('on', s.bg_mode === m);
    });

    $('live-preset-switch').value = activeBrand().preset_style;
  }

  function updateSlideField(key, val) {
    const s = S.slides[S.idx];
    if (!s) return;
    s[key] = val;
    if (key === 'bg_mode') {
      const d = Engine.ensureSlideDesign(s, activeBrand());
      const c = Engine.autoTextColors(activeBrand(), s);
      d.title_color = c.title;
      d.body_color = c.body;
      syncInspector();
    }
    if (key === 'overlay_opacity') $('val-overlay').textContent = Math.round(val * 100);
    if (key === 'title_size') $('val-tsize').textContent = val;
    if (key === 'body_size') $('val-bsize').textContent = val;
    render();
    persistSoon();
  }

  function updateDesign(key, val) {
    const s = S.slides[S.idx];
    if (!s) return;
    Engine.ensureSlideDesign(s, activeBrand())[key] = val;
    syncInspector();
    render();
    persistSoon();
  }

  function toggleBoolDesign(key) {
    const s = S.slides[S.idx];
    if (!s) return;
    const d = Engine.ensureSlideDesign(s, activeBrand());
    d[key] = !d[key];
    syncInspector();
    render();
    persistSoon();
  }

  /* ------------------------------------------------------------------
     드래그 (마우스 + 터치)
     ------------------------------------------------------------------ */
  function attachDrag() {
    const block = document.querySelector('#canvas-mount .sl-drag');
    if (!block) return;
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0, pid = null;

    block.addEventListener('pointerdown', e => {
      if (e.button != null && e.button !== 0) return;
      const s = S.slides[S.idx];
      if (!s) return;
      dragging = true;
      pid = e.pointerId;
      sx = e.clientX; sy = e.clientY;
      ox = s.pos_x || 0; oy = s.pos_y || 0;
      try { block.setPointerCapture(pid); } catch (err) { /* noop */ }
      e.preventDefault();
    });

    block.addEventListener('pointermove', e => {
      if (!dragging) return;
      const s = S.slides[S.idx];
      if (!s) return;
      const dx = (e.clientX - sx) / (S.scale || 1);
      const dy = (e.clientY - sy) / (S.scale || 1);
      s.pos_x = Math.round(ox + dx);
      s.pos_y = Math.round(oy + dy);
      block.style.transform = 'translate(' + s.pos_x + 'px, ' + s.pos_y + 'px)';
      block.style.textAlign = Engine.ensureSlideDesign(s, activeBrand()).text_align;
      e.preventDefault();
    });

    const end = () => {
      if (!dragging) return;
      dragging = false;
      persistSoon();
    };
    block.addEventListener('pointerup', end);
    block.addEventListener('pointercancel', end);
    block.addEventListener('lostpointercapture', end);
  }

  /* ------------------------------------------------------------------
     브랜드
     ------------------------------------------------------------------ */
  function buildPresetOptions() {
    const opts = Store.PRESETS.map(p => '<option value="' + p.id + '">' + p.label + '</option>').join('');
    $('live-preset-switch').innerHTML = opts;
    $('f-preset').innerHTML = opts;
  }

  function refreshBrandSelect() {
    const sel = $('studio-brand-select');
    sel.innerHTML = S.brands.map(b => '<option value="' + b.id + '">[' + b.category + '] ' + b.name + '</option>').join('');
    sel.value = String(S.brandId);
    updateBrandChip();
  }

  function updateBrandChip() {
    const b = activeBrand();
    if (!b) return;
    $('brand-chip').innerHTML = ''
      + '<i style="background:' + b.primary_color + '"></i>'
      + '<i style="background:' + b.accent_color + '"></i>'
      + '<i style="background:' + b.secondary_color + '"></i>'
      + '<code>' + b.preset_style + '</code>';
  }

  function onStudioBrandChange() {
    const id = Number($('studio-brand-select').value);
    if (id === S.brandId) return;
    S.bank[S.brandId] = { slides: S.slides, idx: S.idx };
    S.brandId = id;
    const brand = activeBrand();
    const saved = S.bank[id];
    if (saved) {
      S.slides = saved.slides;
      S.idx = saved.idx;
    }
    /* 저장된 작업이 없으면 지금 카드를 새 브랜드 디자인으로 다시 그린다 (샘플 카드로 되돌리지 않음) */
    S.slides.forEach(sl => Engine.ensureSlideDesign(sl, brand));
    $('slide-count-input').value = brand.default_slides || 7;
    updateBrandChip();
    syncInspector();
    render();
    renderPool();
    persistSoon();
  }

  function changeActivePreset(preset) {
    const brand = activeBrand();
    if (!brand) return;
    brand.preset_style = preset;
    brand.updated_at = new Date().toISOString();
    Store.saveBrands(S.brands);
    render();
    syncInspector();
    persistSoon();
  }

  /* ------------------------------------------------------------------
     사진
     ------------------------------------------------------------------ */
  function fileToImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
      reader.readAsDataURL(file);
    });
  }

  function resizedDataURL(img, maxSide, quality) {
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    const ratio = Math.min(1, (maxSide || 1400) / Math.max(w, h));
    w = Math.max(1, Math.round(w * ratio));
    h = Math.max(1, Math.round(h * ratio));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return cv.toDataURL('image/jpeg', quality || 0.86);
  }

  async function addPhotoFiles(files, applyToSlide) {
    if (!files || !files.length) return;
    let last = null;
    for (let i = 0; i < files.length; i++) {
      try {
        const img = await fileToImage(files[i]);
        const dataUrl = resizedDataURL(img, 1400, 0.86);
        if (S.pool.indexOf(dataUrl) === -1) S.pool.unshift(dataUrl);
        last = dataUrl;
      } catch (e) {
        toast(e.message || '사진을 추가하지 못했습니다.');
      }
    }
    if (S.pool.length > 18) S.pool = S.pool.slice(0, 18);
    renderPool();
    renderQuick();
    if (last && applyToSlide) applyPhotoToCurrentSlide(last);
    persistSoon();
  }

  function renderPool() {
    const box = $('photo-pool');
    if (!S.pool.length) {
      box.innerHTML = '<div class="empty">사진을 추가하면 여기에 쌓입니다.<br/>탭하면 현재 장 배경으로 적용돼요.</div>';
      return;
    }
    box.innerHTML = S.pool.map((src, i) => {
      const cur = S.slides[S.idx] && S.slides[S.idx].image_url === src ? ' sel' : '';
      return '<button class="ph' + cur + '" data-i="' + i + '" title="현재 장에 적용"><img src="' + src + '" alt="사진 ' + (i + 1) + '"/></button>';
    }).join('');
  }

  function applyPhotoToCurrentSlide(src) {
    const s = S.slides[S.idx];
    if (!s) return;
    s.image_url = src;
    if (s.bg_mode === 'solid') s.bg_mode = 'photo_full';
    const d = Engine.ensureSlideDesign(s, activeBrand());
    const c = Engine.autoTextColors(activeBrand(), s);
    d.title_color = c.title;
    d.body_color = c.body;
    syncInspector();
    render();
    renderPool();
    persistSoon();
    toast('현재 장에 사진을 적용했어요.');
  }

  /* ------------------------------------------------------------------
     생성
     ------------------------------------------------------------------ */
  function setEngineBadge(text, kind) {
    const el = $('engine-badge');
    const full = text || '';
    let short = full;
    if (/Gemini/i.test(full)) short = 'Gemini ✦';
    else if (/로컬/.test(full)) short = '로컬 엔진';
    else if (full.length > 15) short = full.slice(0, 14) + '…';
    el.textContent = short;
    el.title = full;
    el.classList.remove('live', 'local');
    if (kind) el.classList.add(kind);
  }

  function setBusy(on, label) {
    S.busy = on;
    const btn = $('btn-generate');
    btn.disabled = on;
    btn.textContent = on ? (label || '작업 중…') : '카드뉴스 만들기';
    const qb = $('btn-quick-generate');
    if (qb) { qb.disabled = on; qb.textContent = on ? '만드는 중…' : '카드뉴스 만들기'; }
  }

  function readUrl(via) {
    const a = $('blog-url-input');
    const b = $('quick-url-input');
    const v1 = a ? a.value.trim() : '';
    const v2 = b ? b.value.trim() : '';
    return via === 'quick' ? (v2 || v1) : (v1 || v2);
  }

  function writeUrl(url) {
    if (!url) return;
    if ($('blog-url-input')) $('blog-url-input').value = url;
    if ($('quick-url-input')) $('quick-url-input').value = url;
  }

  async function generate(kind, via) {
    if (S.busy) return;
    const brand = activeBrand();
    const count = clamp(parseInt($('slide-count-input').value, 10) || brand.default_slides || 7, 5, 10);
    let scraped = null;

    try {
      if (kind === 'url') {
        const url = readUrl(via);
        if (!url) {
          toast('블로그 주소를 입력해 주세요.');
          if (via === 'quick') $('quick-url-input').focus();
          else if (isMobile()) { setPanel('source'); setTimeout(() => $('blog-url-input').focus(), 140); }
          else $('blog-url-input').focus();
          return;
        }
        writeUrl(url);
        setBusy(true, '추출 중…');
        setEngineBadge('본문 불러오는 중…');
        scraped = await Scrape.scrapeFromUrl(url, msg => setEngineBadge(msg));
      } else if (kind === 'text') {
        scraped = Scrape.parsePlainText($('manual-title').value, $('manual-body').value);
        if (!scraped.paragraphs.length) {
          toast('14자 이상 문단을 붙여넣어 주세요.');
          return;
        }
        setBusy(true, '구성 중…');
      } else {
        const art = Engine.SAMPLE_ARTICLES[brand.preset_style] || Engine.SAMPLE_ARTICLES.TRAVEL_EDITORIAL;
        scraped = { title: art.title, paragraphs: art.paragraphs.slice(), images: [], source: '샘플 원문' };
        setBusy(true, '구성 중…');
      }

      setEngineBadge('카드뉴스 기획 중…');
      const res = await AI.generatePlan(brand, scraped, count, Store.getKey(), msg => setEngineBadge(msg));

      const slides = res.slides.map(sl => Engine.baseSlide(sl));
      slides.forEach(sl => Engine.ensureSlideDesign(sl, brand));
      S.slides = slides;
      S.idx = 0;

      // 사진 수집
      (scraped.images || []).slice().reverse().forEach(src => {
        if (src && S.pool.indexOf(src) === -1) S.pool.unshift(src);
      });
      if (S.pool.length > 18) S.pool = S.pool.slice(0, 18);

      setEngineBadge(res.source, res.engine === 'gemini' ? 'live' : 'local');
      syncInspector();
      render();
      renderPool();
      refreshQuota();
      persistSoon();
      if (isMobile()) setPanel('canvas');
      toast(res.engine === 'gemini'
        ? count + '장 카드뉴스를 만들었어요 (Gemini)'
        : count + '장 카드뉴스를 만들었어요 (로컬 엔진)');
      if (res.error) console.warn('[generate]', res.error);
    } catch (err) {
      console.error(err);
      setEngineBadge('실패', 'local');
      const msg = err && err.message ? err.message : '알 수 없는 오류';
      openModal({
        title: '본문을 불러오지 못했어요',
        html: '<p>' + Render.esc(msg) + '</p><p style="margin-top:8px">URL 추출이 막히면 <b>[원문 붙여넣기]</b> 탭에 글 본문을 그대로 붙여넣고 다시 만들어 주세요. 사진은 [내 사진]으로 따로 넣을 수 있습니다.</p>',
        buttons: [
          { label: '닫기', value: false, kind: 'ghost' },
          { label: '원문 붙여넣기로 이동', value: true, kind: 'primary' },
        ],
      }).then(go => { if (go) { switchSourceMode('text'); if (isMobile()) setPanel('source'); } });
    } finally {
      setBusy(false);
    }
  }

  function switchSourceMode(mode) {
    document.querySelectorAll('#src-mode button').forEach(b => b.classList.toggle('on', b.dataset.src === mode));
    $('src-url').classList.toggle('hidden', mode !== 'url');
    $('src-text').classList.toggle('hidden', mode !== 'text');
    $('src-hint').textContent = mode === 'url'
      ? 'URL 추출이 막히면 [원문 붙여넣기] 탭에 본문을 넣으면 바로 만들 수 있습니다.'
      : '줄바꿈으로 문단이 나뉩니다. 14자 이상 문장만 카드로 쓰입니다.';
  }

  /* ------------------------------------------------------------------
     PNG 내보내기
     ------------------------------------------------------------------ */
  function waitForImages(root) {
    const imgs = Array.prototype.slice.call(root.querySelectorAll('img'));
    return Promise.all(imgs.map(img => {
      if (img.complete && img.naturalWidth) return Promise.resolve();
      return new Promise(res => {
        img.addEventListener('load', res, { once: true });
        img.addEventListener('error', res, { once: true });
        setTimeout(res, 8000);
      });
    }));
  }

  async function captureCurrent() {
    const node = document.querySelector('#canvas-mount .sl');
    if (!node) throw new Error('캡처할 카드가 없습니다.');
    if (typeof window.html2canvas !== 'function') throw new Error('이미지 변환 도구를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.');
    await waitForImages(node);
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { /* noop */ } }

    const scaler = $('canvas-scale');
    const prev = scaler.style.transform;
    scaler.style.transform = 'none';
    try {
      const canvas = await window.html2canvas(node, {
        scale: isMobile() ? 2 : 2.5,
        useCORS: true,
        allowTaint: false,
        backgroundColor: null,
        logging: false,
        width: 432,
        height: 540,
        windowWidth: 432,
        windowHeight: 540,
        scrollX: 0,
        scrollY: 0,
      });
      return canvas.toDataURL('image/png');
    } finally {
      scaler.style.transform = prev;
      fitCanvas();
    }
  }

  function fileName(prefix, i, total) {
    const brand = activeBrand();
    const base = (brand.name + '_' + prefix).replace(/[\\/:*?"<>|\s]+/g, '_');
    return base + '_' + String(i + 1).padStart(2, '0') + (total > 1 ? '' : '') + '.png';
  }

  function triggerDownload(dataUrl, name) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1500);
  }

  function dataUrlToBlob(dataUrl) {
    const parts = dataUrl.split(',');
    const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/png';
    const bin = atob(parts[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function openPreview(items, title) {
    const canShare = typeof navigator !== 'undefined' && navigator.canShare && navigator.share;
    const figs = items.map((it, i) => ''
      + '<figure>'
      + '<img src="' + it.dataUrl + '" alt="카드 ' + (i + 1) + '"/>'
      + '<figcaption><span>' + String(i + 1).padStart(2, '0') + '</span>'
      + '<a href="' + it.dataUrl + '" download="' + it.name + '">저장</a></figcaption>'
      + '</figure>').join('');

    const root = $('modal-root');
    root.innerHTML = ''
      + '<div class="backdrop" data-close="1"></div>'
      + '<div class="sheet" role="dialog" aria-modal="true">'
      + '<h3>' + Render.esc(title) + '</h3>'
      + '<p>이미지를 <b>길게 눌러</b> 사진 앱에 저장하거나, 아래 [저장]을 눌러 파일로 내려받으세요.</p>'
      + '<div class="preview-grid">' + figs + '</div>'
      + '<div class="acts">'
      + (canShare ? '<button class="btn ghost" id="__share">공유</button>' : '')
      + '<button class="btn primary" id="__save_all">모두 저장</button>'
      + '</div></div>';
    root.classList.add('open');

    function close() { root.classList.remove('open'); root.innerHTML = ''; }
    root.querySelector('.backdrop').addEventListener('click', close);
    $('__save_all').addEventListener('click', () => {
      items.forEach((it, i) => setTimeout(() => triggerDownload(it.dataUrl, it.name), i * 350));
      toast('다운로드를 시작했어요. 막히면 이미지를 길게 눌러 저장하세요.', 3200);
    });
    if (canShare) {
      $('__share').addEventListener('click', async () => {
        try {
          const files = items.map(it => new File([dataUrlToBlob(it.dataUrl)], it.name, { type: 'image/png' }));
          if (navigator.canShare({ files })) await navigator.share({ files });
          else await navigator.share({ title: title, text: '카드뉴스' });
        } catch (e) { /* 사용자가 취소 */ }
      });
    }
  }

  async function downloadCurrent() {
    if (S.busy) return;
    S.busy = true;
    try {
      toast('PNG를 만드는 중…', 1600);
      const dataUrl = await captureCurrent();
      const name = fileName('card', S.idx, 1);
      if (isMobile()) openPreview([{ dataUrl, name }], '현재 장 PNG 저장');
      else { triggerDownload(dataUrl, name); toast('PNG를 저장했어요.'); }
    } catch (e) {
      console.error(e);
      toast('PNG 저장에 실패했어요: ' + (e.message || e), 3400);
    } finally {
      S.busy = false;
    }
  }

  async function downloadAll() {
    if (S.busy) return;
    S.busy = true;
    const btn = $('btn-png-all');
    const prev = btn.textContent;
    const orig = S.idx;
    const items = [];
    try {
      for (let i = 0; i < S.slides.length; i++) {
        btn.textContent = (i + 1) + '/' + S.slides.length;
        S.idx = i;
        render();
        await new Promise(r => setTimeout(r, 90));
        const dataUrl = await captureCurrent();
        items.push({ dataUrl, name: fileName('card', i, S.slides.length) });
      }
      S.idx = orig;
      render();
      openPreview(items, S.slides.length + '장 PNG 저장');
    } catch (e) {
      console.error(e);
      S.idx = orig;
      render();
      toast('PNG 저장에 실패했어요: ' + (e.message || e), 3400);
    } finally {
      btn.textContent = prev;
      S.busy = false;
    }
  }

  /* ------------------------------------------------------------------
     템플릿
     ------------------------------------------------------------------ */
  function stripSlideImages(slide) {
    const copy = JSON.parse(JSON.stringify(slide));
    if (String(copy.image_url || '').indexOf('data:') === 0) copy.image_url = '';
    return copy;
  }

  async function saveCurrentAsTemplate() {
    const brand = activeBrand();
    if (!brand || !S.slides[S.idx]) return;
    const res = await openModal({
      title: '템플릿 저장',
      message: '현재 장의 디자인(글꼴·색·정렬·표시 요소)과 브랜드 설정을 저장합니다.',
      input: { label: '이름', value: brand.name + '_커스텀', placeholder: '템플릿 이름' },
      buttons: [{ label: '취소', value: false, kind: 'ghost' }, { label: '저장', value: true, kind: 'primary' }],
    });
    if (!res || !res.action) return;
    const name = (res.text || '').trim();
    if (!name) { toast('이름을 입력해 주세요.'); return; }

    const tpl = {
      id: 'tpl_' + Date.now().toString(36),
      name: name,
      brand_id: brand.id,
      preset_style: brand.preset_style,
      favorite: true,
      design_config: {
        brand: JSON.parse(JSON.stringify(brand)),
        slide_style: stripSlideImages(S.slides[S.idx]),
      },
      html_snapshot: $('canvas-mount').innerHTML,
      created_at: new Date().toISOString(),
    };
    const list = Store.templates();
    list.unshift(tpl);
    const r = Store.saveTemplates(list);
    if (!r.ok) { toast('저장 공간이 부족해 템플릿을 저장하지 못했습니다.'); return; }
    toast('템플릿을 저장했어요.');
    if (document.body.dataset.view === 'templates') renderTemplates();
  }

  function renderTemplates() {
    const grid = $('saved-template-grid');
    const list = Store.templates();
    if (!list.length) {
      grid.innerHTML = '<div class="empty-note">아직 저장된 템플릿이 없습니다. 스튜디오에서 [템플릿 저장]을 눌러보세요.</div>';
      return;
    }
    grid.innerHTML = list.map(t => ''
      + '<div class="tpl-card" data-id="' + t.id + '">'
      + '<div class="top"><span class="preset">' + Render.esc(t.preset_style) + '</span>'
      + '<button class="star' + (t.favorite ? ' on' : '') + '" data-act="fav" data-id="' + t.id + '" title="즐겨찾기">★</button></div>'
      + '<div class="nm">' + Render.esc(t.name) + '</div>'
      + '<div class="meta">' + new Date(t.created_at).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) + '</div>'
      + '<div class="acts">'
      + '<button class="btn tiny primary" data-act="load" data-id="' + t.id + '">불러오기</button>'
      + '<button class="btn tiny danger" data-act="del" data-id="' + t.id + '">삭제</button>'
      + '</div></div>').join('');
  }

  function loadTemplate(id) {
    const t = Store.templates().find(x => x.id === id);
    if (!t || !t.design_config) return;
    const style = t.design_config.slide_style || {};
    const brandCfg = t.design_config.brand || {};
    const brand = activeBrand();

    S.slides.forEach(sl => {
      const d = Engine.ensureSlideDesign(sl, brand);
      const base = style.design || {};
      Object.keys(base).forEach(k => { d[k] = base[k]; });
      if (style.title_size) sl.title_size = style.title_size;
      if (style.body_size) sl.body_size = style.body_size;
      if (style.overlay_opacity != null) sl.overlay_opacity = style.overlay_opacity;
      if (style.bg_mode) sl.bg_mode = style.bg_mode;
    });

    if (t.preset_style && t.preset_style !== brand.preset_style) {
      brand.preset_style = t.preset_style;
      Store.saveBrands(S.brands);
    }
    if (brandCfg.accent_color) brand.accent_color = brandCfg.accent_color;

    S.idx = 0;
    syncInspector();
    render();
    persistSoon();
    setView('studio');
    if (isMobile()) setPanel('canvas');
    toast('템플릿을 불러왔어요.');
  }

  async function deleteTemplate(id) {
    const ok = await confirmDialog('템플릿 삭제', '이 템플릿을 삭제할까요? 되돌릴 수 없습니다.', '삭제', true);
    if (!ok) return;
    const list = Store.templates().filter(t => t.id !== id);
    Store.saveTemplates(list);
    renderTemplates();
    toast('삭제했어요.');
  }

  function toggleFavorite(id) {
    const list = Store.templates();
    const t = list.find(x => x.id === id);
    if (!t) return;
    t.favorite = !t.favorite;
    Store.saveTemplates(list);
    renderTemplates();
  }

  /* ------------------------------------------------------------------
     참고 이미지 스타일 분석 (Pillow 로직 → Canvas)
     ------------------------------------------------------------------ */
  function rgbToHex(r, g, b) {
    const h = n => ('0' + Math.round(n).toString(16)).slice(-2);
    return '#' + h(r) + h(g) + h(b);
  }

  async function analyzeReference(file) {
    try {
      const img = await fileToImage(file);
      const cv = document.createElement('canvas');
      cv.width = 60; cv.height = 60;
      const ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0, 60, 60);
      const data = ctx.getImageData(0, 0, 60, 60).data;

      const buckets = new Map();
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const key = (r >> 4) + ',' + (g >> 4) + ',' + (b >> 4);
        const cur = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        cur.n++; cur.r += r; cur.g += g; cur.b += b;
        buckets.set(key, cur);
      }
      const colors = Array.from(buckets.values())
        .map(c => ({ n: c.n, rgb: [c.r / c.n, c.g / c.n, c.b / c.n] }))
        .sort((a, b) => b.n - a.n);

      const bg = colors.length ? colors[0].rgb : [244, 241, 234];
      let primary = [24, 24, 27];
      for (let i = 1; i < Math.min(25, colors.length); i++) {
        const c = colors[i].rgb;
        const diff = Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]);
        if (diff > 240) { primary = c; break; }
      }
      let accent = [217, 107, 67];
      for (let i = 1; i < Math.min(40, colors.length); i++) {
        const c = colors[i].rgb;
        const db = Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]);
        const dp = Math.abs(c[0] - primary[0]) + Math.abs(c[1] - primary[1]) + Math.abs(c[2] - primary[2]);
        if (db > 150 && dp > 120) { accent = c; break; }
      }

      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      S.vision = {
        primary_color: rgbToHex.apply(null, primary),
        secondary_color: rgbToHex.apply(null, bg),
        accent_color: rgbToHex.apply(null, accent),
        aspect_ratio: h > w ? '4:5' : '1:1',
        recommended_preset: h > w ? 'TRAVEL_EDITORIAL' : 'RELATIONSHIP_PSYCHOLOGY',
        summary: '이미지 비율(' + w + 'x' + h + ')과 대표 색조(' + rgbToHex.apply(null, bg) + ' / ' + rgbToHex.apply(null, primary) + ')를 추출해 스타일을 구성했습니다.',
      };

      $('vision-result-box').classList.remove('hidden');
      $('vision-summary').textContent = S.vision.summary;
      $('vision-swatches').innerHTML = [S.vision.primary_color, S.vision.secondary_color, S.vision.accent_color]
        .map(c => '<span style="background:' + c + '">' + c + '</span>').join('');
      toast('참고 이미지를 분석했어요.');
    } catch (e) {
      toast('이미지를 분석하지 못했습니다: ' + (e.message || e));
    }
  }

  function applyVisionToBrand() {
    if (!S.vision) return;
    const brand = activeBrand();
    brand.primary_color = S.vision.primary_color;
    brand.secondary_color = S.vision.secondary_color;
    brand.accent_color = S.vision.accent_color;
    brand.preset_style = S.vision.recommended_preset;
    brand.updated_at = new Date().toISOString();
    Store.saveBrands(S.brands);
    S.slides.forEach(sl => {
      const d = Engine.ensureSlideDesign(sl, brand);
      d.accent_color = brand.accent_color;
      d.bg_color = brand.secondary_color;
      const c = Engine.autoTextColors(brand, sl);
      d.title_color = c.title;
      d.body_color = c.body;
    });
    updateBrandChip();
    syncInspector();
    render();
    setView('studio');
    toast('추출한 스타일을 브랜드에 적용했어요.');
  }

  /* ------------------------------------------------------------------
     브랜드 관리 화면
     ------------------------------------------------------------------ */
  function renderBrandList() {
    const list = $('brand-list');
    $('brand-count').textContent = '(' + S.brands.length + ')';
    list.innerHTML = S.brands.map(b => ''
      + '<button class="b-item' + (b.id === S.brandId ? ' on' : '') + '" data-id="' + b.id + '">'
      + '<div><div class="cat">' + Render.esc(b.category) + '</div><div class="nm">' + Render.esc(b.name) + '</div></div>'
      + '<span class="dots"><i style="background:' + b.primary_color + '"></i><i style="background:' + b.accent_color + '"></i></span>'
      + '</button>').join('');
  }

  /* 폰트 셀렉트 값 보정 — 시드 값('Playfair Display, Noto Serif KR')과 옵션 값을 맞춘다 */
  function pickFont(selectEl, value) {
    const opts = Array.prototype.map.call(selectEl.options, o => o.value);
    if (opts.indexOf(value) !== -1) return value;
    const v = String(value || '').toLowerCase();
    const find = kw => opts.find(o => o.toLowerCase().indexOf(kw) !== -1);
    if (v.indexOf('playfair') !== -1 && find('playfair')) return find('playfair');
    if (v.indexOf('cormorant') !== -1 && find('cormorant')) return find('cormorant');
    if (v.indexOf('gowun') !== -1 && find('gowun')) return find('gowun');
    if (v.indexOf('noto serif') !== -1 && find('noto serif')) return find('noto serif');
    return opts[0];
  }

  function fillBrandForm(id) {
    const b = S.brands.find(x => x.id === id);
    const isNew = !b;
    $('form-badge').textContent = isNew ? '새 브랜드' : ('ID #' + b.id + ' · ' + b.preset_style);
    $('form-title').textContent = isNew ? '새 브랜드 추가' : (b.name + ' (' + b.category + ')');
    $('btn-delete-brand').style.visibility = isNew ? 'hidden' : 'visible';

    const v = (key, dflt) => (isNew ? dflt : (b[key] == null ? dflt : b[key]));
    $('f-category').value = v('category', '');
    $('f-name').value = v('name', '');
    $('f-eng-name').value = v('eng_name', '');
    $('f-preset').value = v('preset_style', 'TRAVEL_EDITORIAL');
    $('f-primary').value = v('primary_color', '#1E3A5F');
    $('f-secondary').value = v('secondary_color', '#F4F1EA');
    $('f-accent').value = v('accent_color', '#D96B43');
    $('f-title-font').value = pickFont($('f-title-font'), v('title_font', ''));
    $('f-body-font').value = pickFont($('f-body-font'), v('body_font', ''));
    $('f-ratio').value = v('aspect_ratio', '4:5');
    $('f-slides').value = v('default_slides', 7);
    $('f-wm-text').value = v('watermark_text', '');
    $('f-wm-pos').value = v('watermark_position', 'bottom-right');
    $('f-wm-opacity').value = v('watermark_opacity', 0.7);
    $('val-wm').textContent = String(v('watermark_opacity', 0.7));
    $('f-prompt').value = v('ai_prompt', '');
    S.formBrandId = isNew ? null : b.id;
    setLogoPreview(isNew ? '' : b.logo_path);
    renderBrandList();
  }

  function setLogoPreview(src) {    const img = $('f-logo-preview');
    if (src) { img.src = src; img.style.display = 'block'; } else { img.removeAttribute('src'); img.style.display = 'none'; }
  }

  function collectBrandForm() {
    return {
      category: $('f-category').value.trim() || '미분류',
      name: $('f-name').value.trim() || '새 브랜드',
      eng_name: $('f-eng-name').value.trim(),
      logo_path: $('f-logo-preview').getAttribute('src') || '',
      primary_color: $('f-primary').value,
      secondary_color: $('f-secondary').value,
      accent_color: $('f-accent').value,
      title_font: $('f-title-font').value,
      body_font: $('f-body-font').value,
      aspect_ratio: $('f-ratio').value,
      default_slides: clamp(parseInt($('f-slides').value, 10) || 7, 5, 10),
      preset_style: $('f-preset').value,
      watermark_text: $('f-wm-text').value.trim(),
      watermark_position: $('f-wm-pos').value,
      watermark_opacity: parseFloat($('f-wm-opacity').value) || 0.7,
      ai_prompt: $('f-prompt').value.trim(),
    };
  }

  function saveBrandForm() {
    const payload = collectBrandForm();
    const now = new Date().toISOString();
    if (S.formBrandId) {
      const idx = S.brands.findIndex(b => b.id === S.formBrandId);
      if (idx === -1) return;
      S.brands[idx] = Object.assign({}, S.brands[idx], payload, { updated_at: now });
      if (S.brands[idx].id === S.brandId) {
        S.brands[idx].updated_at = now;
        syncInspector();
      }
    } else {
      const id = Store.nextBrandId(S.brands);
      S.brands.push(Object.assign({ id, default_template_id: '', created_at: now, updated_at: now }, payload));
      S.formBrandId = id;
    }
    try {
      Store.saveBrands(S.brands);
    } catch (e) {
      toast('저장 공간이 부족해 브랜드를 저장하지 못했습니다(로고 용량 확인).');
      return;
    }
    refreshBrandSelect();
    fillBrandForm(S.formBrandId);
    if (S.formBrandId === S.brandId) { updateBrandChip(); render(); }
    toast('브랜드 설정을 저장했어요.');
  }

  async function deleteBrand() {
    if (!S.formBrandId) return;
    if (S.brands.length <= 1) { toast('브랜드는 최소 1개가 필요합니다.'); return; }
    const b = S.brands.find(x => x.id === S.formBrandId);
    const ok = await confirmDialog('브랜드 삭제', '"' + (b ? b.name : '') + '" 브랜드를 삭제할까요? 되돌릴 수 없습니다.', '삭제', true);
    if (!ok) return;
    S.brands = S.brands.filter(x => x.id !== S.formBrandId);
    Store.saveBrands(S.brands);
    if (S.brandId === S.formBrandId) {
      S.brandId = S.brands[0].id;
      S.idx = 0;
    }
    refreshBrandSelect();
    fillBrandForm(S.brands[0].id);
    syncInspector();
    render();
    persistSoon();
    toast('브랜드를 삭제했어요.');
  }

  /* ------------------------------------------------------------------
     설정 (API 키 · 저장 공간)
     ------------------------------------------------------------------ */
  function openSettings() {
    const key = Store.getKey();
    const used = (Store.usageBytes() / 1024).toFixed(0);
    openModal({
      title: '설정',
      html: ''
        + '<p>Gemini API 키는 이 브라우저(localStorage)에만 저장되고 서버로 전송되지 않습니다. 비워 두면 무료 로컬 문장 엔진으로 동작합니다.</p>'
        + '<input id="__key" type="password" placeholder="' + (key ? '저장된 키 있음 · 바꿀 때만 입력' : 'AIza… (선택)') + '" value="" autocomplete="off" />'
        + '<p style="font-size:11px">저장 공간 사용량: 약 ' + used + 'KB · 모델: gemini-2.5-flash-lite · 오늘 ' + Store.quota().daily_used + '회 사용</p>'
        + '<div><button class="btn danger tiny" id="__wipe" style="width:100%">브랜드·템플릿·작업 전체 초기화</button></div>',
      buttons: [
        { label: '닫기', value: false, kind: 'ghost' },
        { label: '키 삭제', value: 'clear', kind: 'ghost' },
        { label: '키 저장', value: 'save', kind: 'primary' },
      ],
      onReady: function (root) {
        const wipe = root.querySelector('#__wipe');
        if (wipe) wipe.addEventListener('click', async () => {
          const ok = await confirmDialog('전체 데이터 초기화', '브랜드·템플릿·작업 내용이 모두 삭제됩니다. 되돌릴 수 없습니다.', '초기화', true);
          if (!ok) return;
          S.wiped = true;               // beforeunload 저장이 초기화를 덮어쓰지 않도록
          Store.wipe();
          location.reload();
        });
      },
    }).then(res => {
      if (!res) return;
      if (res.action === 'clear') {
        Store.setKey('');
        refreshQuota();
        toast('키를 지웠어요. 이제 로컬 엔진으로 동작합니다.');
        return;
      }
      if (res.action === 'save') {
        const val = (res.text || '').trim();
        if (!val) { toast('저장할 키를 입력해 주세요.'); return; }
        Store.setKey(val);
        toast('API 키를 저장했어요.');
        refreshQuota();
      }
    });
  }

  function refreshQuota() {
    const q = Store.quota();
    $('q-daily').textContent = q.daily_used + '/' + q.daily_limit;
    $('q-monthly').textContent = q.monthly_used + '/' + q.monthly_limit;
    const pill = $('quota-pill');
    pill.classList.toggle('warn', !!q.warning && !q.blocked);
    pill.classList.toggle('blocked', !!q.blocked);
  }

  /* ------------------------------------------------------------------
     저장 (디바운스)
     ------------------------------------------------------------------ */
  let persistTimer = null;
  let persistWarned = false;
  function persistSoon() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(persist, 600);
  }

  function persist() {
    if (S.wiped || !S.slides.length) return;
    const r = Store.saveSession({
      brandId: S.brandId,
      slides: S.slides,
      idx: S.idx,
      pool: S.pool,
      savedAt: Date.now(),
    });
    if (!r.ok && !persistWarned) {
      persistWarned = true;
      toast('저장 공간이 부족해 일부 내용이 이번 세션에만 유지됩니다.', 3600);
    }
  }

  /* ------------------------------------------------------------------
     초기화
     ------------------------------------------------------------------ */
  /* 이전 버전이 남긴 기본 샘플 2장은 '빈 화면'으로 본다 */
  function isOldSampleSession(slides) {
    return Array.isArray(slides) && slides.length <= 2
      && slides.some(sl => /오른쪽 편집기에서 모든 요소를/.test(sl.title || ''));
  }

  function init() {
    S.brands = Store.brands();
    buildPresetOptions();
    S.brandId = S.brands[0] ? S.brands[0].id : null;

    const sess = Store.session();
    const usable = sess && !isOldSampleSession(sess.slides);
    if (usable) {
      S.brandId = sess.brandId && S.brands.some(b => b.id === sess.brandId) ? sess.brandId : S.brands[0].id;
      S.slides = sess.slides;
      S.idx = clamp(sess.idx || 0, 0, sess.slides.length - 1);
      S.pool = Array.isArray(sess.pool) ? sess.pool : [];
    } else {
      S.slides = [];
      S.idx = 0;
    }
    S.slides.forEach(sl => Engine.ensureSlideDesign(sl, activeBrand()));

    refreshBrandSelect();
    $('slide-count-input').value = activeBrand().default_slides || 7;
    fillBrandForm(S.brandId);
    syncInspector();
    render();
    renderPool();
    refreshQuota();
    renderTemplates();
    setPanel(document.body.dataset.panel || 'canvas');
    requestAnimationFrame(fitCanvas);
    if (usable) setEngineBadge('이어서 작업 중', 'local');
  }

  /* ------------------------------------------------------------------
     이벤트 배선
     ------------------------------------------------------------------ */
  function bind() {
    document.querySelectorAll('[data-view-btn]').forEach(b => {
      b.addEventListener('click', () => setView(b.dataset.viewBtn));
    });
    document.querySelectorAll('[data-panel-btn]').forEach(b => {
      b.addEventListener('click', () => setPanel(b.dataset.panelBtn));
    });

    $('studio-brand-select').addEventListener('change', onStudioBrandChange);
    $('live-preset-switch').addEventListener('change', e => changeActivePreset(e.target.value));

    document.querySelectorAll('#src-mode button').forEach(b => {
      b.addEventListener('click', () => switchSourceMode(b.dataset.src));
    });

    $('btn-generate').addEventListener('click', () => {
      const mode = document.querySelector('#src-mode button.on');
      generate(mode ? mode.dataset.src : 'url', 'source');
    });
    $('btn-sample').addEventListener('click', () => generate('sample'));
    $('blog-url-input').addEventListener('keydown', e => { if (e.key === 'Enter') generate('url', 'source'); });

    /* 캔버스 상단 링크 바 — 첫 화면에서 바로 생성 */
    $('btn-quick-generate').addEventListener('click', () => generate('url', 'quick'));
    $('quick-url-input').addEventListener('keydown', e => { if (e.key === 'Enter') generate('url', 'quick'); });

    /* 캔버스 퀵 에디터 (사진 교체 · 글 수정) */
    document.querySelectorAll('[data-qe]').forEach(b => {
      b.addEventListener('click', () => setQuickTab(b.dataset.qe));
    });
    $('qe-title').addEventListener('input', e => updateSlideField('title', e.target.value));
    $('qe-body').addEventListener('input', e => updateSlideField('body', e.target.value));
    $('qe-photos').addEventListener('click', e => {
      const btn = e.target.closest('.ph');
      if (!btn || btn.classList.contains('add')) return;
      const qi = btn.dataset.qi;
      if (qi === 'none') {
        const s = S.slides[S.idx];
        if (!s) return;
        s.image_url = '';
        s.bg_mode = 'solid';
        syncInspector();
        render();
        renderPool();
        persistSoon();
        return;
      }
      applyPhotoToCurrentSlide(S.pool[Number(qi)]);
    });
    $('qe-photos').addEventListener('change', e => {
      if (e.target && e.target.id === 'file-quick-strip' && e.target.files) {
        addPhotoFiles(e.target.files, true);
      }
    });

    /* 빈 캔버스 안내 버튼 */
    $('canvas-mount').addEventListener('click', e => {
      const btn = e.target.closest('[data-empty-action]');
      if (!btn) return;
      if (btn.dataset.emptyAction === 'url') { $('quick-url-input').focus(); toast('위 칸에 블로그 주소를 붙여넣고 [생성]을 누르세요.'); }
      else generate('sample');
    });

    $('btn-apply-all').addEventListener('click', () => {
      if (!S.slides.length) { toast('먼저 카드뉴스를 만들어 주세요.'); return; }
      const base = Engine.ensureSlideDesign(S.slides[S.idx], activeBrand());
      const baseSlide = S.slides[S.idx];
      S.slides.forEach((sl, i) => {
        sl.design = JSON.parse(JSON.stringify(base));
        sl.title_size = baseSlide.title_size;
        sl.body_size = baseSlide.body_size;
        sl.overlay_opacity = baseSlide.overlay_opacity;
        if (i === 0 && baseSlide.badge) sl.badge = baseSlide.badge;
      });
      render();
      persistSoon();
      toast('모든 장에 같은 디자인을 적용했어요.');
    });
    $('btn-reset-pos').addEventListener('click', () => {
      const s = S.slides[S.idx];
      if (!s) return;
      s.pos_x = 0; s.pos_y = 0;
      render();
      persistSoon();
    });

    $('btn-tpl-save').addEventListener('click', saveCurrentAsTemplate);
    $('btn-png-cur').addEventListener('click', downloadCurrent);
    $('btn-png-all').addEventListener('click', downloadAll);

    $('file-pool').addEventListener('change', e => { addPhotoFiles(e.target.files, true); e.target.value = ''; });
    $('file-quick').addEventListener('change', e => { addPhotoFiles(e.target.files, true); e.target.value = ''; });
    $('photo-pool').addEventListener('click', e => {
      const btn = e.target.closest('.ph');
      if (!btn) return;
      applyPhotoToCurrentSlide(S.pool[Number(btn.dataset.i)]);
    });

    // 인스펙터
    $('ed-stat').addEventListener('input', e => updateSlideField('highlight_stat', e.target.value));
    $('ed-title').addEventListener('input', e => updateSlideField('title', e.target.value));
    $('ed-body').addEventListener('input', e => updateSlideField('body', e.target.value));
    $('ed-overlay').addEventListener('input', e => updateSlideField('overlay_opacity', parseFloat(e.target.value)));
    $('ed-tsize').addEventListener('input', e => updateSlideField('title_size', parseInt(e.target.value, 10)));
    $('ed-bsize').addEventListener('input', e => updateSlideField('body_size', parseInt(e.target.value, 10)));
    $('ed-padding').addEventListener('input', e => updateDesign('padding', parseInt(e.target.value, 10)));
    $('ed-title-font').addEventListener('change', e => updateDesign('title_font', e.target.value));
    $('ed-body-font').addEventListener('change', e => updateDesign('body_font', e.target.value));
    $('ed-title-color').addEventListener('input', e => updateDesign('title_color', e.target.value));
    $('ed-body-color').addEventListener('input', e => updateDesign('body_color', e.target.value));
    $('ed-accent-color').addEventListener('input', e => updateDesign('accent_color', e.target.value));
    $('ed-bg-color').addEventListener('input', e => updateDesign('bg_color', e.target.value));

    document.querySelectorAll('[data-badge]').forEach(b => {
      b.addEventListener('click', () => updateDesign('badge_style', b.dataset.badge));
    });
    document.querySelectorAll('[data-toggle]').forEach(b => {
      b.addEventListener('click', () => toggleBoolDesign(b.dataset.toggle));
    });
    document.querySelectorAll('[data-align]').forEach(b => {
      b.addEventListener('click', () => updateDesign('text_align', b.dataset.align));
    });
    document.querySelectorAll('[data-mode]').forEach(b => {
      b.addEventListener('click', () => updateSlideField('bg_mode', b.dataset.mode));
    });
    $('btn-clear-photo').addEventListener('click', () => {
      const s = S.slides[S.idx];
      if (!s) return;
      s.image_url = '';
      s.bg_mode = 'solid';
      syncInspector();
      render();
      renderPool();
      persistSoon();
    });

    $('btn-ai-rewrite').addEventListener('click', async () => {
      const inst = $('ai-partial-inst').value.trim();
      if (!inst) { toast('수정 지시를 입력해 주세요.'); return; }
      const s = S.slides[S.idx];
      const btn = $('btn-ai-rewrite');
      btn.disabled = true;
      btn.textContent = '다듬는 중…';
      try {
        const out = await AI.rewriteSlide(activeBrand(), s.title, s.body, inst, Store.getKey());
        s.title = out.title;
        s.body = out.body;
        syncInspector();
        render();
        persistSoon();
        refreshQuota();
        toast('문구를 다듬었어요.');
      } catch (e) {
        toast(e.message || 'AI 수정에 실패했습니다.', 3200);
      } finally {
        btn.disabled = false;
        btn.textContent = '이 장 문구 다듬기';
      }
    });

    // 템플릿 뷰
    $('file-vision').addEventListener('change', e => {
      if (e.target.files && e.target.files[0]) analyzeReference(e.target.files[0]);
      e.target.value = '';
    });
    $('btn-vision-apply').addEventListener('click', applyVisionToBrand);
    $('saved-template-grid').addEventListener('click', e => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const id = btn.dataset.id;
      if (btn.dataset.act === 'load') loadTemplate(id);
      if (btn.dataset.act === 'del') deleteTemplate(id);
      if (btn.dataset.act === 'fav') toggleFavorite(id);
    });

    // 브랜드 뷰
    $('brand-list').addEventListener('click', e => {
      const btn = e.target.closest('.b-item');
      if (!btn) return;
      fillBrandForm(Number(btn.dataset.id));
    });
    $('btn-new-brand').addEventListener('click', () => fillBrandForm(null));
    $('btn-save-brand').addEventListener('click', saveBrandForm);
    $('btn-delete-brand').addEventListener('click', deleteBrand);
    $('f-wm-opacity').addEventListener('input', e => { $('val-wm').textContent = e.target.value; });
    $('f-logo-file').addEventListener('change', async e => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const img = await fileToImage(file);
        setLogoPreview(resizedDataURL(img, 480, 0.9));
      } catch (err) { toast('로고를 읽지 못했습니다.'); }
    });
    $('btn-logo-clear').addEventListener('click', () => setLogoPreview(''));

    $('btn-settings').addEventListener('click', openSettings);

    let rzTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(rzTimer);
      rzTimer = setTimeout(fitCanvas, 120);
    });
    window.addEventListener('orientationchange', () => setTimeout(fitCanvas, 260));
    document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
    window.addEventListener('beforeunload', persist);

    // 키보드 단축키
    document.addEventListener('keydown', e => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'ArrowRight') { if (S.idx < S.slides.length - 1) selectSlide(S.idx + 1); }
      if (e.key === 'ArrowLeft') { if (S.idx > 0) selectSlide(S.idx - 1); }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bind();
    init();
    // 홈 화면 앱(PWA) 오프라인 실행용 — https 에서만 등록된다
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  });

  // 테스트/디버그용
  window.__CS = { S, render, generate, setPanel, setView, captureCurrent };
})(window.CS);
