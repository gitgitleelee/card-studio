# 카드스튜디오 · MULTI-BRAND EDITORIAL (웹앱)

`MultiBrand_CardStudio`(FastAPI + SQLite)를 **백엔드 없이 브라우저에서 100% 동작하는 모바일 웹앱**으로 변환한 버전입니다.
GitHub Pages에서 그대로 실행됩니다: <https://gitgitleelee.github.io/card-studio/>

<img src="assets/preview.png" width="260" alt="모바일 화면" />

## 원본 대비 변경점

| 원본 (서버) | 웹앱 (브라우저) |
| --- | --- |
| SQLite `brands` 테이블 | `localStorage` (`cs_brands_v1`) — 기본 10개 브랜드 시드 동일 |
| `POST /api/upload/*` 파일 저장 | `FileReader` + Canvas 리사이즈 → DataURL |
| `/api/generate/from-url` 스크래핑 | `r.jina.ai` 리더(1순위) → HTML 프록시(2순위) → **원문 붙여넣기** 탭 |
| Python `build_local_editorial_slides` | `assets/engine.js`의 **정보밀도 엔진**으로 재작성 (노이즈 제거 · 문장 2~3개 묶음 85~170자 · 소제목 추출) |
| `google-genai` 서버 호출 | 브라우저에서 Gemini REST 직접 호출 (`gemini-2.5-flash-lite`) |
| API 키 서버 보관 | `localStorage`의 `gemini_key` (코드에 하드코딩 없음) |
| `data/templates/*.json` | `localStorage` (`cs_templates_v1`) — 저장/즐겨찾기/불러오기 |

## 파일

- `index.html` — 화면 마크업
- `assets/app.css` — 앱 크롬 + 6종 카드뉴스 프리셋 스타일 (Tailwind CDN 제거, 렌더/캡처 일관성 확보)
- `assets/store.js` — localStorage 데이터 계층 (브랜드·세션·템플릿·사용량·키)
- `assets/engine.js` — 로컬 정보밀도 엔진 (문장 스코어링 · 카드 분량 배분(DP) · 소제목/배지 추출) + 프리셋 샘플
- `assets/render.js` — 432×540 슬라이드 렌더러 (TRAVEL / FINANCE / EASTERN / TAROT / RELATIONSHIP / ENTERTAINMENT) · 본문 길이에 따른 자동 글자 크기
- `assets/scrape.js` — URL 본문·사진 추출 (CORS 우회)
- `assets/ai.js` — Gemini REST (기획·부분 수정)
- `assets/app.js` — 상태·화면 배선·PNG 내보내기
- `manifest.webmanifest`, `icons/` — 홈 화면 추가(PWA)

## 모바일

- 390px 세로 화면에서 3단 패널 → 하단 탭(소스 / 캔버스 / 디자인)으로 전환
- 캔버스는 화면 폭에 맞춰 자동 축소, 텍스트 블록은 터치로 드래그
- PNG는 html2canvas로 생성 후 **길게 눌러 저장** 미리보기 + 공유(Web Share) 지원
