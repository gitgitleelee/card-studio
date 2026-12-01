/* =====================================================================
   ai.js — 브라우저에서 직접 호출하는 Gemini REST (키는 localStorage 에만 저장)
   키가 없거나 한도 초과·오류 시 로컬 완결문장 엔진으로 자동 폴백
   ===================================================================== */
window.CS = window.CS || {};

(function (CS) {
  'use strict';

  const MODEL = 'gemini-2.5-flash-lite';
  const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent';
  const LIST_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

  function systemRules(brand, slideCount) {
    return [
      "당신은 인스타그램 에디토리얼 매거진 '" + brand.name + "'(" + brand.category + ')의 수석 에디터입니다.',
      '[브랜드 문체]',
      brand.ai_prompt || '',
      '',
      '[카드뉴스 텍스트 황금 비율 규칙 - 반드시 준수]',
      '1. 총 ' + slideCount + '장의 카드뉴스를 기획합니다.',
      "2. 각 장의 'title'(메인 헤드라인)은 반드시 공백 포함 16~24자 이내의 강렬하고 완결된 2줄 제목으로 작성하세요.",
      "3. 각 장의 'body'(하단 설명)는 반드시 공백 포함 45~68자 이내의 완결된 1~2문장으로 작성하세요. 절대 문장이 길어지거나 중간에 끊기면 안 됩니다.",
      '4. 원문에 없는 사실, 숫자, 날짜를 절대 만들어내지 마세요.',
      '5. 아래 JSON 배열 형식으로만 응답하세요.',
      '[',
      '  {',
      '    "page": 1,',
      '    "badge": "' + brand.name + '",',
      '    "title": "공백 포함 22자 이내 핵심 헤드라인",',
      '    "body": "공백 포함 55자 이내의 매끄럽고 완결된 요약 문장입니다.",',
      '    "highlight_stat": "핵심 수치 또는 키워드"',
      '  }',
      ']',
    ].join('\n');
  }

  function friendlyError(status, body) {
    const raw = String(body || '');
    if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(raw)) return 'Gemini API 키가 올바르지 않습니다.';
    if (status === 403) return '이 키로는 해당 모델을 사용할 수 없습니다. (권한/지역 제한)';
    if (status === 429) return 'Gemini 무료 한도를 초과했습니다. 잠시 후 다시 시도하거나 로컬 엔진을 사용하세요.';
    if (status === 404) return '모델(' + MODEL + ')을 찾을 수 없습니다.';
    if (status >= 500) return 'Gemini 서버가 응답하지 않습니다. 잠시 후 다시 시도하세요.';
    return 'Gemini 요청 실패 (' + status + ')';
  }

  function callGemini(apiKey, payload, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 60000);
    return fetch(ENDPOINT + '?key=' + encodeURIComponent(apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    }).then(res => res.text().then(text => {
      if (!res.ok) {
        let err = new Error(friendlyError(res.status, text));
        err.status = res.status;
        err.body = text;
        throw err;
      }
      return text;
    })).finally(() => clearTimeout(timer));
  }

  function extractText(jsonText) {
    let data;
    try { data = JSON.parse(jsonText); } catch (e) { throw new Error('응답을 해석하지 못했습니다.'); }
    const cand = data.candidates && data.candidates[0];
    if (!cand) throw new Error('Gemini 응답이 비어 있습니다.');
    const parts = (cand.content && cand.content.parts) || [];
    return parts.map(p => p.text || '').join('').trim();
  }

  function parseJsonLoose(text) {
    const cleaned = String(text || '').replace(/```json/gi, '').replace(/```/g, '').trim();
    let m = cleaned.match(/\[[\s\S]*\]/);
    if (m) { try { return JSON.parse(m[0]); } catch (e) { /* next */ } }
    m = cleaned.match(/\{[\s\S]*\}/);
    if (m) { try { const o = JSON.parse(m[0]); return o.slides || o.items || [o]; } catch (e) { /* next */ } }
    throw new Error('JSON 파싱 실패');
  }

  function validateKey(apiKey) {
    return fetch(LIST_ENDPOINT + '?key=' + encodeURIComponent(apiKey))
      .then(res => res.text().then(t => {
        if (!res.ok) throw new Error(friendlyError(res.status, t));
        return true;
      }));
  }

  /* 카드뉴스 기획: AI 우선, 실패/키 없음/한도 초과 → 로컬 엔진 */
  function generatePlan(brand, scraped, slideCount, apiKey, onStatus) {
    const Store = CS.Store;
    const Engine = CS.Engine;
    const status = onStatus || function () {};
    const q = Store.quota();
    const key = String(apiKey || '').trim();

    if (!key) {
      return Promise.resolve({
        slides: Engine.buildLocalEditorialSlides(brand, scraped, slideCount),
        source: '로컬 완결문장 엔진 (키 없음)',
        engine: 'local',
      });
    }
    if (q.blocked) {
      return Promise.resolve({
        slides: Engine.buildLocalEditorialSlides(brand, scraped, slideCount),
        source: '로컬 엔진 (무료 한도 차단)',
        engine: 'local',
      });
    }

    status('Gemini Flash-Lite 기획 중…');
    const rawText = (scraped.title || '') + '\n' + (scraped.paragraphs || []).join('\n');
    const payload = {
      systemInstruction: { parts: [{ text: systemRules(brand, slideCount) }] },
      contents: [{
        role: 'user',
        parts: [{ text: '원문 제목: ' + (scraped.title || '') + '\n\n원문 본문:\n' + rawText.slice(0, 6500) }],
      }],
      generationConfig: { temperature: 0.85, responseMimeType: 'application/json', maxOutputTokens: 8192 },
    };

    return callGemini(key, payload, 75000)
      .then(txt => {
        Store.logUsage(1);
        const parsed = parseJsonLoose(extractText(txt));
        if (!Array.isArray(parsed) || !parsed.length) throw new Error('빈 결과');

        const images = scraped.images || [];
        const slides = parsed.slice(0, slideCount).map((item, i) => {
          const imgUrl = images.length ? images[i % images.length] : '';
          const isCover = i === 0;
          return Engine.baseSlide({
            page: i + 1,
            badge: item.badge || (isCover ? brand.name : 'POINT 0' + i),
            title: item.title || Engine.makeCleanHeadline(scraped.title || ''),
            body: item.body || '',
            highlight_stat: item.highlight_stat || '',
            image_url: imgUrl,
            bg_mode: imgUrl ? 'photo_full' : 'solid',
            overlay_opacity: 0.72,
            title_size: isCover ? 31 : 27,
            body_size: 14,
          });
        });
        slides.forEach(sl => Engine.ensureSlideDesign(sl, brand));
        return { slides: slides, source: 'Gemini Flash-Lite (1회 완료)', engine: 'gemini' };
      })
      .catch(err => {
        console.warn('[ai] generate fallback', err);
        return {
          slides: Engine.buildLocalEditorialSlides(brand, scraped, slideCount),
          source: '로컬 엔진 (AI ' + (err.status === 429 ? '한도 초과' : '오류') + ')',
          engine: 'local',
          error: err.message,
        };
      });
  }

  /* 한 장만 부분 수정 */
  function rewriteSlide(brand, title, body, instruction, apiKey) {
    const key = String(apiKey || '').trim();
    if (!key) return Promise.reject(new Error('Gemini API 키를 먼저 입력해 주세요. (설정 ⚙)'));
    const q = CS.Store.quota();
    if (q.blocked) return Promise.reject(new Error('무료 한도를 모두 사용했습니다.'));

    const prompt = [
      '브랜드 문체: ' + (brand.ai_prompt || ''),
      '기존 제목: ' + title,
      '기존 본문: ' + body,
      '수정 요청: ' + instruction,
      '위 수정 요청만 반영하여 JSON {"title": "...", "body": "..."} 형식으로만 답하세요.',
    ].join('\n');

    return callGemini(key, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.8, responseMimeType: 'application/json', maxOutputTokens: 2048 },
    }, 45000).then(txt => {
      CS.Store.logUsage(1);
      const text = extractText(txt).replace(/```json/gi, '').replace(/```/g, '');
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error('응답을 해석하지 못했습니다.');
      const data = JSON.parse(m[0]);
      return { title: data.title || title, body: data.body || body };
    });
  }

  CS.AI = { generatePlan, rewriteSlide, validateKey, MODEL };
})(window.CS);
