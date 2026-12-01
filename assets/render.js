/* =====================================================================
   render.js — 6종 에디토리얼 프리셋 렌더러 (432 x 540)
   ===================================================================== */
window.CS = window.CS || {};

(function (CS) {
  'use strict';

  const E = CS.Engine;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function nl2br(s) {
    return esc(s).replace(/\n/g, '<br/>');
  }

  /* #fff → #ffffff 로 보정 (알파 코드 부착을 위해) */
  function hex6(c) {
    let v = String(c || '#000000').trim();
    if (/^#[0-9a-f]{3}$/i.test(v)) {
      v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    }
    if (!/^#[0-9a-f]{6}$/i.test(v)) v = '#000000';
    return v;
  }

  function alignClass(align) {
    return align === 'center' ? 'center' : (align === 'right' ? 'right' : '');
  }

  function buildSlideHTML(slide, brand, index, total) {
    const d = E.ensureSlideDesign(slide, brand);
    const preset = brand.preset_style || 'TRAVEL_EDITORIAL';
    const pageNum = String(index + 1).padStart(2, '0') + '  /  ' + String(total).padStart(2, '0');
    const img = slide.image_url || '';
    const hasPhoto = Boolean(img) && slide.bg_mode !== 'solid';
    const isFullPhoto = hasPhoto && slide.bg_mode === 'photo_full';
    const dragStyle = 'transform: translate(' + (slide.pos_x || 0) + 'px, ' + (slide.pos_y || 0) + 'px); text-align: ' + (d.text_align || 'left') + ';';
    const badgeLabel = (slide.badge != null && slide.badge !== '') ? slide.badge : (index === 0 ? brand.name : 'POINT 0' + index);
    const wmHandle = brand.watermark_text || ('@' + String(brand.eng_name || brand.name || '').toLowerCase().replace(/\s+/g, '_'));
    const title = nl2br(slide.title || '');
    const body = slide.body ? nl2br(slide.body) : '';

    const badgeHTML = (d.badge_style === 'pill')
      ? '<span class="sl-badge-pill" style="background:' + d.accent_color + '; color:#FFFFFF;">' + esc(badgeLabel) + '</span>'
      : (d.badge_style === 'plain'
        ? '<span class="sl-badge-plain" style="color:' + d.title_color + ';">' + esc(badgeLabel) + '</span>'
        : '<span></span>');

    const pageHTML = d.show_page_num
      ? '<span class="sl-page" style="color:' + d.title_color + ';">' + pageNum + '</span>'
      : '<span></span>';

    const footerHTML = d.show_footer
      ? '<div class="sl-footer" style="color:' + hex6(d.body_color) + 'CC;">'
        + '<span>' + esc(wmHandle) + '</span><span>' + esc(d.footer_right_text || '') + '</span></div>'
      : '';

    const accentHTML = d.show_accent_bar
      ? '<div class="sl-accent ' + alignClass(d.text_align) + '" style="background:' + d.accent_color + ';"></div>'
      : '';

    const rootStyle = 'background-color:' + d.bg_color + '; color:' + d.title_color + '; font-family:' + d.body_font + ';';
    const titleStyle = 'font-family:' + d.title_font + '; font-size:' + (slide.title_size || 27) + 'px; color:' + d.title_color + ';';
    const bodyStyle = 'font-size:' + (slide.body_size || 14) + 'px; color:' + d.body_color + ';';
    const gradAlpha = Math.max(0.45, slide.overlay_opacity == null ? 0.72 : slide.overlay_opacity);
    const shade = '<div class="sl-shade" style="background:linear-gradient(180deg, rgba(15,23,42,0.18) 0%, rgba(15,23,42,0.05) 40%, rgba(15,23,42,'
      + gradAlpha + ') 68%, rgba(10,15,28,0.93) 100%);"></div>';

    const photoFull = isFullPhoto
      ? '<img class="sl-photo" src="' + esc(img) + '" crossorigin="anonymous" alt=""/>' + shade
      : '';

    const titleHTML = '<h2 class="sl-title" style="' + titleStyle + '">' + title + '</h2>';
    const bodyHTML = body ? '<p class="sl-body" style="' + bodyStyle + '">' + body + '</p>' : '';

    /* ---------- 1. TRAVEL EDITORIAL ---------- */
    if (preset === 'TRAVEL_EDITORIAL') {
      const split = (hasPhoto && !isFullPhoto)
        ? '<div class="sl-split"><img src="' + esc(img) + '" crossorigin="anonymous" alt=""/></div>'
        : '';
      return '<div class="sl sl--travel" style="' + rootStyle + ' padding:' + (d.padding || 36) + 'px;">'
        + photoFull
        + '<div class="sl-head">' + badgeHTML + pageHTML + '</div>'
        + split
        + '<div class="sl-content sl-drag draggable-block" style="' + dragStyle + '">'
        + accentHTML
        + '<div style="margin-bottom:10px;">' + titleHTML + '</div>'
        + (bodyHTML ? '<div style="margin-bottom:12px;">' + bodyHTML + '</div>' : '')
        + footerHTML
        + '</div></div>';
    }

    /* ---------- 2. FINANCE EDITORIAL ---------- */
    if (preset === 'FINANCE_EDITORIAL') {
      const stat = slide.highlight_stat
        ? '<div class="sl-stat" style="border-color:' + d.accent_color + '; color:' + d.accent_color + ';"><span>' + esc(slide.highlight_stat) + '</span></div>'
        : '';
      const photo = hasPhoto
        ? '<div class="sl-photo-block" style="border-color:' + hex6(d.title_color) + '18;"><img src="' + esc(img) + '" crossorigin="anonymous" alt=""/></div>'
        : '';
      return '<div class="sl sl--finance tex-grid" style="' + rootStyle + ' padding:' + (d.padding || 36) + 'px; border-top:7px solid ' + d.accent_color + ';">'
        + '<div class="sl-head">' + badgeHTML + pageHTML + '</div>'
        + '<div class="sl-content sl-stack sl-drag draggable-block" style="' + dragStyle + '">'
        + stat + titleHTML + photo + bodyHTML
        + '</div>'
        + footerHTML
        + '</div>';
    }

    /* ---------- 3. EASTERN MYSTIC ---------- */
    if (preset === 'EASTERN_MYSTIC') {
      const photo = hasPhoto
        ? '<div class="sl-photo-block"><img src="' + esc(img) + '" crossorigin="anonymous" alt=""/></div>'
        : '';
      const pad = Math.max(18, (d.padding || 36) - 10);
      return '<div class="sl sl--eastern tex-hanji" style="' + rootStyle + '">'
        + '<div class="sl-frame" style="border-color:' + hex6(d.title_color) + '30; padding:' + pad + 'px;">'
        + '<div class="sl-head">' + badgeHTML + pageHTML + '</div>'
        + '<div class="sl-content sl-stack sl-drag draggable-block" style="' + dragStyle + '">'
        + titleHTML + accentHTML + photo + bodyHTML
        + '</div>'
        + footerHTML
        + '</div></div>';
    }

    /* ---------- 4. TAROT EDITORIAL ---------- */
    if (preset === 'TAROT_EDITORIAL') {
      const arch = hasPhoto
        ? '<div class="sl-arch" style="border-color:' + d.accent_color + ';"><img src="' + esc(img) + '" crossorigin="anonymous" alt=""/></div>'
        : '<div class="sl-star" style="color:' + d.accent_color + ';">✦</div>';
      return '<div class="sl sl--tarot" style="' + rootStyle + ' padding:' + (d.padding || 36) + 'px;">'
        + '<div class="sl-head">' + badgeHTML + pageHTML + '</div>'
        + '<div class="sl-content sl-stack sl-drag draggable-block" style="' + dragStyle + '">'
        + arch + titleHTML + bodyHTML
        + '</div>'
        + footerHTML
        + '</div>';
    }

    /* ---------- 5. RELATIONSHIP PSYCHOLOGY ---------- */
    if (preset === 'RELATIONSHIP_PSYCHOLOGY') {
      const middle = hasPhoto
        ? '<div class="sl-photo-block"><img src="' + esc(img) + '" crossorigin="anonymous" alt=""/></div>'
        : accentHTML;
      return '<div class="sl sl--rel" style="' + rootStyle + ' padding:' + (d.padding || 36) + 'px;">'
        + '<div class="sl-head">' + badgeHTML + pageHTML + '</div>'
        + '<div class="sl-content sl-stack sl-drag draggable-block" style="' + dragStyle + '">'
        + '<div class="sl-quote" style="color:' + d.accent_color + ';">“</div>'
        + titleHTML + middle + bodyHTML
        + '</div>'
        + footerHTML
        + '</div>';
    }

    /* ---------- 6. ENTERTAINMENT NEWS ---------- */
    const photo = hasPhoto
      ? '<div class="sl-photo-block"><img src="' + esc(img) + '" crossorigin="anonymous" alt=""/></div>'
      : '';
    return '<div class="sl sl--ent" style="' + rootStyle + ' padding:' + (d.padding || 36) + 'px; border-left:8px solid ' + d.accent_color + ';">'
      + '<div class="sl-head">' + badgeHTML + pageHTML + '</div>'
      + '<div class="sl-content sl-stack sl-drag draggable-block" style="' + dragStyle + '">'
      + titleHTML + photo + bodyHTML
      + '</div>'
      + footerHTML
      + '</div>';
  }

  CS.Render = { buildSlideHTML, esc, hex6 };
})(window.CS);
