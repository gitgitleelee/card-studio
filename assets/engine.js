/* =====================================================================
   engine.js — 로컬 편집 엔진 (정보 밀도 스코어링 · 문단 묶음 카드)
   · API 키가 없거나 한도 초과일 때 브라우저에서 완전히 동작한다.
   · 문장 하나를 잘라 붙이던 방식을 버리고, 같은 흐름의 알찬 문장
     2~3개를 85~130자 본문으로 묶어 카드마다 정보를 꽉 채운다.
   ===================================================================== */
window.CS = window.CS || {};

(function (CS) {
  'use strict';

  /* --------------------------------------------------------------
     0. 상수 · 정규식
     -------------------------------------------------------------- */
  const ZERO_WIDTH = /[\u200b\u200c\u200d\ufeff\u00a0]/g;

  const UNIT_LIST = ['%', '퍼센트', '원', '만원', '억원', '달러', '엔', '위안', '명', '개', '곳',
    '배', '위', '단계', '시간', '분', '초', '일', '주', '개월', '월', '년', 'km', '킬로미터',
    '미터', '층', '문장', '회', '편', '점', '가지', '살', 'GB', 'MB', 'ml', 'kg'];
  const NUM_UNIT_RE = new RegExp('(\\d[\\d,.]*)\\s*(' + UNIT_LIST.join('|') + ')', 'g');

  /* 정보 밀도를 올리는 키워드 (구체적 행동·방법·비교·주의·혜택) */
  const INFO_WORDS = [
    '추천', '방법', '기준', '비교', '차이', '단계', '순서', '주의', '팁', '무료', '할인', '가격',
    '비용', '금액', '절약', '예약', '운영', '시간', '장소', '코스', '준비', '신청', '체크',
    '포인트', '혜택', '기능', '구성', '커리큘럼', '멤버십', '플랜', '구독료', '정가', '할부',
    '필요', '대신', '경우', '때문', '이유', '장점', '단점', '한계', '결과', '기록', '데이터',
    '지표', '전략', '원칙', '기간', '수수료', '세금', '계산', '비율', '숫자', '조건', '규정',
    '제공', '지원', '무제한', '선택', '교정', '피드백', '레슨', '유닛', '시나리오', '레벨',
    '초급', '중급', '왕초보', '교재', '강의', '학습', '연습', '발음', '회화', '어휘', '표현',
    '정리', '요약', '단계별', '분기', '만기', '예금', '대출', '상환', '자산', '투자', '수익',
  ];

  /* 문장 자체가 비어 있는 인사·추임새·감상 (본문에서 제외) */
  const FILLER_HINTS = [
    '안녕하세요', '반갑습니다', '이웃님', '이웃 여러분', '서로이웃', '서이추', '이웃추가',
    '구독과 좋아요', '좋아요와 댓글', '공감 눌러', '댓글 남겨', '소통해요', '맞구독',
    '포스팅을 마치', '포스팅을 마무리', '포스팅을 시작', '글을 마치', '글을 마무리',
    '이만 마치', '마치도록 하겠', '참고하세요', '참고하시면', '도움이 되셨', '도움이 되었',
    '도움 되셨', '유용하게 보셨', '읽어주셔서', '봐주셔서', '감사합니다', '고맙습니다',
    '사진 보실까요', '사진으로 보시', '사진 첨부했', '신기하죠', '좋았어요', '좋았습니다',
    '즐거웠', '재밌', '꿀잼', '대박', '최고예요', '완전 좋', '너무 좋았', '감동이',
    '무단 전재', '재배포 금지', '저작권자', 'URL 복사', '주소 복사', '본문 바로가기',
    '카테고리 이동', '블로그 홈', '이전 글', '다음 글', '관련 글', '인기 글',
  ];

  /* 감상·주관만 있는 문장을 걸러내는 신호 */
  const OPINION_HINTS = [
    '기분이 들', '생각이 들', '느낌이 들', '확신이 들', '것 같습니다', '것 같아요', '듯합니다',
    '수 없겠다', '수 없었', '아쉬웠', '아쉽', '기대했', '만족스러', '훌륭', '멋졌', '예뻤',
  ];

  const HEADING_RE = /^\s*(?:>\s*)?(?:\d{1,2}[.)]\s+|\[?\d{1,2}\]\s*[.)]?\s*|[▶●■◆▪ㅡ-]\s*)/;
  const HASHTAG_RE = /(#[^\s#]{1,20}){2,}/;
  const DATE_LINE_RE = /^\d{4}\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}/;

  const TARGET_MIN = 85;   /* 본문 최소 분량 */
  const TARGET_MAX = 138;  /* 본문 목표 최대 (캔버스 5줄 안) */
  const HARD_MAX = 156;    /* 넘기면 문장을 쉼표에서 나눈다 */

  /* --------------------------------------------------------------
     1. 문자열 유틸
     -------------------------------------------------------------- */
  function normalize(s) {
    return String(s == null ? '' : s)
      .replace(ZERO_WIDTH, ' ')
      .replace(/\*\*/g, '')
      .replace(/[_~]{2,}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hangulRatio(s) {
    const t = String(s || '');
    if (!t.length) return 0;
    const h = (t.match(/[가-힣]/g) || []).length;
    return h / t.length;
  }

  /* 문장 종결(. ! ?) 단위로만 자른다 — 소수점(3.2)은 건드리지 않음
     볼드 해제로 "…권해드립니다.아래"처럼 붙은 경우도 문장으로 분리한다 */
  function splitSentences(text) {
    const t = normalize(text);
    if (!t) return [];
    const marked = t.replace(/([.!?])(?=\s|[가-힣])/g, '$1\u0001');
    return marked.split('\u0001').map(s => s.trim()).filter(Boolean);
  }

  /* 너무 긴 문장은 쉼표·가운뎃점 경계에서 알맞은 크기로 나눈다 (중간 단어·숫자 절단 금지) */
  function splitLongSentence(sentence, max) {
    const limit = max || TARGET_MAX;
    let s = normalize(sentence);
    if (s.length <= limit) return [s];
    const pieces = [];
    let rest = s;
    let guard = 0;
    while (rest.length > limit && guard++ < 8) {
      const win = rest.slice(0, limit);
      let cut = -1;
      for (let i = win.length - 1; i >= 24; i--) {
        const ch = win.charAt(i);
        if (ch !== ',' && ch !== '·') continue;
        const prev = win.charAt(i - 1), next = win.charAt(i + 1);
        if (/\d/.test(prev) && /\d/.test(next)) continue;     /* 199,000원 같은 숫자 내부 쉼표 */
        cut = i; break;
      }
      if (cut < 24) {
        const sp = win.lastIndexOf(' ');
        if (sp >= 24) cut = sp;
      }
      if (cut < 24) break;
      pieces.push(rest.slice(0, cut).replace(/[,·\s]+$/, '').trim());
      rest = rest.slice(cut).replace(/^[,·\s]+/, '').trim();
    }
    if (rest) pieces.push(rest);
    return pieces.filter(Boolean);
  }

  /* --------------------------------------------------------------
     2. 정보 밀도 스코어링
     -------------------------------------------------------------- */
  function infoScore(text) {
    const s = normalize(text);
    if (!s) return -99;
    let score = 0;

    /* ① 숫자·단위: 가장 강한 정보 신호 */
    const units = s.match(NUM_UNIT_RE) || [];
    score += Math.min(7, units.length * 2);
    if (/\d{2,}/.test(s)) score += 1;
    if (/\d+\s*대\s*\d+/.test(s)) score += 1;

    /* ② 구체적 행동·방법·비교·혜택 키워드 */
    let hits = 0;
    for (let i = 0; i < INFO_WORDS.length; i++) {
      if (s.indexOf(INFO_WORDS[i]) !== -1) hits++;
      if (hits >= 5) break;
    }
    score += Math.min(6, hits * 1.5);

    /* ③ 문장 길이 적정성 (너무 짧으면 빈약, 너무 길면 카드에 안 들어감) */
    const len = s.length;
    if (len >= 30 && len <= 115) score += 2;
    else if (len >= 22 && len < 30) score += 0.5;
    else if (len < 20) score -= 3;
    else if (len > 150) score -= 1;

    /* ④ 인사·추임새·감상은 감점, 내용이 없으면 사실상 탈락 */
    for (let i = 0; i < FILLER_HINTS.length; i++) {
      if (s.indexOf(FILLER_HINTS[i]) !== -1) { score -= 2.5; break; }
    }
    /* 포스팅 안내·예고 문구는 정보가 아니다 */
    if (/(정리해 보겠|정리했습니다|알아보겠|살펴보겠|소개해 드리|말씀드리겠|공유해 드릴|시작해 보겠|마무리해 보겠|정리해 보았)/.test(s)) score -= 6;
    for (let i = 0; i < OPINION_HINTS.length; i++) {
      if (s.indexOf(OPINION_HINTS[i]) !== -1) { score -= 2; break; }
    }
    if (/^(정말|너무|완전|진짜|굉장히|무척|정말로)/.test(s)) score -= 1;

    /* ⑤ 안내문·저작권·해시태그·날짜는 확실히 제외 */
    if (isNoise(s)) score -= 12;

    return score;
  }

  function isNoise(raw) {
    const s = normalize(raw);
    if (!s) return true;
    if (s.length < 14) return true;
    if (HASHTAG_RE.test(s)) return true;
    if (DATE_LINE_RE.test(s)) return true;
    if (/^(이미지|사진|Image|IMG)\s*\d*/i.test(s)) return true;
    if (/^[·ㅡ\-–—\s.,!?ㅋㅎㅠㅜ~]+$/.test(s)) return true;
    if (hangulRatio(s) < 0.35) return true;                       /* 기호·영문 위주 잔여물 */
    if (/^https?:\/\//.test(s) || /(blog\.naver\.com\/(PostView|PostList|prologue|MyBlog))/.test(s)) return true;
    if (/(무단 전재|재배포 금지|저작권자|Copyright|All rights reserved)/i.test(s)) return true;
    if (/(URL 복사|주소 복사|본문 바로가기|메뉴 바로가기|카테고리 이동|블로그 홈|이웃추가|즐겨찾기)/.test(s)) return true;
    if (/(AI 활용 표시|AI 기술을 활용|게시물 작성자가)/.test(s)) return true;
    return false;
  }

  /* 문장 앞에 붙은 안내성 꼬리("위 캡처를 보시면 아시겠지만,")와 접속사("하지만", "그런데")를 떼어낸다 */
  function stripLeadingFiller(sentence) {
    let s = normalize(sentence);
    s = s.replace(/^(하지만|그런데|그래서|그러나|또한|특히|그리고|결국|다만|물론|그러면|이렇게|이번에는|참고로)\s+/, '');
    let guard = 0;
    while (guard++ < 3) {
      const m = s.match(/^([^,]{2,30}),\s([\s\S]+)$/);
      if (!m) break;
      const head = m[1];
      if (!/(보시면|보시|아시겠지만|말씀드리면|참고로|그런데|그래서|자,|먼저)/.test(head)) break;
      if (/\d/.test(head)) break;
      s = m[2].trim();
    }
    return s;
  }

  /* --------------------------------------------------------------
     3. 문단 분석 (문장 + 소제목)
     -------------------------------------------------------------- */
  function isHeadingLine(raw) {
    const s = normalize(raw);
    if (!s) return false;
    if (s.length < 8 || s.length > 70) return false;
    if (HEADING_RE.test(s) || /[?？]$/.test(s) || /^["“'][^"”']{8,40}["”']$/.test(s)) return true;
    /* 종결어미 없이 짧게 끝나는 줄은 소제목·리스트 항목로 본다 */
    if (s.length <= 45 && !/[.!?~]$/.test(s) && !/(다|요|죠|음|임|함|네|까|니까)$/.test(s)) return true;
    return false;
  }

  function cleanHeading(raw) {
    let t = normalize(raw).replace(HEADING_RE, '');
    t = t.replace(/^[①-⑳㉑-㉟]\s*/, '');
    t = t.replace(/^["“']|["”']$/g, '');
    t = t.replace(/\s*[|｜]\s*$/, '');
    t = t.replace(/\s*\([^)]*\)\s*$/, '');      /* 끝에 붙은 (쿠폰 적용가 22,500원~) 같은 꼬리 제거 */
    return t.trim();
  }

  function analyzeParagraphs(paragraphs) {
    const items = [];
    let sec = -1;
    (paragraphs || []).forEach((p, pIdx) => {
      const raw = normalize(p);
      if (!raw) return;
      if (isHeadingLine(raw)) {
        const t = cleanHeading(raw);
        if (t.length >= 8) { items.push({ text: t, pIdx: pIdx, heading: true, score: 0, sec: sec + 1 }); sec++; }
        return;
      }
      splitSentences(raw).forEach(part => {
        const text = stripLeadingFiller(part);
        if (!text) return;
        /* "(정상가 52,500원에서 …)" 같은 괄호 꼬리는 앞 문장에 붙인다 */
        if (/^[\(（]/.test(text) && items.length && !items[items.length - 1].heading) {
          const prev = items[items.length - 1];
          if ((prev.text + ' ' + text).length <= 210) { prev.text = prev.text + ' ' + text; return; }
        }
        items.push({ text: text, pIdx: pIdx, heading: false, score: infoScore(text), sec: Math.max(0, sec) });
      });
    });
    return items;
  }

  /* 노이즈 · 중복 · 빈약한 문장을 걷어내고, 문단 순서를 유지한 채 남긴다 */
  function selectSentences(items, need) {
    const seen = {};
    const pool = [];
    items.forEach(it => {
      if (it.heading) return;
      if (isNoise(it.text)) return;
      const key = it.text.slice(0, 22).replace(/\s+/g, '');
      if (seen[key]) return;
      seen[key] = true;
      pool.push(it);
    });

    const tiers = [3, 1.5, 0, -4];
    let kept = [];
    for (let i = 0; i < tiers.length; i++) {
      kept = pool.filter(it => it.score >= tiers[i]);
      if (kept.length >= Math.max(4, need * 1.6)) break;
    }
    if (!kept.length) kept = pool.slice();

    /* 내용이 적으면 점수가 낮은 문장도 끌어와 카드를 채운다 (빈약한 카드 방지) */
    const needChars = Math.max(1, need) * 80;
    let totalLen = kept.reduce((a, it) => a + it.text.length, 0);
    if (totalLen < needChars) {
      const rest = pool.filter(it => kept.indexOf(it) === -1).sort((a, b) => b.score - a.score);
      while (rest.length && totalLen < needChars) {
        const add = rest.shift();
        kept.push(add);
        totalLen += add.text.length;
      }
      kept = pool.filter(it => kept.indexOf(it) !== -1);   /* 본문 순서 유지 */
    }

    /* 긴 글: 카드에 담을 수 있는 만큼만, 점수 높은 문장을 본문 순서대로 남긴다 */
    const cap = Math.max(6, need * 6);
    if (kept.length > cap) {
      const ranked = kept.slice().sort((a, b) => b.score - a.score).slice(0, cap);
      kept = kept.filter(it => ranked.indexOf(it) !== -1);
    }

    /* 카드 분량(약 150자 × 장수)을 넘으면, 점수 높은 문장 위주로 줄인다 */
    const maxChars = Math.max(1, need) * 150;
    let sum = kept.reduce((a, it) => a + it.text.length, 0);
    if (sum > maxChars) {
      const byScore = kept.slice().sort((a, b) => b.score - a.score);
      const chosen = [];
      let acc = 0;
      byScore.forEach(it => {
        if (acc + it.text.length <= maxChars) { chosen.push(it); acc += it.text.length; }
      });
      if (chosen.length) kept = kept.filter(it => chosen.indexOf(it) !== -1);
    }
    return kept;
  }

  /* --------------------------------------------------------------
     4. 알찬 본문 묶음 (2~3문장 · 85~132자)
     -------------------------------------------------------------- */
  function chunkSentences(sentences, need) {
    const items = [];
    sentences.forEach(s => {
      const pieces = s.text.length > HARD_MAX ? splitLongSentence(s.text, TARGET_MAX) : [s.text];
      pieces.forEach((piece, pi) => {
        items.push(pi === 0 ? s : { text: piece, pIdx: s.pIdx, score: s.score - 1, sec: s.sec });
      });
    });
    if (!items.length) return [];

    const target = Math.max(1, need);
    const total = items.reduce((a, it) => a + it.text.length + 1, 0) - 1;
    const per = Math.max(72, Math.min(TARGET_MAX, Math.round(total / target)));

    let groups = partition(items, target, per);
    if (!groups || !groups.length) groups = greedyGroups(items, target, per);

    return groups.map((g, i) => ({
      text: g.map(x => x.text).join(' '),
      items: g.slice(),
      score: g.reduce((a, x) => a + x.score, 0) / g.length + Math.min(3, g.length * 0.8),
      pIdx: g[0].pIdx,
      index: i,
    }));
  }

  /* 문장 사이에서만 자르며 카드 수만큼 균등하게 나누는 DP (빈약한 카드·넘치는 카드 최소화) */
  function partition(items, target, per) {
    const n = items.length;
    if (!n) return [];
    const k = Math.min(target, n);
    const pre = [0];
    for (let i = 0; i < n; i++) pre.push(pre[i] + items[i].text.length + 1);
    const segLen = (a, b) => pre[b] - pre[a] - 1;
    const cost = L => {
      let c = Math.pow(L - per, 2);
      if (L > TARGET_MAX + 10) c += Math.pow(L - (TARGET_MAX + 10), 2) * 6;
      if (L < 55) c += Math.pow(55 - L, 2) * 2;
      return c;
    };

    const INF = 1e18;
    const secs = items.map(it => (it.sec == null ? 0 : it.sec));
    const dp = [], cut = [];
    for (let a = 0; a <= k; a++) {
      dp.push(new Array(n + 1).fill(INF));
      cut.push(new Array(n + 1).fill(-1));
    }
    dp[0][0] = 0;
    for (let g = 1; g <= k; g++) {
      for (let i = g; i <= n - (k - g); i++) {
        for (let j = g - 1; j < i; j++) {
          if (dp[g - 1][j] === INF) continue;
          let c = dp[g - 1][j] + cost(segLen(j, i));
          for (let x = j + 1; x < i; x++) {
            if (secs[x] !== secs[j]) { c += 4000; break; }   /* 소제목(섹션) 경계를 넘지 않게 */
          }
          if (c < dp[g][i]) { dp[g][i] = c; cut[g][i] = j; }
        }
      }
    }
    if (dp[k][n] === INF) return null;

    const groups = [];
    let i = n;
    for (let g = k; g >= 1; g--) {
      const j = cut[g][i];
      if (j < 0) return null;
      groups.push(items.slice(j, i));
      i = j;
    }
    groups.reverse();
    return groups;
  }

  /* DP가 실패할 때의 순차 그룹핑 (폴백) */
  function greedyGroups(items, target, per) {
    const groups = [];
    let cur = [], curLen = 0;
    const close = () => { if (cur.length) { groups.push(cur); cur = []; curLen = 0; } };
    items.forEach(it => {
      if (!cur.length) { cur.push(it); curLen = it.text.length; return; }
      const add = curLen + 1 + it.text.length;
      if (add <= per + 6 || (curLen < TARGET_MIN && add <= TARGET_MAX)) { cur.push(it); curLen = add; return; }
      close();
      cur.push(it); curLen = it.text.length;
    });
    close();
    return groups;
  }

  /* --------------------------------------------------------------
     5. 헤드라인 · 통계 배지
     -------------------------------------------------------------- */
  const CONNECTORS = /^(그런데|그래서|그러나|하지만|또한|특히|그리고|결국|이렇게|이번|직접|제가|저는|여기서|먼저|다시|바로|사실|물론|아무튼|그래도|그러면|즉|만약|다만|물론)\s+/;

  const DANGLING_TAIL = ['있', '없', '하', '한', '된', '될', '할', '위한', '같은', '많은', '적', '들', '및', '그', '저', '것', '때', '중', '등', '수', '좀', '잘', '안', '못', '더', '다', '고', '며', '든', '면'];

  function dropDanglingTail(s) {
    const parts = String(s || '').split(' ');
    let guard = 0;
    while (parts.length > 1 && guard++ < 4) {
      const last = parts[parts.length - 1];
      if (DANGLING_TAIL.indexOf(last) !== -1 || /^(있|없|하|되|위하|같|많|적)(는|은|던|면|고|며)$/.test(last)) parts.pop();
      else break;
    }
    return parts.join(' ');
  }

  function tidyEnd(t) {
    const orig = String(t || '').replace(/[\s,·:;.!?~\-→>]+$/g, '').trim();
    let s = orig;
    s = dropDanglingTail(s);
    let guard = 0;
    while (guard++ < 2) {
      const before = s;
      /* 한 글자 주격·목적격 조사는 명사 끝과 구분이 어려워 떼지 않는다 (정상가·디톡스테이) */
      s = s.replace(/(에서|에게|으로|이며|하고|해서|보다|부터|까지|처럼|에|로|의|와|과)$/, '').trim();
      s = s.replace(/[\s,·:;]+$/g, '');
      if (s === before) break;
    }
    s = dropDanglingTail(s);
    /* 조사 제거로 제목이 너무 짧아지면 원문 유지 */
    if (s.length < 10 && orig.length >= 10) return orig;
    return s;
  }

  /* 공백 포함 max자 안에서 단어·구절 단위로만 자른다 (괄호·숫자 중간 금지) */
  function balanceParens(s, at) {
    const head = s.slice(0, at);
    const open = (head.match(/\(/g) || []).length;
    const close = (head.match(/\)/g) || []).length;
    if (open === close) return at;
    const lastOpen = head.lastIndexOf('(');
    const closeAfter = s.indexOf(')', at);
    if (lastOpen >= 0 && closeAfter >= 0 && closeAfter - at <= 10) return closeAfter + 1;
    return lastOpen > 6 ? lastOpen : at;
  }

  function trimHeadline(text, max) {
    let s = normalize(text).replace(CONNECTORS, '').trim();
    s = s.replace(/^["“'(\[]+/, '').replace(/["”')\]]+$/, '').trim();
    const limit = max || 26;
    if (s.length > limit) {
      const cut = s.slice(0, limit + 1);
      let at = -1;
      ['?', '!', '·', ',', ':', '—'].forEach(ch => {
        const i = cut.lastIndexOf(ch);
        if (i < 9 || i <= at) return;
        if (ch === ',' && /\d/.test(cut.charAt(i - 1)) && /\d/.test(cut.charAt(i + 1))) return;  /* 52,500 */
        at = i;
      });
      if (at < 9) {
        const sp = cut.slice(0, limit).lastIndexOf(' ');
        at = sp >= 9 ? sp : limit;
      }
      at = balanceParens(s, at);
      s = s.slice(0, at);
    }
    /* 제목에 문장 마침표가 섞이면 문장 경계에서 끊는다 */
    const dot = s.indexOf('. ');
    if (dot >= 10) s = s.slice(0, dot);
    if (/\([^)]*$/.test(s)) s = s.replace(/\s*\([^)]*$/, '');
    /* 따옴표가 짝이 안 맞으면 떼어낸다 */
    ["'", '"'].forEach(q => {
      if ((s.split(q).length - 1) % 2 !== 1) return;
      if (s.charAt(0) === q) s = s.slice(1);
      else if (s.charAt(s.length - 1) === q) s = s.slice(0, -1);
      else s = s.replace(q, '');
    });
    return tidyEnd(s);
  }

  /* 숫자 내부 쉼표(199,000)는 자르지 않고, 절 경계에서만 나눈다 */
  function splitClauses(s) {
    const out = [];
    let buf = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s.charAt(i);
      const prev = s.charAt(i - 1), next = s.charAt(i + 1);
      if (ch === ',' && /\d/.test(prev) && /\d/.test(next)) { buf += ch; continue; }
      if (ch === ',' || ch === '?') { out.push(buf); buf = ''; continue; }
      if (ch === '·' && /\s/.test(prev) && /\s/.test(next)) { out.push(buf); buf = ''; continue; }
      buf += ch;
    }
    out.push(buf);
    return out.map(p => p.trim()).filter(Boolean);
  }

  /* 제목 후보: 숫자·키워드가 가장 많은 절(節)을 고른다 */
  function bestClause(text) {
    const s = normalize(text);
    const parts = splitClauses(s).filter(p => p.length >= 8);
    if (!parts.length) return s;
    let best = parts[0], bestScore = -99;
    parts.forEach(p => {
      let sc = infoScore(p) + Math.min(3, p.length / 12);
      if (sc > bestScore) { bestScore = sc; best = p; }
    });
    return best;
  }

  /* 주어부 추출: "현지인들이 추천한 식당은 오후 세 시부터…" → "현지인들이 추천한 식당"
     서술어 어미("…보이는"·"…하는")를 주어로 오인하지 않도록 형태를 걸러낸다. */
  const VERB_STEM_BEFORE = '하되있없같많보쓰오지나주받이좋싶걸먹살갈올못있';

  function subjectPhrase(clause) {
    const s = normalize(clause);
    const re = /(은|는|을|를)(?=\s|$)/g;
    const marks = [];
    let m;
    while ((m = re.exec(s)) !== null) marks.push({ at: m.index, mark: m[1] });
    let best = '';
    marks.forEach(o => {
      const head = s.slice(0, o.at).trim();
      if (head.length < 8 || head.length > 26 || head.length <= best.length) return;
      const lastWord = head.split(' ').pop() || '';
      if (lastWord.length < 2) return;
      if ((o.mark === '는' || o.mark === '은') && VERB_STEM_BEFORE.indexOf(lastWord.charAt(lastWord.length - 1)) !== -1) return;
      if (/(이는|하는|되는|있는|없는|같은|많은|적인)$/.test(head)) return;
      best = head;
    });
    return tidyEnd(best);
  }

  /* 소제목이 있으면 그대로, 없으면 묶음 안에서 가장 알찬 구절로 */
  function headlineFor(chunk, heading) {
    if (heading) {
      const h = cleanHeading(heading);
      if (h.length >= 8) {
        const q = h.search(/[?!]/);
        if (q > 0) {
          const front = h.slice(0, q).trim();
          const back = h.slice(q + 1).trim();
          const frontOk = front.length >= 10 && front.length <= 26;
          const backOk = back.length >= 12 && back.length <= 26;
          if (frontOk && (!backOk || /\d/.test(front))) return trimHeadline(front, 24);
          if (backOk) return trimHeadline(back, 24);
          if ((front || back).length >= 10) return trimHeadline(front || back, 24);
        } else {
          const t = trimHeadline(h, 24);
          if (t.length >= 10) return t;
        }
      }
    }

    /* ① 각 문장의 주어부·핵심 절을 후보로 모은다 */
    const cands = [];
    chunk.items.forEach(it => {
      const clause = bestClause(it.text);
      const subj = subjectPhrase(clause);
      if (subj.length >= 8) cands.push({ text: subj, score: infoScore(it.text) + 3 });
      const trimmed = trimHeadline(clause, 24);
      if (trimmed.length >= 8) cands.push({ text: trimmed, score: infoScore(it.text) });
    });
    let best = null;
    cands.forEach(c => {
      if (c.text.length < 8 || c.text.length > 26) return;
      if (c.text.indexOf('. ') !== -1) return;
      let sc = c.score + (c.text.length >= 12 && c.text.length <= 26 ? 1.5 : 0);
      if (/(습니다|입니다|됩니다|합니다|해요|이죠|거든요|는데요|였다|이다)$/.test(c.text)) sc -= 1.5;
      if (!best || sc > best.score) best = { text: c.text, score: sc };
    });
    if (best) return tidyEnd(best.text) || '핵심 포인트';

    const source = bestClause(chunk.text);
    return trimHeadline(source, 24) || '핵심 포인트';
  }

  /* 소제목은 본문 순서대로 소비한다 — 앞 카드에 붙은 소제목은 다시 쓰지 않는다 */
  function assignHeadings(chunks, items) {
    const list = [];
    items.forEach((it, i) => { if (it.heading) list.push({ text: it.text, pIdx: it.pIdx, at: i }); });
    const used = {};
    return chunks.map(chunk => {
      let pick = -1;
      for (let i = 0; i < list.length; i++) {
        if (list[i].pIdx <= chunk.pIdx) pick = i;
        else break;
      }
      if (pick >= 0 && !used[pick]) { used[pick] = true; return list[pick].text; }
      return null;
    });
  }

  /* set: 한 번 쓴 제목은 다시 쓰지 않아 카드마다 제목이 겹치지 않게 */
  function headlineForChunk(chunk, heading, used) {
    let title = headlineFor(chunk, heading);
    let guard = 0;
    while (used[title] && guard++ < 4) title = trimHeadline(title + ' 정리', 26);
    used[title] = true;
    return title;
  }

  /* 배지: 카드 안의 가장 강한 숫자 1~2개 (예: "108분 · 480문장") */
  function statFor(chunk) {
    const found = [];
    const text = chunk.text;
    const re = new RegExp(NUM_UNIT_RE.source, 'g');
    let m;
    while ((m = re.exec(text)) !== null) {
      const start = m.index;
      const prev = start > 0 ? text.charAt(start - 1) : '';
      if (/[\d,]/.test(prev)) continue;                 /* 199,000원의 “000원” 같은 조각 제외 */
      const label = m[1] + m[2];
      if (found.indexOf(label) === -1) found.push(label);
      if (found.length >= 2) break;
    }
    if (!found.length) return '';
    const joined = found.join(' · ');
    return joined.length <= 22 ? joined : found[0];
  }

  /* 헤드라인이 2줄(약 22~26자) 안에 깔끔하게 떨어지도록 정제 */
  function makeCleanHeadline(text) {
    let clean = normalize(text).replace(/\([^)]*\)/g, '').trim();
    clean = clean.replace(/^["“'(\[]+|["”')\]]+$/g, '').trim();
    if (clean.length <= 26) return tidyEnd(clean);
    return trimHeadline(clean, 24);
  }

  /* --------------------------------------------------------------
     6. 디자인 기본값
     -------------------------------------------------------------- */
  function luminance(hexColor) {
    let c = String(hexColor || '#ffffff').replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    const r = parseInt(c.slice(0, 2), 16) / 255;
    const g = parseInt(c.slice(2, 4), 16) / 255;
    const b = parseInt(c.slice(4, 6), 16) / 255;
    if (isNaN(r) || isNaN(g) || isNaN(b)) return 1;
    const lin = v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  /* 사진이 카드 전체를 덮는 프리셋은 TRAVEL 뿐이다 */
  function isFullBleed(slide, brand) {
    return Boolean(slide && slide.image_url && slide.bg_mode === 'photo_full'
      && brand && brand.preset_style === 'TRAVEL_EDITORIAL');
  }

  function autoTextColors(brand, slide) {
    const brandBg = brand ? brand.secondary_color : '#F4F1EA';
    const dark = isFullBleed(slide, brand) || luminance(brandBg) < 0.16;
    return dark
      ? { title: '#FFFFFF', body: '#FFFFFF' }
      : { title: (brand && brand.primary_color) || '#1E3A5F', body: (brand && brand.primary_color) || '#1E3A5F' };
  }

  function ensureSlideDesign(slide, brand) {
    if (!slide.design) {
      const colors = autoTextColors(brand, slide);
      slide.design = {
        badge_style: 'hidden',
        show_page_num: false,
        show_accent_bar: true,
        show_footer: true,
        footer_right_text: '',
        title_font: "'Pretendard', sans-serif",
        body_font: "'Pretendard', sans-serif",
        title_color: colors.title,
        body_color: colors.body,
        accent_color: brand ? brand.accent_color : '#D96B43',
        bg_color: brand ? brand.secondary_color : '#F4F1EA',
        text_align: 'left',
        padding: 36,
      };
    }
    return slide.design;
  }

  function baseSlide(over) {
    return Object.assign({
      badge: '', title: '', body: '', highlight_stat: '',
      image_url: '', bg_mode: 'solid', overlay_opacity: 0.72,
      title_size: 27, body_size: 14, pos_x: 0, pos_y: 0,
    }, over || {});
  }

  /* --------------------------------------------------------------
     7. 프리셋 샘플 2장
     -------------------------------------------------------------- */
  function buildDefaultSampleSlides(brand) {
    const SAMPLES = {
      TRAVEL_EDITORIAL: {
        title: '도시의 가장 고요한 아침을 걷는 로컬 산책',
        body: '관광객이 몰리기 전 이른 아침, 현지인들이 사랑하는 골목과 전망 포인트를 따라가 봅니다.',
        stat: 'AM 07:30 · LOCAL ROUTE',
        img: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=900&q=80',
        bg_mode: 'photo_full',
      },
      FINANCE_EDITORIAL: {
        title: '금리 변곡점에서 점검할 자산 배분 3원칙',
        body: '물가 지표와 실질 금리 추이를 데이터로 비교하고, 현금 흐름을 지키는 포트폴리오 전략을 정리합니다.',
        stat: '+4.25% YIELD INDEX',
        img: '',
        bg_mode: 'solid',
      },
      EASTERN_MYSTIC: {
        title: '계절의 기운이 바뀔 때 내 사주의 균형을 읽는 법',
        body: '화(火)와 수(水)의 조화가 무너질 때 나타나는 신호와, 일상의 리듬을 되찾는 명리학적 처방을 살펴봅니다.',
        stat: '陰陽五行 · 丙火',
        img: '',
        bg_mode: 'solid',
      },
      TAROT_EDITORIAL: {
        title: '별(The Star) 카드가 전하는 내면의 회복과 확신',
        body: '어두운 밤을 지나 희망의 물을 붓는 상징을 통해 지금 당신에게 필요한 방향을 비춥니다.',
        stat: 'ARCANA XVII',
        img: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=900&q=80',
        bg_mode: 'photo_split',
      },
      RELATIONSHIP_PSYCHOLOGY: {
        title: '“왜 우리는 가까워질수록 더 불안해질까?”',
        body: '회피형과 불안형이 반복하는 대화 패턴을 분석하고, 건강한 거리감을 만드는 질문법을 제안합니다.',
        stat: 'ATTACHMENT & MIND',
        img: '',
        bg_mode: 'solid',
      },
      ENTERTAINMENT_NEWS: {
        title: '공개 직후 글로벌 차트 1위, 화제작 비하인드 총정리',
        body: '제작진이 밝힌 캐스팅 비화부터 시청자들이 열광한 명장면 타임라인까지 핵심 이슈만 빠르게 짚어봅니다.',
        stat: 'GLOBAL TOP #1',
        img: 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=900&q=80',
        bg_mode: 'photo_split',
      },
    };

    const s = SAMPLES[brand.preset_style] || SAMPLES.TRAVEL_EDITORIAL;
    const slides = [
      baseSlide({
        page: 1, badge: brand.name, title: s.title, body: s.body, highlight_stat: s.stat,
        image_url: s.img, bg_mode: s.bg_mode, overlay_opacity: 0.72, title_size: 31, body_size: 14,
      }),
      baseSlide({
        page: 2, badge: '',
        title: '카드를 보면서 사진과 글을 바로 바꿀 수 있어요',
        body: '카드 아래 사진을 누르면 이 장의 배경 사진이 바뀌고, 제목·본문은 그 자리에서 고칠 수 있습니다.',
        highlight_stat: 'CUSTOM STUDIO',
        image_url: s.img, bg_mode: s.img ? 'photo_split' : 'solid', overlay_opacity: 0.65,
        title_size: 25, body_size: 14,
      }),
    ];
    slides.forEach(sl => ensureSlideDesign(sl, brand));
    return slides;
  }

  /* --------------------------------------------------------------
     8. 카드뉴스 구성 (표지 → 핵심 포인트 → 마무리 체크리스트)
     -------------------------------------------------------------- */
  function buildLocalEditorialSlides(brand, scraped, slideCount) {
    const count = Math.max(5, Math.min(10, slideCount || brand.default_slides || 7));
    const images = scraped.images || [];
    const items = analyzeParagraphs(scraped.paragraphs);
    const bodyNeeded = count - 2;

    /* 표지 문구 + 본문 카드 분량 */
    const sentences = selectSentences(items, bodyNeeded);
    const chunks = chunkSentences(sentences, bodyNeeded + 1);

    const coverTitle = makeCleanHeadline(scraped.title) || brand.name;

    /* 표지 요약: 앞쪽 묶음 중 최고점의 55% 이상이면 가장 앞의 것, 없으면 가장 알찬 것 */
    let maxScore = 0;
    chunks.forEach(c => { if (c.score > maxScore) maxScore = c.score; });
    let coverChunk = null;
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].score >= maxScore * 0.55) { coverChunk = chunks[i]; break; }
    }
    if (!coverChunk) chunks.forEach(c => { if (!coverChunk || c.score > coverChunk.score) coverChunk = c; });
    let coverBody = coverChunk ? capBody(coverChunk.text) : '';
    if (!coverBody) coverBody = makeFallbackBody(items, brand);

    const slides = [baseSlide({
      page: 1,
      badge: '',
      title: coverTitle,
      body: coverBody,
      highlight_stat: brand.eng_name || brand.category || '',
      image_url: images[0] || '',
      bg_mode: images.length ? 'photo_full' : 'solid',
      overlay_opacity: 0.72,
      title_size: 31,
      body_size: 14,
    })];

    /* 본문 카드: 표지에 쓴 묶음은 건너뛰고 나머지를 순서대로 */
    const usedTitles = {};
    const bodyChunks = chunks.filter(c => c !== coverChunk);
    const headings = assignHeadings(bodyChunks, items);
    const slidesBody = [];

    for (let i = 0; i < bodyNeeded; i++) {
      const chunk = bodyChunks[i];
      const imgUrl = images.length ? images[(i + 1) % images.length] : '';
      let title;
      let body;
      let stat;
      if (chunk) {
        title = headlineForChunk(chunk, headings[i], usedTitles);
        body = capBody(chunk.text);
        stat = statFor(chunk);
      } else {
        /* 원문이 짧아 묶음이 모자라면 표지 요약의 문장을 나눠 재사용 */
        const fallback = splitSentences(coverBody);
        const piece = fallback[i % Math.max(1, fallback.length)] || coverBody;
        title = trimHeadline(piece, 24) || ('포인트 ' + (i + 1));
        body = capBody(piece);
        stat = '';
      }
      slidesBody.push({ title, body, stat, imgUrl });
    }

    slidesBody.forEach((b, i) => {
      slides.push(baseSlide({
        page: i + 2,
        badge: '',
        title: b.title,
        body: b.body,
        highlight_stat: b.stat || ('POINT ' + String(i + 1).padStart(2, '0')),
        image_url: b.imgUrl,
        bg_mode: b.imgUrl ? 'photo_full' : 'solid',
        overlay_opacity: 0.72,
        title_size: 27,
        body_size: 14,
      }));
    });

    /* 마무리: 앞선 카드의 제목을 체크리스트로 정리 */
    const bullets = slidesBody
      .map(b => b.title)
      .filter(t => t && t.length >= 6)
      .slice(0, 3)
      .map(t => '· ' + trimHeadline(t, 24));
    const closingBody = bullets.length
      ? bullets.join('\n')
      : '· 원문에서 다룬 핵심 내용을 정리했습니다.\n· 저장해 두고 필요할 때 다시 확인해 보세요.';

    slides.push(baseSlide({
      page: count,
      badge: '',
      title: brand.name + ' 핵심 정리',
      body: closingBody,
      highlight_stat: brand.watermark_text || brand.eng_name || '',
      image_url: images.length ? images[images.length - 1] : '',
      bg_mode: images.length ? 'photo_full' : 'solid',
      overlay_opacity: 0.78,
      title_size: 28,
      body_size: 14,
    }));

    const out = slides.slice(0, count);
    out.forEach((sl, i) => { sl.page = i + 1; ensureSlideDesign(sl, brand); });
    return out;
  }

  /* 본문이 너무 길면 문장 단위로 자른다 — 문장을 중간에서 끊지 않는다 */
  function capBody(text) {
    const t = normalize(text);
    const SOFT_CAP = 158;
    const HARD_CAP = 170;
    if (t.length <= SOFT_CAP) return t;
    const parts = splitSentences(t);
    let out = '';
    for (let i = 0; i < parts.length; i++) {
      const next = out ? out + ' ' + parts[i] : parts[i];
      if (next.length <= SOFT_CAP) { out = next; continue; }
      if (!out && next.length > SOFT_CAP) {
        /* 한 문장이 너무 길면 쉼표 경계에서만 자른다 */
        const pieces = splitLongSentence(next, SOFT_CAP);
        return pieces[0] || next.slice(0, SOFT_CAP);
      }
      /* 앞 문장이 아직 빈약하면 한 문장 더 (레이아웃 한계 안에서) */
      if (next.length <= HARD_CAP && out.length < TARGET_MIN) { out = next; continue; }
      break;
    }
    return out || parts[0] || t.slice(0, SOFT_CAP);
  }

  function makeFallbackBody(items, brand) {
    const texts = (items || []).filter(i => !i.heading && !isNoise(i.text)).slice(0, 2).map(i => i.text);
    if (texts.length) return capBody(texts.join(' '));
    return brand.name + '에서 정리한 핵심 내용을 ' + '한 장씩 확인해 보세요.';
  }

  /* --------------------------------------------------------------
     9. 엔진 테스트용 샘플 원문 (프리셋별)
     -------------------------------------------------------------- */
  const SAMPLE_ARTICLES = {
    TRAVEL_EDITORIAL: {
      title: '비 오는 날 더 좋은 항구 도시, 오후 세 시의 산책 코스',
      paragraphs: [
        '시내 중심에서 도보 12분 거리에 있는 언덕길은 경사가 완만해 우산을 들고도 부담 없이 오를 수 있다. 중간 지점의 작은 전망대에서는 항구 전체가 한눈에 들어온다.',
        '현지인들이 추천한 식당은 오후 세 시부터 브레이크 타임이 끝나 다시 문을 연다. 이 시간에 맞춰 들어가면 대기 없이 창가 자리를 잡을 수 있다.',
        '골목 안쪽에는 1960년대에 지어진 창고를 개조한 서점이 있다. 2층 창가 좌석에서 내려다보는 지붕의 물줄기가 이 동네에서 가장 오래된 풍경이라고 한다.',
        '비가 그친 뒤 30분이 지나면 돌바닥이 마르기 시작한다. 그때 다시 골목으로 나오면 젖은 도시에서만 보이는 색이 사라지기 전에 마지막 장면을 담을 수 있다.',
        '이 코스는 총 3.2킬로미터로, 천천히 걸으면 두 시간 남짓 걸린다. 우산과 미끄러지지 않는 신발만 챙기면 준비는 충분하다.',
        '항구 근처 주차장은 주말 오후에 만차가 되기 쉽다. 대중교통으로 이동해 중앙 시장 앞에서 내리는 편이 훨씬 빠르다.',
        '돌아오는 길에 들른 작은 빵집은 오후 다섯 시에 마지막 빵이 나온다. 이 시간을 놓치면 다음 날 아침까지 기다려야 한다.',
      ],
    },
    FINANCE_EDITORIAL: {
      title: '금리 인하 신호가 나왔을 때 점검할 세 가지 숫자',
      paragraphs: [
        '첫 번째로 확인할 숫자는 월 상환액 대비 소득 비율이다. 이 비율이 30퍼센트를 넘으면 금리가 조금만 올라도 생활이 흔들린다.',
        '두 번째는 예금과 적금의 평균 만기다. 금리 인하가 시작되면 재예치 금리가 낮아지므로 만기를 분산해 두는 편이 유리하다.',
        '세 번째는 비상자금이다. 생활비 6개월분을 현금성 자산으로 남겨 두면 급한 지출에도 투자 계획을 깨지 않는다.',
        '지표는 한 번에 하나만 보면 오해하기 쉽다. 물가 상승률과 실질 금리를 나란히 두고 보면 현재 금리가 실제로 높은지 판단할 수 있다.',
        '전문가들은 포트폴리오를 한 번에 바꾸기보다 3개월 단위로 나눠 조정하라고 조언한다. 시점을 나누면 판단이 틀렸을 때 손실도 나뉜다.',
        '수익률만 보고 상품을 고르면 수수료와 세금을 놓치기 쉽다. 실제로 손에 남는 금액을 기준으로 비교해야 한다.',
        '결국 금리 국면에서 가장 중요한 것은 속도가 아니라 순서다. 비상자금을 먼저 채우고, 그다음 만기를 조정하는 순서면 충분하다.',
      ],
    },
    EASTERN_MYSTIC: {
      title: '계절이 바뀌는 문턱에서 사주의 균형을 읽는 법',
      paragraphs: [
        '사주에서 계절의 변화는 단순한 날씨가 아니라 기운의 흐름을 뜻한다. 봄에서 여름으로 넘어가는 문턱에서는 화(火)의 기운이 강해진다.',
        '이 시기에 몸이 쉽게 지치고 잠이 얕아진다면 오행의 균형이 흔들렸을 가능성이 있다. 특히 수(水)의 기운이 약한 사람에게 이런 신호가 자주 나타난다.',
        '명리학에서는 부족한 기운을 채우기보다 넘치는 기운을 덜어내는 쪽을 먼저 본다. 화가 강한 사람은 저녁의 자극을 줄이는 것이 처방이 된다.',
        '일상의 리듬을 되찾는 가장 단순한 방법은 잠드는 시간을 일정하게 유지하는 것이다. 자정을 넘겨 잠들면 다음 날의 판단이 흐려진다.',
        '음식은 계절에 맞춰 고르는 것이 좋다. 여름의 문턱에서는 따뜻한 성질의 음식보다 수분이 많은 재료가 몸의 열을 다스린다.',
        '대운의 흐름이 바뀌는 해에는 선택의 폭이 넓어지는 대신 판단이 흔들리기 쉽다. 큰 결정은 한 번에 하지 말고 세 번에 나눠 확인하는 습관이 도움이 된다.',
        '사주는 정해진 답을 주는 도구가 아니라 지금의 흐름을 알아차리게 하는 거울이다. 흐름을 알면 같은 상황에서도 선택이 달라진다.',
      ],
    },
    TAROT_EDITORIAL: {
      title: '별 카드가 말하는 회복의 시간, 지금 필요한 한 걸음',
      paragraphs: [
        '별(Arcana XVII)은 어두운 밤이 끝난 뒤에 오는 카드다. 탑이 무너진 자리에서 다시 물을 붓는 사람의 모습이 이 카드의 중심에 있다.',
        '이 카드가 나올 때 가장 먼저 읽는 것은 회복의 방향이다. 아직 끝나지 않은 일에 대한 미련이 남아 있다면, 그것을 정리하는 것이 시작점이 된다.',
        '별은 희망을 말하지만 동시에 인내를 요구한다. 별빛은 멀리 있기 때문에 오늘 바로 결과를 보여주지 않는다.',
        '질문자가 관계의 회복을 묻는다면 이 카드는 상대의 마음보다 자신의 회복을 먼저 보라고 답한다. 자신이 회복되면 관계의 모양도 달라진다.',
        '일의 흐름을 묻는다면 지금은 결과를 재촉할 때가 아니라 준비를 마무리할 때다. 남은 정리와 점검이 다음 문을 연다.',
        '이 카드와 함께 마법사가 나오면 말과 글이 힘을 갖는 시기다. 미뤄 둔 연락이나 제안을 지금 꺼내도 좋다.',
        '반대로 달이 함께 나오면 불안이 판단을 흐리고 있다는 신호다. 중요한 결정은 하루 미루고 아침에 다시 보는 편이 안전하다.',
      ],
    },
    RELATIONSHIP_PSYCHOLOGY: {
      title: '가까워질수록 불안해지는 사람들의 대화 패턴',
      paragraphs: [
        '관계가 가까워질수록 불안이 커지는 사람들이 있다. 이들은 상대가 조금만 늦게 답해도 거절을 예상하고 먼저 마음을 닫는다.',
        '이런 패턴은 애착 이론에서 불안형 반응으로 설명된다. 친밀감이 높아질수록 상실의 가능성도 함께 커지기 때문이다.',
        '반대편에는 회피형 반응이 있다. 감정이 깊어지는 순간 거리를 두고 혼자만의 시간을 찾는다. 두 유형이 만나면 같은 대화가 반복된다.',
        '불안형은 확인을 요구하고, 회피형은 그 요구를 압박으로 느낀다. 확인이 늘어날수록 회피도 늘어나는 악순환이 여기서 만들어진다.',
        '이 반복을 끊는 첫 단계는 감정과 사실을 분리해 말하는 것이다. 서운함을 사실처럼 말하면 상대는 반박할 거리를 찾는다.',
        '두 번째는 거리감을 협상하는 것이다. 혼자 있는 시간이 필요한 사람과 대화가 필요한 사람이 각자의 몫을 정하면 갈등이 줄어든다.',
        '질문을 바꾸는 것도 방법이다. 왜 답이 늦었냐고 묻는 대신 지금 어떤 상황이었는지 묻으면 방어가 줄어든다.',
      ],
    },
    ENTERTAINMENT_NEWS: {
      title: '공개 첫 주 만에 기록을 바꾼 화제작, 핵심 장면 정리',
      paragraphs: [
        '첫 화의 도입부는 3분짜리 단일 촬영으로 구성됐다. 제작진은 이 장면을 위해 사전 리허설을 열두 번 진행했다고 밝혔다.',
        '캐스팅 비화도 화제다. 주연 배우는 오디션 당시 대본 없이 즉석 연기를 했고, 그 장면이 그대로 작품에 남았다는 설명이다.',
        '시청자들이 가장 많이 언급한 장면은 4화의 식탁 대화다. 대사 없이 이어지는 90초의 침묵이 인물의 감정을 대신 전한다.',
        '음악감독은 이 장면에 현악기를 쓰지 않으려 했다고 전했다. 대신 주방의 생활 소리를 그대로 남겨 긴장을 만들었다.',
        '해외 반응에서는 자막의 번역 차이를 두고 의견이 갈렸다. 제작사는 공식 입장을 통해 원문의 뉘앙스를 살린 방향이라고 설명했다.',
        '후속 시즌에 대해서는 아직 확정된 바가 없다. 제작사는 시나리오 작업 여부만 확인해 줄 수 있다는 입장이다.',
        '이 작품의 기록은 다음 주가 지나야 정확히 판단할 수 있다. 첫 주의 반응이 오래가는지가 관건이다.',
      ],
    },
  };

  CS.Engine = {
    /* 기존 공개 API */
    splitCompleteSentences: function (paragraphs) {
      const out = [];
      const items = analyzeParagraphs(paragraphs);
      items.forEach(i => { if (!i.heading && !isNoise(i.text) && i.text.length <= 160 && out.indexOf(i.text) === -1) out.push(i.text); });
      return out;
    },
    makeCleanHeadline,
    ensureSlideDesign,
    autoTextColors,
    isFullBleed,
    buildDefaultSampleSlides,
    buildLocalEditorialSlides,
    SAMPLE_ARTICLES,
    baseSlide,
    /* 새 엔진 내부 (테스트 · 진단용) */
    analyzeParagraphs,
    selectSentences,
    chunkSentences,
    infoScore,
    isNoise,
    headlineFor,
    subjectPhrase,
    trimHeadline,
    statFor,
    capBody,
  };
})(window.CS);
