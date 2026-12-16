/* =====================================================================
   RENDERER — draws the poster from a render model.
   Knows nothing about Google Sheets, columns or overrides.

   Two formats (same design, different proportions):
     a4        1055 × 1491  — printing
     whatsapp  1055 × 1876  — 9:16 phone image, wider board, bigger times
   ===================================================================== */
window.TT = window.TT || {};

TT.Renderer = (function () {
  const FORMATS = {
    a4: {
      W: 1055, H: 1491,
      panel: { L: 62, R: 993, T: 346, B: 1458 },
      contentTop: 238, fs: 1, rowMax: 54, rowMin: 26
    },
    whatsapp: {
      W: 1055, H: 1876,
      panel: { L: 26, R: 1029, T: 318, B: 1852 },
      contentTop: 212, fs: 1.2, rowMax: 96, rowMin: 34
    },
    // compact variants for the event poster (few rows) — shorter board, less dead space.
    // `css` keeps the same stylesheet rules as the base format.
    "a4-event": {
      W: 1055, H: 1140,
      panel: { L: 62, R: 993, T: 346, B: 1108 },
      contentTop: 238, fs: 1, rowMax: 54, rowMin: 26, css: "a4"
    },
    "whatsapp-event": {
      W: 1055, H: 1300,
      panel: { L: 26, R: 1029, T: 318, B: 1276 },
      contentTop: 212, fs: 1.2, rowMax: 96, rowMin: 34, css: "whatsapp"
    }
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* ---------- panel outline (cream board with domed top + notched corners) ---------- */
  function panelPath(p, d) {
    const cx = (p.L + p.R) / 2;
    const L = p.L + d, R = p.R - d, T = p.T + d, B = p.B - d;
    const r = 45 + d;                                   // concave notch, centred on the outer corner
    const k = Math.sqrt(r * r - d * d);                 // where the notch meets the inset edges
    const domeY = p.T - 248 + d * 1.6;                  // quadratic control → crest ≈ T − 168
    const s = cx - 249 - d * 0.45, e = cx + 250 + d * 0.45;
    return [
      "M", p.L + k, T,
      "L", s, T,
      "C", s + 40, T, s + 46, T - 58, s + 80, T - 88,
      "Q", cx, domeY, e - 80, T - 88,
      "C", e - 46, T - 58, e - 40, T, e, T,
      "L", p.R - k, T,
      "A", r, r, 0, 0, 0, R, p.T + k,
      "L", R, p.B - k,
      "A", r, r, 0, 0, 0, p.R - k, B,
      "L", p.L + k, B,
      "A", r, r, 0, 0, 0, L, p.B - k,
      "L", L, p.T + k,
      "A", r, r, 0, 0, 0, p.L + k, T, "Z"
    ].join(" ");
  }

  /* ---------- background: wall, windows, marble floor, walnut Aron fan ---------- */
  function windowSvg(x, w) {
    const y = 38, h = 478, panes = 4, ph = (h - 12) / panes;
    let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="var(--window-frame)"/>`;
    s += `<rect x="${x + 6}" y="${y + 6}" width="${w - 12}" height="${h - 12}" fill="url(#glass)"/>`;
    for (let i = 1; i < panes; i++) s += `<rect x="${x}" y="${y + 6 + i * ph - 3}" width="${w}" height="6" fill="var(--window-frame)"/>`;
    s += `<rect x="${x + 10}" y="${y + 12}" width="5" height="${h - 24}" fill="#fff" opacity=".06"/>`;
    return s;
  }

  function fanPanel(angle, top, width) {
    const x = 527 - width / 2;
    return `<g transform="rotate(${angle} 527 1500)">
      <rect x="${x}" y="${top}" width="${width}" height="1300" fill="url(#lattice)" stroke="var(--gold-deep)" stroke-width="1.5"/>
      <rect x="${x + 14}" y="${top + 14}" width="${width - 28}" height="1300" fill="url(#walnut)" filter="url(#grain)"/>
      <rect x="${x + 14}" y="${top + 14}" width="${width - 28}" height="1300" fill="url(#panelShade)"/>
    </g>`;
  }

  function drawnTop(model) {
    const plaque = (model.plaqueLines || []).map((t, i, a) => {
      const gap = 40, y0 = 158 - ((a.length - 1) * gap) / 2;
      return `<text x="527" y="${y0 + i * gap}" class="p-plaque-text">${esc(t)}</text>`;
    }).join("");
    const fan = [[-13, 112, 108], [13, 112, 108], [-9.5, 92, 112], [9.5, 92, 112], [-5.6, 72, 116], [5.6, 72, 116]]
      .map(a => fanPanel(a[0], a[1], a[2])).join("");
    return `
  ${windowSvg(20, 48)}${windowSvg(94, 48)}${windowSvg(913, 48)}${windowSvg(987, 48)}
  <g clip-path="url(#aronClip)">
    ${fan}
    <rect x="330" y="36" width="395" height="1300" fill="url(#lattice)" stroke="var(--gold-deep)" stroke-width="1.5"/>
    <rect x="344" y="50" width="367" height="1300" fill="url(#walnut)" filter="url(#grain)"/>
    <rect x="344" y="50" width="367" height="1300" fill="url(#panelShade)"/>
    <rect x="470" y="50" width="115" height="1300" fill="#000" opacity=".12"/>
    <rect x="462" y="64" width="131" height="196" fill="var(--plaque)" filter="url(#marble)" stroke="var(--gold-deep)" stroke-width="1.2"/>
    <rect x="468" y="70" width="119" height="184" fill="none" stroke="var(--gold)" stroke-width=".8" opacity=".7"/>
  </g>
  ${plaque}`;
  }

  /** a photo/graphic for the top area, faded into the wall at its bottom edge */
  function topImageSvg(img, W) {
    const crop = Math.min(1, Math.max(0.05, img.cropHeight || 1));
    const srcH = img.height * crop;
    const h = Math.round(W * srcH / img.width);
    const fade = Math.min(90, h * 0.25);
    return `
  <svg x="0" y="0" width="${W}" height="${h}" viewBox="0 0 ${img.width} ${srcH}" preserveAspectRatio="xMidYMin slice">
    <image href="${img.src}" width="${img.width}" height="${img.height}"/>
  </svg>
  <defs><linearGradient id="topFade" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="var(--wall-bottom)" stop-opacity="0"/><stop offset="1" stop-color="var(--wall-bottom)"/>
  </linearGradient></defs>
  <rect y="${h - fade}" width="${W}" height="${fade + 1}" fill="url(#topFade)"/>`;
  }

  function backgroundSvg(model, f) {
    const { W, H, panel } = f;
    return `
<svg class="p-bg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--wall-top)"/><stop offset="1" stop-color="var(--wall-bottom)"/>
    </linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#fffaf0" stop-opacity=".95"/><stop offset="1" stop-color="#fffaf0" stop-opacity="0"/></radialGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2b3644"/><stop offset=".45" stop-color="#151a22"/><stop offset="1" stop-color="#0d1016"/>
    </linearGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--marble-floor-top)"/><stop offset="1" stop-color="var(--marble-floor-bottom)"/>
    </linearGradient>
    <linearGradient id="walnut" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="var(--walnut-dark)"/><stop offset=".22" stop-color="var(--walnut)"/>
      <stop offset=".5" stop-color="var(--walnut-light)"/><stop offset=".78" stop-color="var(--walnut)"/>
      <stop offset="1" stop-color="var(--walnut-dark)"/>
    </linearGradient>
    <linearGradient id="panelShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity=".18"/><stop offset=".25" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="var(--gold-deep)"/><stop offset=".3" stop-color="var(--gold-light)"/>
      <stop offset=".55" stop-color="var(--gold)"/><stop offset=".78" stop-color="var(--gold-light)"/>
      <stop offset="1" stop-color="var(--gold-deep)"/>
    </linearGradient>
    <pattern id="lattice" width="14" height="14" patternUnits="userSpaceOnUse">
      <rect width="14" height="14" fill="var(--lattice-bg)"/>
      <circle cx="7" cy="7" r="4.6" fill="none" stroke="var(--lattice-line)" stroke-width="1.1"/>
      <path d="M7 0v3M7 11v3M0 7h3M11 7h3" stroke="var(--lattice-line)" stroke-width="1.1"/>
      <circle cx="7" cy="7" r="1.3" fill="var(--lattice-line)"/>
    </pattern>
    <filter id="grain" x="0" y="0" width="1" height="1">
      <feTurbulence type="fractalNoise" baseFrequency="0.006 0.11" numOctaves="3" seed="7" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 .13  0 0 0 0 .07  0 0 0 0 .03  1.6 0 0 0 -.62" result="g"/>
      <feComposite in="g" in2="SourceGraphic" operator="in" result="gm"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gm"/></feMerge>
    </filter>
    <filter id="marble" x="0" y="0" width="1" height="1">
      <feTurbulence type="fractalNoise" baseFrequency="0.0035 0.009" numOctaves="5" seed="11" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 .62  0 0 0 0 .58  0 0 0 0 .52  1.5 0 0 0 -.72" result="v"/>
      <feComposite in="v" in2="SourceGraphic" operator="in" result="vm"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="vm"/></feMerge>
    </filter>
    <filter id="marbleSoft" x="0" y="0" width="1" height="1">
      <feTurbulence type="turbulence" baseFrequency="0.0025 0.006" numOctaves="4" seed="4" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 .7  0 0 0 0 .66  0 0 0 0 .6  -1.1 0 0 0 .2" result="v"/>
      <feComposite in="v" in2="SourceGraphic" operator="in" result="vm"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="vm"/></feMerge>
    </filter>
    <clipPath id="aronClip"><rect width="${W}" height="600"/></clipPath>
    <filter id="panelShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feGaussianBlur stdDeviation="14"/>
    </filter>
  </defs>

  <!-- wall + ceiling light glows -->
  <rect width="${W}" height="620" fill="url(#wall)"/>
  <ellipse cx="190" cy="0" rx="150" ry="70" fill="url(#glow)"/>
  <ellipse cx="400" cy="0" rx="120" ry="55" fill="url(#glow)"/>
  <ellipse cx="655" cy="0" rx="120" ry="55" fill="url(#glow)"/>
  <ellipse cx="865" cy="0" rx="150" ry="70" fill="url(#glow)"/>

  <!-- marble wainscot + floor -->
  <rect y="560" width="${W}" height="58" fill="var(--wainscot)" filter="url(#marble)"/>
  <rect y="560" width="${W}" height="2" fill="#fff" opacity=".55"/>
  <rect y="618" width="${W}" height="${H - 618}" fill="url(#floor)" filter="url(#marble)"/>
  <rect y="618" width="${W}" height="3" fill="#000" opacity=".06"/>

  <!-- top: Aron Kodesh (picture or drawn) -->
  ${model.topImage ? topImageSvg(model.topImage, W) : drawnTop(model)}

  <!-- the cream board -->
  <path d="${panelPath(panel, 0)}" transform="translate(0 16)" fill="#3b2a18" opacity=".35" filter="url(#panelShadow)"/>
  <path d="${panelPath(panel, 0)}" fill="var(--panel)" filter="url(#marbleSoft)"/>
  <path d="${panelPath(panel, 0)}" fill="none" stroke="url(#gold)" stroke-width="3.2"/>
  <path d="${panelPath(panel, 13)}" fill="none" stroke="url(#gold)" stroke-width="1.4"/>
</svg>`;
  }

  /* ---------- ornaments ---------- */
  function flourish(cls) {
    const half = `
      <path d="M182 22 C196 10 214 9 224 17 C232 24 226 33 218 30 C211 27 214 19 221 21"/>
      <path d="M226 22 C252 30 290 30 334 18" />
      <path d="M200 26 C214 33 232 34 246 28" stroke-width="1.2"/>
      <circle cx="300" cy="25.5" r="2.2" class="fill"/>`;
    return `<svg class="${cls}" viewBox="0 0 352 44" aria-hidden="true">
      <g class="orn">${half}<g transform="translate(352 0) scale(-1 1)">${half}</g>
      <path d="M176 10 L183 22 L176 34 L169 22 Z" class="fill"/>
      <circle cx="160" cy="22" r="3" class="fill"/><circle cx="192" cy="22" r="3" class="fill"/></g>
    </svg>`;
  }

  function badge(title) {
    return `<div class="p-badge-row"><div class="p-badge">
      <svg viewBox="0 0 268 48" aria-hidden="true">
        <defs><linearGradient id="navyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--navy-light)"/><stop offset="1" stop-color="var(--navy)"/></linearGradient></defs>
        <path d="M0 24 L7 17 L14 24 L7 31 Z M254 24 L261 17 L268 24 L261 31 Z" fill="url(#gold)"/>
        <path d="M18 24 L38 4 H230 L250 24 L230 44 H38 Z" fill="url(#navyGrad)" stroke="url(#gold)" stroke-width="2.4"/>
        <path d="M24 24 L41 8 H227 L244 24 L227 40 H41 Z" fill="none" stroke="var(--gold)" stroke-width=".7" opacity=".55"/>
      </svg><span>${esc(title)}</span></div></div>`;
  }

  const time = t => `<span class="p-time" dir="ltr">${esc(t)}</span>`;
  const label = l => `<span class="p-label"><bdi>${esc(l)}</bdi></span>`;
  const isClock = v => /^\d{1,2}:\d{2}/.test(String(v || ""));

  /** big time blocks beside the Parasha title: label on top, time under it */
  function highlightCol(sec) {
    const rows = (sec ? sec.rows : []).map(r => `<div class="p-hl-tile">
        <div class="p-hl-label"><bdi>${esc(r.label)}</bdi></div>
        ${time(r.time)}
        ${r.extra ? `<div class="p-hl-extra" dir="rtl">(${esc(r.extra.label)} <span dir="ltr">${esc(r.extra.time)}</span>)</div>` : ""}
      </div>`).join("");
    return `<div class="p-hl-col">${rows}</div>`;
  }

  function listRow(r) {
    if (r.subhead) return `<div class="p-subhead"><span><bdi>${esc(r.subhead)}</bdi></span></div>`;
    const lines = (r.noteAbove ? [] : [r.note]).concat(r.lines || []).filter(Boolean);
    const note = lines.map(t => {
      const o = typeof t === "string" ? { text: t } : t;
      const st = o.style ? (o.style.family ? "font-family:" + esc(o.style.family) + ";" : "") + (o.style.color ? "color:" + esc(o.style.color) + ";" : "") : "";
      return `<div class="p-note"${st ? ` style="${st}"` : ""}><bdi>${esc(o.text)}</bdi></div>`;
    }).join("");
    if (!r.time && !r.label) return `<div class="p-row p-row-noteonly">${note}</div>`;
    const also = r.also ? `<span class="p-also"><span class="p-also-sep">·</span>${time(r.also.time)} <bdi>${esc(r.also.label)}</bdi></span>` : "";
    const inl = (r.inlines || []).map(t => `<span class="p-inline"><bdi>${esc(t)}</bdi></span>`).join("");
    const main = (r.also || inl) ? `<div class="p-label-line">${label(r.label)}${also}${inl}</div>` : label(r.label);
    const cls = "p-row" + (note || r.noteAbove ? " has-note" : "") + (r.note && r.noteAbove ? " note-above" : "");
    // a note shown above the label is a full line of its own: same style as the label
    // prefix in the row-label style, the value in the small note style (like the תורנים line)
    const top = r.noteAbove
      ? `<div class="p-label-line p-label-top">${r.notePrefix ? label(r.notePrefix) : ""}<span class="p-inline p-note-inline"><bdi>${esc(r.noteValue)}</bdi></span></div>`
      : "";
    // a time given in words ("אחרי ערבית"): in a widened time slot on the same line (wordsStyle "line"),
    // or on its own line above the name (wordsStyle "above")
    const words = !r.time && r.timeText;
    const inSlot = words && currentWordsStyle !== "above";
    const timeCol = r.time ? time(r.time)
      : inSlot ? `<span class="p-time p-time-words" dir="rtl"><bdi>${esc(r.timeText)}</bdi></span>`
      : `<span class="p-time"></span>`;
    const when = words && !inSlot ? `<div class="p-when" dir="rtl"><bdi>${esc(r.timeText)}</bdi></div>` : "";
    return `<div class="${cls}${when ? " has-when" : ""}">${timeCol}<div class="p-label-wrap">${when}${r.noteAbove ? top + main : main + note}</div></div>`;
  }

  function listSection(sec) {
    if (!sec.rows.length) return "";
    return `<section class="p-section">${badge(sec.title || "")}
      <div class="p-rows">${sec.rows.map(listRow).join("")}</div>
    </section>`;
  }

  /** compact "label: value" lines (weekday times) */
  function infoSection(sec) {
    if (!sec.rows.length) return "";
    return `<section class="p-info">
      ${sec.title ? `<div class="p-info-title">${esc(sec.title)}</div>` : ""}
      ${sec.rows.map(r => `<div class="p-info-row"><span class="p-info-label"><bdi>${esc(r.label)}</bdi>:</span>
        ${isClock(r.time) ? time(r.time) : `<span class="p-info-text"><bdi>${esc(r.time)}</bdi></span>`}</div>`).join("")}
    </section>`;
  }

  let currentWordsStyle = "line";

  /* ---------- main ---------- */
  function render(container, model, formatName) {
    currentWordsStyle = model.wordsStyle || "line";
    const f = FORMATS[formatName] || FORMATS.a4;
    const hlRight = model.sections.find(s => s.type === "highlight" && s.side !== "left" && s.rows.length);
    const hlLeft = model.sections.find(s => s.type === "highlight" && s.side === "left" && s.rows.length);
    const lists = model.sections.filter(s => s.type === "list" && s.rows.length);
    const infosBefore = model.sections.filter(s => s.type === "info" && s.position === "beforeFooter");
    const infosAfter = model.sections.filter(s => s.type === "info" && s.position !== "beforeFooter");
    const dateLine = [model.hebrewDate, model.civilDate].filter(Boolean).join("  ·  ");
    const hasLogo = model.logo && model.logo.src;
    const p = f.panel;
    const printZoom = Math.min(793.7 / f.W, 1122.5 / f.H).toFixed(4);

    const cssName = f.css || (formatName in FORMATS ? formatName : "a4");
    container.innerHTML = `
<div class="poster fmt-${cssName}" style="width:${f.W}px;height:${f.H}px;--fs:${f.fs};--row-h:${f.rowMax}px;--print-zoom:${printZoom}">
  ${backgroundSvg(model, f)}
  <div class="p-content" style="top:${f.contentTop}px;bottom:${f.H - p.B + 18}px;left:${p.L}px;right:${f.W - p.R}px">
    <header class="p-header${hasLogo ? " has-logo" : ""}">
      <h1 class="p-name"><span>${esc(model.shulName.line1)}</span><span>${esc(model.shulName.line2)}</span></h1>
      ${flourish("p-flourish")}
      <div class="p-title-row">
        ${highlightCol(hlRight)}
        <div class="p-title-block">
          <div class="p-title"><bdi>${esc(model.title)}</bdi></div>
          ${model.mevarchin ? `<div class="p-mevarchin">שבת מברכין</div>` : ""}
          ${dateLine ? `<div class="p-date"><bdi>${esc(dateLine)}</bdi></div>` : ""}
        </div>
        ${highlightCol(hlLeft)}
      </div>
      ${hasLogo ? `<img class="p-logo" src="${esc(model.logo.src)}" alt="${esc(model.logo.alt || "")}">` : ""}
    </header>
    <div class="p-body">${lists.map(listSection).join("")}${infosBefore.map(infoSection).join("")}</div>
    ${infosAfter.map(infoSection).join("")}
    ${model.announcement ? `<div class="p-announce" dir="rtl" style="${model.announcementStyle && model.announcementStyle.family ? "font-family:" + esc(model.announcementStyle.family) + ";" : ""}${model.announcementStyle && model.announcementStyle.color ? "color:" + esc(model.announcementStyle.color) + ";" : ""}">${esc(model.announcement).replace(/\r?\n/g, "<br>")}</div>` : ""}
    ${model.chagNote ? `<div class="p-announce p-chag" dir="rtl"><b>חג הקרוב — </b>${esc(model.chagNote)}</div>` : ""}
    ${model.disclaimer ? `<div class="p-disclaimer" dir="rtl">${esc(model.disclaimer)}</div>` : ""}
    <footer class="p-footer">
      ${flourish("p-flourish small")}
      <div class="p-blessing">${esc(model.footer.title)}</div>
      ${model.footer.line ? `<div class="p-footline">${esc(model.footer.line)}</div>` : ""}
    </footer>
  </div>
</div>`;
    const poster = container.firstElementChild;
    fit(poster, f);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fit(poster, f));
    return poster;
  }

  /** shrink rows until everything fits on the board, then shrink any over-long text */
  function fit(poster, f) {
    const body = poster.querySelector(".p-body");
    let h = f.rowMax;
    poster.style.setProperty("--row-h", h + "px");
    while (body.scrollHeight > body.clientHeight + 1 && h > f.rowMin) {
      h -= 1;
      poster.style.setProperty("--row-h", h + "px");
    }
    // a line with an extra "(תורנים: …)" / "(יום ד׳)": the extra shrinks first (down to 70%),
    // then the label and the extra shrink together until the whole line fits
    poster.querySelectorAll(".p-label-line").forEach(line => {
      const extra = line.querySelector(".p-inline");
      if (!extra) return;
      const lbl = line.querySelector(".p-label");
      extra.style.fontSize = ""; if (lbl) lbl.style.fontSize = "";
      const over = () => line.scrollWidth > line.clientWidth + 1;
      let es = parseFloat(getComputedStyle(extra).fontSize), floor = Math.max(14, es * 0.7), guard = 60;
      while (over() && es > floor && guard--) { es -= 1; extra.style.fontSize = es + "px"; }
      let ls = lbl ? parseFloat(getComputedStyle(lbl).fontSize) : 0;
      while (over() && lbl && ls > 14 && guard--) {
        ls -= 1; lbl.style.fontSize = ls + "px";
        if (es > 14) { es = Math.max(14, es - 0.7); extra.style.fontSize = es + "px"; }
      }
    });
    poster.querySelectorAll(".p-title, .p-label, .p-name span, .p-info-row, .p-when").forEach(el => {
      if (el.closest(".p-label-line") && el.closest(".p-label-line").querySelector(".p-inline")) return;   // fitted above
      el.style.fontSize = "";
      let size = parseFloat(getComputedStyle(el).fontSize), guard = 40;
      while (el.scrollWidth > el.clientWidth + 1 && size > 14 && guard--) {
        size -= 1; el.style.fontSize = size + "px";
      }
    });
  }

  function size(formatName) { const f = FORMATS[formatName] || FORMATS.a4; return { width: f.W, height: f.H }; }

  return { render, size, formats: Object.keys(FORMATS) };
})();
