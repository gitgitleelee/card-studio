/* =====================================================================
   scrape.js — 브라우저에서 블로그 본문/사진 추출 (CORS 우회 공개 리더 사용)
   1순위 r.jina.ai 리더 → 2순위 HTML 프록시(allorigins/codetabs) → 3순위 직접 입력
   ===================================================================== */
window.CS = window.CS || {};

(function (CS) {
  'use strict';

  const JINA = 'https://r.jina.ai/';
  const PROXIES = [
    'https://api.allorigins.win/raw?url=',
    'https://api.codetabs.com/v1/proxy?quest=',
  ];

  const JUNK_LINE = [
    '이 블로그에서 검색', '블로그 검색', '공감 ', '칭찬 ', '댓글', '구독', 'URL 복사', '신고하기',
    '이웃추가', '이웃 ', '로그인', '카테고리 이동', '본문 폰트 크기', '본문 바로가기', '메뉴 바로가기',
    'AI 활용 표시', 'AI 기술을 활용', '게시물 작성자가', '콘텐츠의 이미지, 영상', '자세히 보기',
    '블로그 주제', '나중에 할게요', '뒤로가기 버튼', '레이어 닫기', '블로그 시작하기',
    '프로필 사진 변경', '내정보 보기', '즐겨찾기 설정', '서비스 더보기', '전체 알림', '블로그 홈',
    '블로그 주소 변경', '아이디로 블로그', '기본정보를 입력', '프로필 이미지 설정', '사진 업로드',
  ];

  const JUNK_IMG = [
    'ssl.pstatic.net', 'storep-phinf', 'blogimgs', 'blogpfthumb', 'static.naver', 'profile',
    'spc.gif', 'type=w80_blur', 'emoticon', 'sticker', 'btn_', 'blank.gif', 'ogq', 'gfmarket',
    'img_profile', 'img_ani', 'blogid', 'mainThumbnailUrl', 'profileImage', 'blog.naver.com/profile',
  ];

  function timeoutFetch(url, ms, opts) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms || 25000);
    return fetch(url, Object.assign({ signal: ctrl.signal, mode: 'cors', redirect: 'follow' }, opts || {}))
      .finally(() => clearTimeout(timer));
  }

  /* ---------------- URL 정규화 ---------------- */
  function normalizeUrl(raw) {
    let url = String(raw || '').trim();
    if (!url) return null;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

    const naverPost = url.match(/blog\.naver\.com\/PostView\.naver\?[^#]*blogId=([^&]+)[^#]*logNo=(\d+)/i);
    if (naverPost) return { type: 'naver', blogId: naverPost[1], logNo: naverPost[2], raw: url };

    const naverLog = url.match(/[?&]logNo=(\d+)/i);
    const naverId = url.match(/[?&]blogId=([^&]+)/i);
    if (naverLog && naverId) return { type: 'naver', blogId: naverId[1], logNo: naverLog[1], raw: url };

    const direct = url.match(/^(?:https?:\/\/)?m?\.?blog\.naver\.com\/([A-Za-z0-9_.\-]+)\/(\d+)/i);
    if (direct) return { type: 'naver', blogId: direct[1], logNo: direct[2], raw: url };

    const mblog = url.match(/m\.blog\.naver\.com/i);
    if (mblog) return { type: 'naver', blogId: naverId ? naverId[1] : '', logNo: naverLog ? naverLog[1] : '', raw: url };

    return { type: 'generic', raw: url };
  }

  function readerTargets(info) {
    const list = [];
    if (info.type === 'naver' && info.blogId && info.logNo) {
      list.push(JINA + 'https://m.blog.naver.com/' + info.blogId + '/' + info.logNo);
      list.push(JINA + 'https://blog.naver.com/PostView.naver?blogId=' + info.blogId
        + '&logNo=' + info.logNo + '&redirect=Dlog&widgetTypeCall=true');
    }
    list.push(JINA + info.raw);
    return list;
  }

  /* ---------------- Markdown 파싱 ---------------- */
  function cleanLine(line) {
    let t = line;
    t = t.replace(/^\s*>\s?/, '');
    t = t.replace(/\*\*/g, '');
    t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
    t = t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
    t = t.replace(/<[^>]+>/g, '');
    t = t.replace(/\s+/g, ' ').trim();
    return t;
  }

  function parseMarkdown(text) {
    const out = { title: '', paragraphs: [], images: [] };
    const lines = String(text || '').split(/\r?\n/);

    let bodyStart = 0;
    for (let i = 0; i < lines.length; i++) {
      if (/^Title:\s*/.test(lines[i])) {
        out.title = lines[i].replace(/^Title:\s*/, '').trim();
      }
      if (/^Markdown Content:/i.test(lines[i])) { bodyStart = i + 1; break; }
    }

    const imgRe = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g;
    let m;
    while ((m = imgRe.exec(text)) !== null) pushImage(out.images, m[1]);
    const rawRe = /(https?:\/\/(?:postfiles|mblogthumb-phinf|blogfiles)[^\s)"'<]+)/g;
    while ((m = rawRe.exec(text)) !== null) pushImage(out.images, m[1]);

    for (let i = bodyStart; i < lines.length; i++) {
      const raw = lines[i];
      if (!raw || !raw.trim()) continue;
      const t = cleanLine(raw);
      if (!t) continue;
      if (t.length < 14) continue;
      if (/^#+\s/.test(raw.trim())) continue;
      if (/^\|/.test(raw.trim())) continue;
      if (/^\*/.test(raw.trim()) || /^-\s/.test(raw.trim())) continue;
      if (/^\[/.test(t)) continue;
      if (/^(확인|취소|적용|닫기|더보기|신고|공유하기)$/.test(t)) continue;
      let junk = false;
      for (let k = 0; k < JUNK_LINE.length; k++) {
        if (t.indexOf(JUNK_LINE[k]) !== -1) { junk = true; break; }
      }
      if (junk) continue;
      if (/blog\.naver\.com\/(PostView|PostList|prologue|MyBlog)/.test(t)) continue;
      if (/^https?:\/\//.test(t)) continue;
      if (out.paragraphs.indexOf(t) === -1) out.paragraphs.push(t);
      if (out.paragraphs.length >= 60) break;
    }

    if (!out.title && out.paragraphs.length) out.title = out.paragraphs[0].slice(0, 40);
    return out;
  }

  function pushImage(arr, url) {
    if (!url) return;
    const low = url.toLowerCase();
    for (let i = 0; i < JUNK_IMG.length; i++) {
      if (low.indexOf(JUNK_IMG[i].toLowerCase()) !== -1) return;
    }
    let clean = url.replace(/&amp;/g, '&');
    clean = clean.replace(/[?&]type=w\d+(?:_blur)?/i, '?type=w966');
    if (clean.indexOf('?') === -1) clean += '?type=w966';
    if (arr.indexOf(clean) === -1) arr.push(clean);
  }

  /* ---------------- HTML 파싱 (프록시 폴백) ---------------- */
  function parseHtml(html) {
    const out = { title: '', paragraphs: [], images: [] };
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const og = doc.querySelector('meta[property="og:title"]');
      out.title = og ? (og.getAttribute('content') || '').trim() : (doc.title || '').trim();
      const scope = doc.querySelector('.se-main-container') || doc.querySelector('#postViewArea')
        || doc.querySelector('article') || doc.body;
      if (!scope) return out;
      const nodes = scope.querySelectorAll('.se-text-paragraph, p, h2, h3, blockquote');
      nodes.forEach(n => {
        const t = (n.textContent || '').replace(/\s+/g, ' ').trim();
        if (t.length >= 14 && out.paragraphs.indexOf(t) === -1) out.paragraphs.push(t);
      });
      scope.querySelectorAll('img').forEach(img => {
        pushImage(out.images, img.getAttribute('data-lazy-src') || img.getAttribute('data-src') || img.getAttribute('src') || '');
      });
    } catch (e) { /* ignore */ }
    return out;
  }

  /* ---------------- 사진 → dataURL (내보내기 안전) ---------------- */
  function loadBitmap(blob) {
    if (window.createImageBitmap) {
      return createImageBitmap(blob).then(bmp => ({ w: bmp.width, h: bmp.height, draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h), close: () => bmp.close && bmp.close() }));
    }
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const im = new Image();
      im.onload = () => resolve({ w: im.naturalWidth, h: im.naturalHeight, draw: (ctx, w, h) => ctx.drawImage(im, 0, 0, w, h), close: () => URL.revokeObjectURL(url) });
      im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image decode fail')); };
      im.src = url;
    });
  }

  function blobToJpegDataURL(blob, maxW) {
    return loadBitmap(blob).then(bmp => {
      if (bmp.w < 450 || bmp.h < 450) { bmp.close(); throw new Error('small image'); }
      const ratio = Math.min(1, (maxW || 1200) / bmp.w);
      const w = Math.max(1, Math.round(bmp.w * ratio));
      const h = Math.max(1, Math.round(bmp.h * ratio));
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      bmp.draw(ctx, w, h);
      bmp.close();
      return cv.toDataURL('image/jpeg', 0.85);
    });
  }

  /* 원격 사진을 CORS 프록시(wsrv.nl)로 받아 리사이즈한 dataURL 로 변환 */
  function imageToDataURL(url, maxW) {
    const proxied = 'https://wsrv.nl/?url=' + encodeURIComponent(url) + '&w=' + (maxW || 1200) + '&output=jpg&q=88&we';
    return timeoutFetch(proxied, 20000)
      .then(r => (r.ok ? r.blob() : Promise.reject(new Error('proxy ' + r.status))))
      .then(blob => blobToJpegDataURL(blob, maxW))
      .catch(() => timeoutFetch(url, 20000)
        .then(r => (r.ok ? r.blob() : Promise.reject(new Error('direct ' + r.status))))
        .then(blob => blobToJpegDataURL(blob, maxW)));
  }

  /* ---------------- 메인 ---------------- */
  function scrapeFromUrl(rawUrl, onStatus, opts) {
    const info = normalizeUrl(rawUrl);
    if (!info) return Promise.reject(new Error('주소를 입력해 주세요.'));

    const status = onStatus || function () {};
    const targets = readerTargets(info);
    let idx = 0;

    function tryNext(lastErr) {
      if (idx >= targets.length) return tryProxy(lastErr);
      const target = targets[idx++];
      status('본문을 불러오는 중… (' + idx + '/' + (targets.length + PROXIES.length) + ')');
      return timeoutFetch(target, 30000)
        .then(r => {
          if (!r.ok) throw new Error('리더 응답 ' + r.status);
          return r.text();
        })
        .then(txt => {
          if (!txt || txt.length < 200) throw new Error('내용이 비어 있음');
          const parsed = parseMarkdown(txt);
          if (!parsed.paragraphs.length) throw new Error('본문 문단을 찾지 못함');
          return parsed;
        })
        .catch(err => tryNext(err));
    }

    function tryProxy(lastErr) {
      if (idx >= targets.length + PROXIES.length) {
        return Promise.reject(lastErr || new Error('본문을 불러오지 못했습니다.'));
      }
      const proxy = PROXIES[idx - targets.length];
      const target = info.type === 'naver' && info.blogId && info.logNo
        ? 'https://m.blog.naver.com/' + info.blogId + '/' + info.logNo
        : info.raw;
      status('다른 경로로 다시 시도 중…');
      idx++;
      return timeoutFetch(proxy + encodeURIComponent(target), 25000)
        .then(r => (r.ok ? r.text() : Promise.reject(new Error('프록시 ' + r.status))))
        .then(html => {
          const parsed = parseHtml(html);
          if (!parsed.paragraphs.length) throw new Error('본문 문단 없음');
          return parsed;
        })
        .catch(err => tryProxy(err));
    }

    return tryNext(null)
      .then(parsed => {
        const limit = Math.min(14, (opts && opts.maxImages) || 12);
        const candidates = parsed.images.slice(0, limit);
        status('사진 ' + candidates.length + '장 확인 중…');
        const converted = [];
        let cursor = 0;
        const workers = [];

        function pick() {
          if (cursor >= candidates.length) return Promise.resolve();
          const slot = cursor++;
          const url = candidates[slot];
          return imageToDataURL(url, 1100)
            .then(dataUrl => { converted.push({ i: slot, dataUrl: dataUrl }); })
            .catch(() => { /* 작은 이미지·차단된 이미지는 버림 */ })
            .then(pick);
        }
        for (let i = 0; i < Math.min(3, candidates.length); i++) workers.push(pick());

        return Promise.all(workers).then(() => {
          /* 동시 변환은 끝나는 순서가 매번 달라진다 → 본문 등장 순서로 되돌려 표지 사진을 일정하게 */
          converted.sort((a, b) => a.i - b.i);
          return {
            title: parsed.title || '제목 없는 게시물',
            paragraphs: parsed.paragraphs,
            images: converted.map(c => c.dataUrl),
            source: 'r.jina.ai 리더',
          };
        });
      });
  }

  /* 직접 입력 원문 → 문단 구조 */
  function parsePlainText(title, text) {
    const paragraphs = [];
    String(text || '').split(/\n+/).forEach(line => {
      const t = line.replace(/\s+/g, ' ').trim();
      if (t.length >= 14 && paragraphs.indexOf(t) === -1) paragraphs.push(t);
    });
    return {
      title: (title || '').trim() || (paragraphs[0] ? paragraphs[0].slice(0, 40) : '직접 입력한 카드뉴스'),
      paragraphs: paragraphs,
      images: [],
      source: '직접 입력',
    };
  }

  CS.Scrape = { scrapeFromUrl, parsePlainText, normalizeUrl, parseMarkdown, imageToDataURL };
})(window.CS);
