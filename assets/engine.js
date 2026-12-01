/* =====================================================================
   engine.js — app/ai_engine.py 의 로컬 완결문장 엔진 + 슬라이드 디자인 기본값
   (API 키가 없거나 한도 초과일 때 브라우저에서 동일하게 동작)
   ===================================================================== */
window.CS = window.CS || {};

(function (CS) {
  'use strict';

  const LIMIT_RE = /(\d+[.,]?\d*\s*(?:%|원|달러|명|배|위|단계|월|일|시|분|개|곳))/;

  /* 문장이 중간에 절대 잘리지 않도록 종결어미 단위로만 분리 */
  function splitCompleteSentences(paragraphs) {
    const sentences = [];
    (paragraphs || []).forEach(p => {
      const marked = String(p).replace(/([.!?다요죠])\s+/g, '$1\u0001');
      marked.split('\u0001').forEach(raw => {
        const s = raw.trim();
        if (s.length >= 14 && s.length <= 85 && sentences.indexOf(s) === -1) sentences.push(s);
      });
    });
    return sentences;
  }

  /* 헤드라인이 2줄(약 22~26자) 안에 깔끔하게 떨어지도록 정제 */
  function makeCleanHeadline(text) {
    const clean = String(text || '').replace(/\([^)]*\)/g, '').trim();
    if (clean.length <= 26) return clean;
    const cut = clean.slice(0, 26);
    // 쉼표·가운댓점·물음표 뒤에서 끊으면 단어 중간이 잘리지 않음
    const sep = Math.max(cut.lastIndexOf(','), cut.lastIndexOf('·'), cut.lastIndexOf('?'), cut.lastIndexOf('!'));
    if (sep >= 8) return cut.slice(0, sep).replace(/[,·?!]$/, '').trim();
    const lastSpace = cut.lastIndexOf(' ');
    if (lastSpace >= 12) return cut.slice(0, lastSpace).trim();
    return cut.trim();
  }

  /* 배경 밝기로 기본 글자색을 정한다 (밝은 배경에 흰 글자가 깔리는 문제 방지) */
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
        badge_style: 'plain',
        show_page_num: true,
        show_accent_bar: true,
        show_footer: true,
        footer_right_text: '밀어서 계속 보기 →',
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

  /* 브랜드 → 아무것도 없는 초기 샘플 2장 (원본 loadDefaultSampleSlides 이식) */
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
        page: 2, badge: 'POINT 01',
        title: '오른쪽 편집기에서 모든 요소를 자유롭게 수정하세요',
        body: '배지 배경 제거, 페이지 번호 숨김, 글꼴·색상·정렬 변경 후 상단 [현재 디자인 전체 장에 일괄 적용]을 누르면 끝납니다.',
        highlight_stat: 'CUSTOM STUDIO',
        image_url: s.img, bg_mode: s.img ? 'photo_split' : 'solid', overlay_opacity: 0.65,
        title_size: 25, body_size: 14,
      }),
    ];
    slides.forEach(sl => ensureSlideDesign(sl, brand));
    return slides;
  }

  /* API 없이 완결 문장으로 카드뉴스 구성 (ai_engine.build_local_editorial_slides 이식) */
  function buildLocalEditorialSlides(brand, scraped, slideCount) {
    const count = Math.max(5, Math.min(10, slideCount || brand.default_slides || 7));
    const sentences = splitCompleteSentences(scraped.paragraphs);
    const images = scraped.images || [];

    const coverTitle = makeCleanHeadline(scraped.title || '');
    const coverBody = sentences[0] || (brand.name + '에서 정리한 핵심 인사이트를 확인해 보세요.');

    const slides = [baseSlide({
      page: 1,
      badge: brand.name,
      title: coverTitle || brand.name,
      body: coverBody,
      highlight_stat: brand.eng_name || brand.category,
      image_url: images[0] || '',
      bg_mode: images.length ? 'photo_full' : 'solid',
      overlay_opacity: 0.72,
      title_size: 31,
      body_size: 14,
    })];

    const bodyNeeded = Math.max(1, count - 2);
    const usable = sentences.length > 1 ? sentences.slice(1) : sentences;
    const step = usable.length ? Math.max(1, Math.floor(usable.length / bodyNeeded)) : 1;

    for (let i = 0; i < bodyNeeded; i++) {
      const sent = usable.length ? usable[Math.min(i * step, usable.length - 1)] : '핵심 내용을 확인해 보세요.';
      const statMatch = sent.match(LIMIT_RE);
      const imgUrl = images.length ? images[(i + 1) % images.length] : '';
      slides.push(baseSlide({
        page: i + 2,
        badge: 'POINT 0' + (i + 1),
        title: makeCleanHeadline(sent),
        body: sent,
        highlight_stat: statMatch ? statMatch[1] : 'POINT 0' + (i + 1),
        image_url: imgUrl,
        bg_mode: imgUrl ? 'photo_full' : 'solid',
        overlay_opacity: 0.72,
        title_size: 27,
        body_size: 14,
      }));
    }

    slides.push(baseSlide({
      page: count,
      badge: 'SUMMARY',
      title: brand.name + ' 핵심 요약',
      body: '저장해 두고 필요할 때 언제든 다시 꺼내보세요. 자세한 내용은 원문에서 확인할 수 있습니다.',
      highlight_stat: brand.watermark_text || brand.eng_name,
      image_url: images.length ? images[images.length - 1] : '',
      bg_mode: images.length ? 'photo_full' : 'solid',
      overlay_opacity: 0.75,
      title_size: 28,
      body_size: 14,
    }));

    slides.slice(0, count).forEach(sl => ensureSlideDesign(sl, brand));
    return slides.slice(0, count);
  }

  /* 엔진 테스트용 샘플 원문 (프리셋별) */
  const SAMPLE_ARTICLES = {
    TRAVEL_EDITORIAL: {
      title: '비 오는 날 더 좋은 항구 도시, 오후 세 시의 산책 코스',
      paragraphs: [
        '비가 내리는 날의 항구 도시는 관광객이 절반으로 줄어든다. 대신 골목의 돌바닥이 젖어 빛을 반사하고, 카페 창가 자리가 조용히 비어 있다.',
        '시내 중심에서 도보 12분 거리에 있는 언덕길은 경사가 완만해 우산을 들고도 부담 없이 오를 수 있었다. 중간 지점의 작은 전망대에서는 항구 전체가 한눈에 들어온다.',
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
        '금리 방향이 바뀌는 국면에서는 자산 가격보다 현금 흐름이 먼저 움직인다. 예금 만기와 대출 금리를 함께 놓고 보는 이유가 여기에 있다.',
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
        '계절의 문턱에서 필요한 것은 거창한 처방이 아니다. 잠과 식사와 걷기, 이 세 가지를 흐트러뜨리지 않는 것으로 충분하다.',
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
        '별이 전하는 마지막 문장은 단순하다. 회복은 거창한 사건이 아니라 매일의 작은 반복에서 시작된다.',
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
        '관계의 안정은 감정의 크기가 아니라 회복의 속도에서 만들어진다. 같은 갈등이 와도 빨리 돌아올 수 있으면 그 관계는 건강하다.',
      ],
    },
    ENTERTAINMENT_NEWS: {
      title: '공개 첫 주 만에 기록을 바꾼 화제작, 핵심 장면 정리',
      paragraphs: [
        '공개 첫 주 만에 글로벌 시청 시간 상위권에 오른 작품이 있다. 제작 발표 당시와 달라진 반응이 어떤 장면에서 나왔는지 짚어봤다.',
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
    splitCompleteSentences,
    makeCleanHeadline,
    ensureSlideDesign,
    autoTextColors,
    isFullBleed,
    buildDefaultSampleSlides,
    buildLocalEditorialSlides,
    SAMPLE_ARTICLES,
    baseSlide,
  };
})(window.CS);
