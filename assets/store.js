/* =====================================================================
   store.js — localStorage 데이터 계층 (SQLite 서버 대체)
   - 브랜드(기본 10종 시드) · 작업 세션 · 템플릿 · API 사용량 · API 키
   ===================================================================== */
window.CS = window.CS || {};

(function (CS) {
  'use strict';

  const KEY = {
    brands: 'cs_brands_v1',
    session: 'cs_session_v1',
    templates: 'cs_templates_v1',
    quota: 'cs_quota_v1',
    gemini: 'gemini_key',
  };

  /* database.py 의 DEFAULT_BRANDS 를 그대로 이식 */
  const DEFAULT_BRANDS = [
    {
      category: '여행 및 관광', name: '청춘여행기록', eng_name: 'YOUTH TRAVEL ARCHIVE',
      primary_color: '#1E3A5F', secondary_color: '#F4F1EA', accent_color: '#D96B43',
      title_font: 'Playfair Display, Noto Serif KR', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 7, preset_style: 'TRAVEL_EDITORIAL',
      watermark_text: '@youth_travel_archive', watermark_position: 'bottom-right', watermark_opacity: 0.7,
      ai_prompt: '당신은 글로벌 트래블 매거진 수석 에디터입니다. 원문의 실제 여행 동선, 장소명, 운영시간, 팁을 정확히 추출하고 원문에 없는 사실을 지어내지 마세요.',
    },
    {
      category: '경제 및 재테크', name: '이코노미 인사이트', eng_name: 'ECONOMY INSIGHT',
      primary_color: '#0F172A', secondary_color: '#F8FAFC', accent_color: '#0284C7',
      title_font: 'Pretendard, Noto Sans KR', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 7, preset_style: 'FINANCE_EDITORIAL',
      watermark_text: 'ECONOMY INSIGHT', watermark_position: 'bottom-right', watermark_opacity: 0.75,
      ai_prompt: '당신은 글로벌 경제 전문 매거진 에디터입니다. 원문의 금리, 환율, 수치, 날짜를 임의로 변경하지 말고 객관적 브리핑 문체로 작성하세요.',
    },
    {
      category: '주식 및 ETF', name: '마켓 브리프', eng_name: 'MARKET BRIEF',
      primary_color: '#111827', secondary_color: '#F3F4F6', accent_color: '#059669',
      title_font: 'Pretendard, Noto Sans KR', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 7, preset_style: 'FINANCE_EDITORIAL',
      watermark_text: 'MARKET BRIEF', watermark_position: 'bottom-right', watermark_opacity: 0.75,
      ai_prompt: '당신은 주식 및 ETF 리서치 에디터입니다. 티커, 배당률, 수익률 수치를 100% 보존하고 투자 권유 표현을 배제하세요.',
    },
    {
      category: '암호화폐', name: '크립토 펄스', eng_name: 'CRYPTO PULSE',
      primary_color: '#090D16', secondary_color: '#161E31', accent_color: '#38BDF8',
      title_font: 'Pretendard, Noto Sans KR', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 6, preset_style: 'FINANCE_EDITORIAL',
      watermark_text: 'CRYPTO PULSE', watermark_position: 'bottom-right', watermark_opacity: 0.8,
      ai_prompt: '당신은 디지털 자산 리서치 에디터입니다. 온체인 데이터와 공식 발표 내용을 정확히 반영하고 선동적 가격 전망을 금지하세요.',
    },
    {
      category: '사주 및 명리학', name: '코드명', eng_name: 'CODE MYUNG',
      primary_color: '#1C1917', secondary_color: '#F5F2EB', accent_color: '#B45309',
      title_font: 'Noto Serif KR, ChosunCentennial', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 7, preset_style: 'EASTERN_MYSTIC',
      watermark_text: 'CODE MYUNG', watermark_position: 'bottom-center', watermark_opacity: 0.7,
      ai_prompt: '당신은 동양 고전 명리학 매거진 에디터입니다. 음양오행, 십성, 대운 전문 용어를 유지하고 품격 있고 절제된 문체를 사용하세요.',
    },
    {
      category: '타로 및 운세', name: '코리디스 타로', eng_name: 'CORIDIS TAROT',
      primary_color: '#1E1B2E', secondary_color: '#F4F0F8', accent_color: '#C084FC',
      title_font: 'Cormorant Garamond, Noto Serif KR', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 6, preset_style: 'TAROT_EDITORIAL',
      watermark_text: 'CORIDIS TAROT', watermark_position: 'bottom-center', watermark_opacity: 0.75,
      ai_prompt: '당신은 유럽 정통 타로 매거진 에디터입니다. 아르카나의 상징과 심리적 성찰을 신비롭고 차분한 문체로 풀어내세요.',
    },
    {
      category: '꿈해몽', name: '몽해', eng_name: 'MONGHAE',
      primary_color: '#14242B', secondary_color: '#EFF4F5', accent_color: '#2DD4BF',
      title_font: 'Noto Serif KR', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 6, preset_style: 'EASTERN_MYSTIC',
      watermark_text: 'MONGHAE ARCHIVE', watermark_position: 'bottom-center', watermark_opacity: 0.7,
      ai_prompt: '당신은 동양 해몽학 및 무의식 상징 에디터입니다. 사물과 상황별 길흉과 심리적 암시를 차분하게 정리하세요.',
    },
    {
      category: '연애 및 심리', name: '코리디스', eng_name: 'CORIDIS',
      primary_color: '#2B2129', secondary_color: '#FAF6F5', accent_color: '#E11D48',
      title_font: 'Noto Serif KR, Pretendard', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 7, preset_style: 'RELATIONSHIP_PSYCHOLOGY',
      watermark_text: 'CORIDIS LAB', watermark_position: 'bottom-right', watermark_opacity: 0.7,
      ai_prompt: '당신은 현대 관계 심리학 전문 매거진 에디터입니다. 질문형 헤드라인, 관계 유형 분석, 핵심 인용문으로 통찰력 있게 구성하세요.',
    },
    {
      category: '연예 및 이슈', name: '스포트라이트', eng_name: 'SPOTLIGHT',
      primary_color: '#18181B', secondary_color: '#FFFFFF', accent_color: '#DC2626',
      title_font: 'Pretendard, Noto Sans KR', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 6, preset_style: 'ENTERTAINMENT_NEWS',
      watermark_text: 'SPOTLIGHT ISSUE', watermark_position: 'bottom-right', watermark_opacity: 0.8,
      ai_prompt: '당신은 프리미엄 엔터테인먼트 뉴스 에디터입니다. 타임라인과 확인된 공식 입장만을 명확한 헤드라인 스타일로 전달하세요.',
    },
    {
      category: '자유 주제', name: '에디토리얼 스튜디오', eng_name: 'EDITORIAL STUDIO',
      primary_color: '#1F2937', secondary_color: '#F9FAFB', accent_color: '#4F46E5',
      title_font: 'Pretendard, Noto Sans KR', body_font: 'Pretendard, Noto Sans KR',
      aspect_ratio: '4:5', default_slides: 6, preset_style: 'TRAVEL_EDITORIAL',
      watermark_text: 'EDITORIAL STUDIO', watermark_position: 'bottom-right', watermark_opacity: 0.7,
      ai_prompt: '당신은 다분야 매거진 수석 에디터입니다. 원문의 핵심 논지를 왜곡 없이 기승전결 구조의 카드뉴스로 재구성하세요.',
    },
  ];

  const PRESETS = [
    { id: 'TRAVEL_EDITORIAL', label: 'TRAVEL EDITORIAL (여행 매거진)' },
    { id: 'FINANCE_EDITORIAL', label: 'FINANCE EDITORIAL (경제·브리핑)' },
    { id: 'EASTERN_MYSTIC', label: 'EASTERN MYSTIC (사주·명리 한지)' },
    { id: 'TAROT_EDITORIAL', label: 'TAROT EDITORIAL (아치형 타로)' },
    { id: 'RELATIONSHIP_PSYCHOLOGY', label: 'RELATIONSHIP PSYCHOLOGY (심리·에세이)' },
    { id: 'ENTERTAINMENT_NEWS', label: 'ENTERTAINMENT NEWS (헤드라인 뉴스)' },
  ];

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      console.warn('[store] read fail', key, e);
      return fallback;
    }
  }

  function write(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  /* ---------------- 브랜드 ---------------- */
  function brands() {
    let list = read(KEY.brands, null);
    if (!Array.isArray(list) || !list.length) {
      const now = new Date().toISOString();
      list = DEFAULT_BRANDS.map((b, i) => Object.assign(
        { id: i + 1, logo_path: '', default_template_id: '', created_at: now, updated_at: now },
        b
      ));
      try { write(KEY.brands, list); } catch (e) { /* ignore */ }
    }
    return list;
  }

  function saveBrands(list) {
    write(KEY.brands, list);
  }

  function nextBrandId(list) {
    return list.reduce((m, b) => Math.max(m, Number(b.id) || 0), 0) + 1;
  }

  /* ---------------- 작업 세션 ---------------- */
  function session() {
    const s = read(KEY.session, null);
    if (!s || !Array.isArray(s.slides) || !s.slides.length) return null;
    return s;
  }

  function saveSession(data) {
    // localStorage 용량 초과 시 사진 풀 → 슬라이드 사진 순으로 덜어내며 재시도
    const attempts = [
      data,
      Object.assign({}, data, { pool: [] }),
      Object.assign({}, data, {
        pool: [],
        slides: data.slides.map(s => (String(s.image_url || '').startsWith('data:') ? Object.assign({}, s, { image_url: '' }) : s)),
      }),
    ];
    for (let i = 0; i < attempts.length; i++) {
      try {
        write(KEY.session, attempts[i]);
        return { ok: true, degraded: i > 0 };
      } catch (e) {
        // 다음 단계로
      }
    }
    return { ok: false, degraded: true };
  }

  function clearSession() {
    try { localStorage.removeItem(KEY.session); } catch (e) { /* ignore */ }
  }

  /* ---------------- 템플릿 ---------------- */
  function templates() {
    const list = read(KEY.templates, []);
    return Array.isArray(list) ? list : [];
  }

  function saveTemplates(list) {
    try {
      write(KEY.templates, list);
      return { ok: true };
    } catch (e) {
      // html 스냅샷을 제거하고 재시도
      try {
        write(KEY.templates, list.map(t => Object.assign({}, t, { html_snapshot: '' })));
        return { ok: true, degraded: true };
      } catch (e2) {
        return { ok: false };
      }
    }
  }

  /* ---------------- API 사용량 (50/일 · 1500/월) ---------------- */
  const DAILY_LIMIT = 50;
  const MONTHLY_LIMIT = 1500;

  function todayKey(d) {
    const t = d || new Date();
    const p = n => String(n).padStart(2, '0');
    return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
  }

  function quota() {
    const data = read(KEY.quota, { logs: {} });
    const logs = (data && data.logs) || {};
    const today = todayKey();
    const month = today.slice(0, 7);
    let dailyUsed = Number(logs[today] || 0);
    let monthlyUsed = 0;
    Object.keys(logs).forEach(k => { if (k.indexOf(month) === 0) monthlyUsed += Number(logs[k] || 0); });
    return {
      daily_used: dailyUsed,
      daily_limit: DAILY_LIMIT,
      monthly_used: monthlyUsed,
      monthly_limit: MONTHLY_LIMIT,
      warning: dailyUsed >= DAILY_LIMIT * 0.8 || monthlyUsed >= MONTHLY_LIMIT * 0.8,
      blocked: dailyUsed >= DAILY_LIMIT || monthlyUsed >= MONTHLY_LIMIT,
    };
  }

  function logUsage(n) {
    const data = read(KEY.quota, { logs: {} });
    const logs = (data && data.logs) || {};
    const today = todayKey();
    logs[today] = Number(logs[today] || 0) + (n || 1);
    // 3개월 이전 기록 정리
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - 3);
    Object.keys(logs).forEach(k => { if (k < todayKey(cutoff)) delete logs[k]; });
    try { write(KEY.quota, { logs }); } catch (e) { /* ignore */ }
  }

  /* ---------------- Gemini 키 ---------------- */
  function getKey() {
    try { return localStorage.getItem(KEY.gemini) || ''; } catch (e) { return ''; }
  }
  function setKey(v) {
    try {
      if (v) localStorage.setItem(KEY.gemini, v); else localStorage.removeItem(KEY.gemini);
    } catch (e) { /* ignore */ }
  }

  /* ---------------- 저장 공간 ---------------- */
  function usageBytes() {
    let total = 0;
    [KEY.brands, KEY.session, KEY.templates, KEY.quota].forEach(k => {
      try {
        const v = localStorage.getItem(k);
        if (v) total += v.length * 2;
      } catch (e) { /* ignore */ }
    });
    return total;
  }

  function wipe() {
    [KEY.brands, KEY.session, KEY.templates, KEY.quota].forEach(k => {
      try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
    });
  }

  CS.Store = {
    KEY, DEFAULT_BRANDS, PRESETS,
    brands, saveBrands, nextBrandId,
    session, saveSession, clearSession,
    templates, saveTemplates,
    quota, logUsage,
    getKey, setKey,
    usageBytes, wipe,
  };
})(window.CS);
