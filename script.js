/* ==========================================================================
   SATURN — presentation engine
   1. Utilities          5. Persistent Saturn (shared-element morph)
   2. Starfield          6. Deck (navigation, transitions, progress)
   3. Saturn SVG builder 7. Slide modules (interactive pieces)
   4. Kinetic text & counters
   ========================================================================== */
(() => {
  "use strict";

  /* ---------- 1. Utilities ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutExpo = (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouch = window.matchMedia("(pointer: coarse)").matches;

  /** Seeded random, so the planet looks the same on every visit. */
  const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  /* ---------- 2. Starfield ---------- */
  class Starfield {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.stars = [];
      this.camY = 0;          // current camera offset (follows slides)
      this.camYTarget = 0;
      this.mouse = { x: 0, y: 0, tx: 0, ty: 0 };
      this.warp = 0;          // 0..1 streak intensity
      this.warpDir = 1;
      this.shooting = [];
      this.running = true;
      this.resize = this.resize.bind(this);
      this.frame = this.frame.bind(this);
      window.addEventListener("resize", this.resize);
      window.addEventListener("pointermove", (e) => {
        this.mouse.tx = (e.clientX / innerWidth - 0.5) * 2;
        this.mouse.ty = (e.clientY / innerHeight - 0.5) * 2;
      }, { passive: true });
      document.addEventListener("visibilitychange", () => {
        this.running = !document.hidden;
        if (this.running) { this.last = performance.now(); requestAnimationFrame(this.frame); }
      });
      this.resize();
      this.last = performance.now();
      requestAnimationFrame(this.frame);
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = innerWidth;
      this.h = innerHeight;
      this.dpr = dpr;
      this.canvas.width = Math.round(this.w * dpr);
      this.canvas.height = Math.round(this.h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(clamp((this.w * this.h) / 2600, 180, 720));
      const rnd = seeded(42);
      const tints = ["255,255,255", "255,240,214", "214,228,255", "255,222,170"];
      this.stars = Array.from({ length: count }, () => {
        const z = Math.pow(rnd(), 2.2) * 0.9 + 0.1; // most stars far away
        return {
          x: rnd(), y: rnd(), z,
          r: 0.35 + z * 1.35,
          a: 0.25 + z * 0.75,
          tw: rnd() * Math.PI * 2,
          ts: 0.6 + rnd() * 2.2,
          c: tints[Math.floor(rnd() * tints.length)],
        };
      });
    }

    /** Called on every slide change: kicks a short warp streak and moves the camera. */
    travel(index, dir) {
      this.camYTarget = index * 0.18;
      this.warpDir = dir;
      if (!reduceMotion) this.warpKick = performance.now();
    }

    spawnShootingStar() {
      const fromLeft = Math.random() > 0.5;
      this.shooting.push({
        x: fromLeft ? Math.random() * this.w * 0.5 : this.w * (0.5 + Math.random() * 0.5),
        y: Math.random() * this.h * 0.4,
        vx: (fromLeft ? 1 : -1) * (7 + Math.random() * 5),
        vy: 2.5 + Math.random() * 2,
        life: 1,
      });
    }

    frame(now) {
      if (!this.running) return;
      const dt = Math.min(64, now - this.last) / 16.67;
      this.last = now;
      const { ctx, w, h } = this;

      // Ease camera and mouse
      this.camY = lerp(this.camY, this.camYTarget, 0.035 * dt);
      this.mouse.x = lerp(this.mouse.x, this.mouse.tx, 0.04 * dt);
      this.mouse.y = lerp(this.mouse.y, this.mouse.ty, 0.04 * dt);

      // Warp envelope: fast attack, slow release
      if (this.warpKick) {
        const t = (now - this.warpKick) / 1300;
        this.warp = t >= 1 ? 0 : Math.sin(Math.PI * Math.pow(t, 0.55));
        if (t >= 1) this.warpKick = 0;
      }

      ctx.fillStyle = "#04050a";
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2, cy = h / 2;
      const zoom = this.warp * 0.22 * this.warpDir;
      const t = now / 1000;

      for (const s of this.stars) {
        // Base position with parallax (deeper = moves more)
        let px = (((s.x - this.mouse.x * 0.012 * s.z) % 1) + 1) % 1 * w;
        let py = (((s.y - this.camY * s.z - this.mouse.y * 0.012 * s.z) % 1) + 1) % 1 * h;
        // Radial zoom during warp
        const dx = px - cx, dy = py - cy;
        const k = 1 + zoom * s.z;
        const x = cx + dx * k, y = cy + dy * k;
        const twinkle = 0.65 + 0.35 * Math.sin(t * s.ts + s.tw);
        const alpha = s.a * twinkle;

        if (this.warp > 0.04) {
          const len = this.warp * s.z * 0.12 * this.warpDir;
          ctx.strokeStyle = `rgba(${s.c},${alpha})`;
          ctx.lineWidth = s.r;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - dx * len, y - dy * len);
          ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(${s.c},${alpha})`;
          ctx.beginPath();
          ctx.arc(x, y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Occasional shooting star
      if (!reduceMotion && Math.random() < 0.0025 * dt && this.shooting.length < 2) this.spawnShootingStar();
      for (let i = this.shooting.length - 1; i >= 0; i--) {
        const m = this.shooting[i];
        m.x += m.vx * dt; m.y += m.vy * dt; m.life -= 0.014 * dt;
        if (m.life <= 0) { this.shooting.splice(i, 1); continue; }
        const g = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 14, m.y - m.vy * 14);
        g.addColorStop(0, `rgba(255,240,210,${m.life})`);
        g.addColorStop(1, "rgba(255,240,210,0)");
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - m.vx * 14, m.y - m.vy * 14);
        ctx.stroke();
      }

      requestAnimationFrame(this.frame);
    }
  }

  /* ---------- 3. Saturn SVG builder ----------
     The planet sits at (0,0) in a 1000×1000 box. The rings are real circles
     squashed vertically (a tilted flat disc), drawn twice: the back half is
     painted behind the planet and the front half in front of it. */
  function buildSaturn(uid, { particles = true } = {}) {
    const R = 200;
    const sinB = 0.3;                    // ring tilt seen from Earth
    const cosB = Math.sqrt(1 - sinB * sinB);
    const rnd = seeded(7);

    // Ring structure (planet radius 200 ≈ 60,268 km)
    const bands = [
      { from: 222, to: 247, c: "#8c7a5e", o: 0.16 },  // D ring
      { from: 248, to: 305, c: "#a68e6c", o: 0.42 },  // C ring
      { from: 305, to: 390, c: "#efd9aa", o: 0.92 },  // B ring
      { from: 390, to: 405, c: "#3a2f22", o: 0.10 },  // Cassini Division
      { from: 405, to: 454, c: "#d8c194", o: 0.76 },  // A ring
    ];
    let ringlets = "";
    for (const b of bands) {
      const step = 1.7;
      for (let r = b.from; r < b.to; r += step) {
        const o = b.o * (0.5 + rnd() * 0.5);
        ringlets += `<circle r="${(r + step / 2).toFixed(1)}" stroke="${b.c}" stroke-opacity="${o.toFixed(2)}" stroke-width="${step + 0.4}"/>`;
      }
    }
    ringlets += `<circle r="443" stroke="#05060a" stroke-opacity=".6" stroke-width="2.2"/>`; // Encke Gap
    ringlets += `<circle r="466" stroke="#ecdcbc" stroke-opacity=".55" stroke-width="1.4"/>`; // F ring

    // Moving ring particles: inner rings orbit faster (like real ring particles)
    let spin = "";
    if (particles) {
      const spins = [
        { r: 280, dur: 50, dash: "0.6 11", o: 0.35, w: 1.6 },
        { r: 330, dur: 62, dash: "0.8 13", o: 0.55, w: 2.2 },
        { r: 362, dur: 70, dash: "0.6 17", o: 0.45, w: 2 },
        { r: 425, dur: 88, dash: "0.7 15", o: 0.5, w: 2 },
        { r: 350, dur: 66, dash: "60 140", o: 0.07, w: 60 },  // soft brightness "spokes"
        { r: 430, dur: 90, dash: "40 120", o: 0.06, w: 40 },
      ];
      spin = spins.map((s) => `
        <g><circle r="${s.r}" stroke="#fff3da" stroke-opacity="${s.o}" stroke-width="${s.w}" stroke-dasharray="${s.dash}" stroke-linecap="round"/>
        <animateTransform attributeName="transform" type="rotate" from="360" to="0" dur="${s.dur}s" repeatCount="indefinite"/></g>`).join("");
    }

    const rings = `<g fill="none" transform="scale(1 ${sinB})">${ringlets}</g>`;
    const shadow = `<g transform="scale(1 ${sinB})" clip-path="url(#${uid}-disc)"><rect x="-205" y="-620" width="410" height="620" fill="url(#${uid}-shadow)" transform="rotate(30)"/></g>`;

    // Cloud bands follow lines of latitude (front arcs only)
    const lat = [
      { l: 66, w: 30, c: "#5e543f", o: 0.55 },
      { l: 52, w: 16, c: "#b19364", o: 0.5 },
      { l: 40, w: 12, c: "#7a6546", o: 0.4 },
      { l: 27, w: 22, c: "#f4e2b8", o: 0.35 },
      { l: 14, w: 14, c: "#b18e58", o: 0.42 },
      { l: 1, w: 28, c: "#f7e7c2", o: 0.38 },
      { l: -13, w: 12, c: "#9c7c4c", o: 0.45 },
      { l: -26, w: 22, c: "#caa978", o: 0.35 },
    ];
    const latBands = lat.map(({ l, w, c, o }) => {
      const phi = (l * Math.PI) / 180;
      const rx = R * Math.cos(phi), ry = rx * sinB, cy = -R * Math.sin(phi) * cosB;
      const d = `M ${(-rx).toFixed(1)} ${cy.toFixed(1)} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 0 ${rx.toFixed(1)} ${cy.toFixed(1)}`;
      return `<path d="${d}" stroke="${c}" stroke-opacity="${o * 0.5}" stroke-width="${w}"/><path d="${d}" stroke="${c}" stroke-opacity="${o * 0.6}" stroke-width="${w * 0.5}"/>`;
    }).join("");

    // Four stacked SVGs share one set of defs. The big static ones are painted once;
    // only the two light particle layers animate (each on its own GPU layer), so the
    // ~300 ring circles are never repainted per frame.
    const open = (cls) => `<svg class="saturn-svg ${cls}" viewBox="-500 -500 1000 1000" aria-hidden="true" focusable="false">`;
    return `
${open("saturn-svg--static")}
  <defs>
    <linearGradient id="${uid}-body" gradientUnits="userSpaceOnUse" x1="0" y1="-200" x2="0" y2="200">
      <stop offset="0" stop-color="#7c6c4e"/><stop offset=".14" stop-color="#b79c6a"/>
      <stop offset=".3" stop-color="#e3cb97"/><stop offset=".44" stop-color="#d4b175"/>
      <stop offset=".56" stop-color="#f0dcac"/><stop offset=".7" stop-color="#c79e62"/>
      <stop offset=".86" stop-color="#a7844f"/><stop offset="1" stop-color="#6a5335"/>
    </linearGradient>
    <radialGradient id="${uid}-shade" gradientUnits="userSpaceOnUse" cx="-80" cy="-95" r="340">
      <stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".5" stop-color="#000" stop-opacity=".04"/>
      <stop offset=".78" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity=".9"/>
    </radialGradient>
    <radialGradient id="${uid}-hl" gradientUnits="userSpaceOnUse" cx="-95" cy="-115" r="180">
      <stop offset="0" stop-color="#fff6dc" stop-opacity=".38"/><stop offset="1" stop-color="#fff6dc" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${uid}-halo" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="232">
      <stop offset=".84" stop-color="#f2cf8c" stop-opacity=".35"/><stop offset="1" stop-color="#f2cf8c" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${uid}-rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff2cf"/><stop offset=".5" stop-color="#fff2cf" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${uid}-shadow" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity=".85"/><stop offset="1" stop-color="#000" stop-opacity=".55"/>
    </linearGradient>
    <clipPath id="${uid}-back"><rect x="-520" y="-520" width="1040" height="520"/></clipPath>
    <clipPath id="${uid}-front"><rect x="-520" y="0" width="1040" height="520"/></clipPath>
    <clipPath id="${uid}-disc"><circle r="468"/></clipPath>
    <clipPath id="${uid}-planet"><circle r="${R}"/></clipPath>
  </defs>
  <g transform="rotate(-16)"><g clip-path="url(#${uid}-back)">${rings}${shadow}</g></g>
</svg>
${open("saturn-svg--particles")}<g transform="rotate(-16)"><g clip-path="url(#${uid}-back)"><g fill="none" transform="scale(1 ${sinB})">${spin}</g></g></g></svg>
${open("saturn-svg--static")}
  <g transform="rotate(-16)">
    <circle r="232" fill="url(#${uid}-halo)"/>
    <g clip-path="url(#${uid}-planet)">
      <circle r="${R}" fill="url(#${uid}-body)"/>
      <g fill="none">${latBands}</g>
      <circle r="${R}" fill="url(#${uid}-shade)"/>
      <circle r="${R}" fill="url(#${uid}-hl)"/>
    </g>
    <circle r="${R - 1}" fill="none" stroke="url(#${uid}-rim)" stroke-width="2.5" opacity=".55"/>
    <g clip-path="url(#${uid}-front)">${rings}</g>
  </g>
</svg>
${open("saturn-svg--particles")}<g transform="rotate(-16)"><g clip-path="url(#${uid}-front)"><g fill="none" transform="scale(1 ${sinB})">${spin}</g></g></g></svg>`;
  }

  /* ---------- 4. Kinetic text & counters ---------- */
  function splitText(el) {
    let ci = 0;
    const walk = (node) => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE) {
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(" ")); return; }
            const word = document.createElement("span");
            word.className = "k-word";
            for (const ch of part) {
              const c = document.createElement("span");
              c.className = "k-char";
              c.textContent = ch;
              c.style.setProperty("--ci", ci++);
              word.appendChild(c);
            }
            frag.appendChild(word);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== "BR") {
          walk(child);
        }
      });
    };
    el.setAttribute("aria-label", el.textContent.replace(/\s+/g, " ").trim());
    walk(el);
    // Hide split pieces from screen readers; the aria-label reads the whole line
    $$(".k-word", el).forEach((w) => w.setAttribute("aria-hidden", "true"));
  }

  const formatNum = (v, decimals) =>
    v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  function runCounters(scope) {
    $$("[data-count]", scope).forEach((el) => {
      const target = parseFloat(el.dataset.count);
      const decimals = parseInt(el.dataset.decimals || "0", 10);
      const duration = parseFloat(el.dataset.duration || "2200");
      const delay = parseFloat(el.dataset.delay || "600");
      cancelAnimationFrame(el._raf);
      clearTimeout(el._t);
      el.textContent = formatNum(0, decimals);
      if (reduceMotion) { el.textContent = formatNum(target, decimals); return; }
      el._t = setTimeout(() => {
        const start = performance.now();
        const tick = (now) => {
          const p = clamp((now - start) / duration, 0, 1);
          el.textContent = formatNum(target * easeOutExpo(p), decimals);
          if (p < 1) el._raf = requestAnimationFrame(tick);
        };
        el._raf = requestAnimationFrame(tick);
      }, delay);
    });
  }

  /* ---------- 5. Persistent Saturn (shared-element morph) ----------
     One Saturn lives above the starfield. Each slide may contain a
     .saturn-anchor box; on every slide change Saturn flies into that box.
     Positions come from layout (offsetLeft/Top), so the slide's own
     enter animation never throws the measurement off. */
  const saturn = {
    el: $("#saturn-stage"),
    current: null,
    init() {
      $(".saturn-svg-slot", this.el).innerHTML = buildSaturn("hero");
      this.svgs = $$(".saturn-svg--particles", this.el);
    },
    layoutRect(el, slide) {
      // Sum layout offsets up to the slide (ignores CSS transforms on purpose)
      let x = 0, y = 0, node = el;
      while (node && node !== slide) {
        x += node.offsetLeft;
        y += node.offsetTop;
        node = node.offsetParent;
      }
      const inner = el.closest(".slide__inner");
      if (inner) y -= inner.scrollTop;
      return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    },
    /** Move Saturn to the anchor of `slide` (or a custom anchor). */
    morph(slide, { anchor, mode = "" } = {}) {
      const a = anchor || $(".saturn-anchor", slide);
      this.el.classList.remove("no-ease", "quick");
      if (mode) this.el.classList.add(mode);
      this.current = { slide, anchor: a };
      if (!a || getComputedStyle(a).display === "none") {
        // No anchor: drift away into the distance
        const t = this.el.style.transform || "";
        this.el.style.opacity = "0";
        this.el.style.transform = t.replace(/scale\([^)]*\)/, "scale(0.05)") || "scale(0.05)";
        this.el.classList.remove("is-bobbing");
        clearTimeout(this._pause);
        this._pause = setTimeout(() => this.svgs.forEach((v) => v.pauseAnimations?.()), 1200);
        return;
      }
      clearTimeout(this._pause);
      this.svgs.forEach((v) => v.unpauseAnimations?.());
      const r = this.layoutRect(a, slide);
      const s = r.w / 1000;
      const tx = r.x + r.w / 2 - 500;
      const ty = r.y + r.h / 2 - 500;
      const tilt = parseFloat(a.dataset.tilt || "0");
      this.el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${s.toFixed(4)}) rotate(${tilt}deg)`;
      this.el.style.opacity = a.dataset.opacity || "1";
      // Blur is set in screen pixels, so convert it to the stage's local scale
      const blur = parseFloat(a.dataset.blur || "0");
      this.el.style.filter = blur ? `blur(${(blur / s).toFixed(1)}px)` : "none";
      this.el.classList.toggle("is-bobbing", a.dataset.bob === "true");
    },
    /** Re-measure instantly (resize, inner scroll). */
    sync() {
      if (!this.current) return;
      const { slide, anchor } = this.current;
      this.morph(slide, { anchor });
      this.el.classList.add("no-ease");
    },
  };

  /* ---------- 6. Deck ---------- */
  const deck = {
    slides: $$(".slide"),
    index: -1,
    locked: false,
    listeners: { enter: {}, leave: {} },

    on(type, id, fn) { (this.listeners[type][id] ||= []).push(fn); },
    emit(type, slide) { (this.listeners[type][slide.id] || []).forEach((fn) => fn(slide)); },

    init() {
      this.total = this.slides.length;
      this.progress = $(".progress__bar");
      this.counterCur = $(".counter__current");
      this.chapter = $(".chapter__text");
      this.prevBtn = $("[data-prev]");
      this.nextBtn = $("[data-next]");
      $(".counter__total").textContent = String(this.total).padStart(2, "0");

      // Build dots + chapter menu
      const dots = $(".dots");
      const menu = $(".menu__list");
      this.slides.forEach((s, i) => {
        const title = s.dataset.title;
        const num = String(i + 1).padStart(2, "0");
        const li = document.createElement("li");
        li.innerHTML = `<button class="dot" type="button" aria-label="Go to slide ${i + 1}: ${title}"><span class="dot__label">${num} · ${title}</span></button>`;
        li.firstChild.addEventListener("click", () => this.go(i));
        dots.appendChild(li);

        const mi = document.createElement("li");
        mi.className = "menu__item";
        mi.style.setProperty("--i", i);
        mi.innerHTML = `<button class="menu__link" type="button"><span class="menu__num">${num}</span><span class="menu__title">${title}</span></button>`;
        mi.firstChild.addEventListener("click", () => { this.toggleMenu(false); this.go(i); });
        menu.appendChild(mi);

        s.setAttribute("aria-label", `Slide ${i + 1} of ${this.total}: ${title}`);
        s.setAttribute("role", "group");
        s.setAttribute("aria-roledescription", "slide");
        s.classList.add("is-after");
      });
      this.dots = $$(".dot");
      this.menuLinks = $$(".menu__link");

      $$("[data-split]").forEach(splitText);
      $$("[data-reveal]").forEach((el) => {
        if (!el.style.getPropertyValue("--d")) {
          const siblings = $$("[data-reveal]", el.closest(".slide"));
          el.style.setProperty("--d", siblings.indexOf(el));
        }
      });
      $$("[data-depth]").forEach((el) => el.style.setProperty("--depth", el.dataset.depth));

      this.bindInput();
      const fromHash = parseInt(location.hash.replace("#", ""), 10);
      this.go(Number.isFinite(fromHash) ? clamp(fromHash - 1, 0, this.total - 1) : 0, { instant: true });
    },

    go(i, { instant = false } = {}) {
      i = clamp(i, 0, this.total - 1);
      if (i === this.index || (this.locked && !instant)) return;
      const dir = i > this.index ? 1 : -1;
      const prev = this.slides[this.index];
      this.index = i;
      const slide = this.slides[i];

      this.slides.forEach((s, j) => {
        s.classList.toggle("is-active", j === i);
        s.classList.toggle("is-before", j < i);
        s.classList.toggle("is-after", j > i);
        s.setAttribute("aria-hidden", j === i ? "false" : "true");
        s.inert = j !== i;
      });
      $(".slide__inner", slide)?.scrollTo(0, 0);

      if (prev) this.emit("leave", prev);
      this.emit("enter", slide);
      runCounters(slide);
      saturn.morph(slide);
      starfield.travel(i, dir);
      $(".nebula").style.transform = `translate3d(${(i % 3 - 1) * 3}%, ${-i * 1.2}%, 0)`;

      // UI
      this.progress.style.transform = `scaleX(${(i + 1) / this.total})`;
      this.counterCur.textContent = String(i + 1).padStart(2, "0");
      this.dots.forEach((d, j) => d.classList.toggle("is-active", j === i));
      this.dots.forEach((d, j) => d.setAttribute("aria-current", j === i ? "step" : "false"));
      this.menuLinks.forEach((d, j) => d.classList.toggle("is-current", j === i));
      this.prevBtn.disabled = i === 0;
      this.nextBtn.disabled = i === this.total - 1;
      this.chapter.classList.add("is-swapping");
      setTimeout(() => {
        this.chapter.textContent = `${String(i + 1).padStart(2, "0")} — ${slide.dataset.title}`;
        this.chapter.classList.remove("is-swapping");
      }, instant ? 0 : 350);
      $(".live").textContent = `Slide ${i + 1} of ${this.total}: ${slide.dataset.title}`;
      history.replaceState(null, "", `#${i + 1}`);
      document.documentElement.dataset.slide = slide.id;

      if (!instant) {
        this.locked = true;
        clearTimeout(this._lock);
        this._lock = setTimeout(() => (this.locked = false), reduceMotion ? 350 : 950);
      }
    },
    next() { this.go(this.index + 1); },
    prev() { this.go(this.index - 1); },

    toggleMenu(force) {
      const open = force ?? !document.body.classList.contains("menu-open");
      document.body.classList.toggle("menu-open", open);
      $(".menu-btn").setAttribute("aria-expanded", String(open));
      $(".menu").inert = !open;
      if (open) this.menuLinks[this.index]?.focus({ preventScroll: true });
    },

    /** Can the active slide's inner area scroll further in this direction? */
    canScroll(dir) {
      const inner = $(".slide__inner", this.slides[this.index]);
      if (!inner || inner.scrollHeight <= inner.clientHeight + 2) return false;
      return dir > 0
        ? inner.scrollTop + inner.clientHeight < inner.scrollHeight - 2
        : inner.scrollTop > 2;
    },

    bindInput() {
      this.prevBtn.addEventListener("click", () => this.prev());
      this.nextBtn.addEventListener("click", () => this.next());
      $$("[data-goto-next]").forEach((b) => b.addEventListener("click", () => this.next()));
      $$("[data-goto]").forEach((b) => b.addEventListener("click", () => this.go(parseInt(b.dataset.goto, 10) - 1)));
      $(".menu-btn").addEventListener("click", () => this.toggleMenu());
      $(".brand").addEventListener("click", () => { this.toggleMenu(false); this.go(0); });

      // Keyboard
      window.addEventListener("keydown", (e) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        const tag = (e.target.tagName || "").toLowerCase();
        const typing = tag === "input" || tag === "textarea" || tag === "select";
        if (e.key === "Escape") { this.toggleMenu(false); return; }
        if (typing && e.target.type === "range") return;
        if (typing) return;
        const menuOpen = document.body.classList.contains("menu-open");
        if (menuOpen) return;
        const map = {
          ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1,
          ArrowLeft: -1, ArrowUp: -1, PageUp: -1,
        };
        if (e.key in map) {
          // Space on a focused button should press the button, not advance
          if (e.key === " " && tag === "button") return;
          const dir = map[e.key];
          if ((e.key === "ArrowDown" || e.key === "ArrowUp") && this.canScroll(dir)) return;
          e.preventDefault();
          dir > 0 ? this.next() : this.prev();
        } else if (e.key === "Home") { e.preventDefault(); this.go(0); }
        else if (e.key === "End") { e.preventDefault(); this.go(this.total - 1); }
        else if (e.key.toLowerCase() === "m") { this.toggleMenu(); }
      });

      // Wheel / trackpad: accumulate, then step once per gesture
      let acc = 0, wheelTimer;
      window.addEventListener("wheel", (e) => {
        if (document.body.classList.contains("menu-open")) return;
        if (e.target.closest("[data-no-swipe]") && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        const dir = Math.sign(e.deltaY);
        if (this.canScroll(dir)) { acc = 0; return; }
        e.preventDefault();
        acc += e.deltaY;
        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(() => (acc = 0), 180);
        if (Math.abs(acc) > 60 && !this.locked) {
          acc > 0 ? this.next() : this.prev();
          acc = 0;
        }
      }, { passive: false });

      // Touch swipe (vertical or horizontal)
      let sx = 0, sy = 0, st = 0, startedScrollable = false;
      window.addEventListener("touchstart", (e) => {
        const t = e.touches[0];
        sx = t.clientX; sy = t.clientY; st = performance.now();
        startedScrollable = !!e.target.closest("[data-no-swipe]");
      }, { passive: true });
      window.addEventListener("touchend", (e) => {
        if (document.body.classList.contains("menu-open")) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - sx, dy = t.clientY - sy;
        if (performance.now() - st > 800) return;
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 60) {
          if (startedScrollable) return; // sideways scrolling inside a strip
          dx < 0 ? this.next() : this.prev();
        } else if (Math.abs(dy) > 70) {
          const dir = dy < 0 ? 1 : -1;
          if (this.canScroll(dir)) return;
          dir > 0 ? this.next() : this.prev();
        }
      }, { passive: true });

      // Keep Saturn glued to its anchor when the layout changes
      let rz;
      window.addEventListener("resize", () => {
        cancelAnimationFrame(rz);
        rz = requestAnimationFrame(() => saturn.sync());
      });
      $$(".slide__inner").forEach((inner) =>
        inner.addEventListener("scroll", () => {
          if (inner.closest(".slide") === this.slides[this.index]) saturn.sync();
        }, { passive: true })
      );
      window.addEventListener("hashchange", () => {
        const n = parseInt(location.hash.replace("#", ""), 10);
        if (Number.isFinite(n)) this.go(n - 1);
      });
    },
  };

  /* ---------- Boot ---------- */
  const starfield = new Starfield($("#starfield"));
  saturn.init();

  /* ---------- 7. Slide modules ---------- */
  /** Small tween helper for numbers in text. */
  function tweenText(el, to, { decimals = 0, duration = 1200, from = 0 } = {}) {
    cancelAnimationFrame(el._tw);
    const start = performance.now();
    const step = (now) => {
      const p = reduceMotion ? 1 : clamp((now - start) / duration, 0, 1);
      el.textContent = formatNum(lerp(from, to, easeOutExpo(p)), decimals);
      if (p < 1) el._tw = requestAnimationFrame(step);
    };
    el._tw = requestAnimationFrame(step);
  }

  /** Re-trigger the content swap animation on an element. */
  function swapIn(el) {
    el.classList.remove("is-swapping-content");
    void el.offsetWidth;
    el.classList.add("is-swapping-content");
  }

  /** Run a rAF loop only while a slide is on screen. */
  function slideLoop(id, fn) {
    let raf = 0, last = 0;
    const tick = (now) => {
      const dt = Math.min(50, now - (last || now)) / 1000;
      last = now;
      fn(dt, now);
      raf = requestAnimationFrame(tick);
    };
    deck.on("enter", id, () => { cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(tick); });
    deck.on("leave", id, () => cancelAnimationFrame(raf));
  }

  /* ----- 03 · Size comparison ----- */
  (function sizeModule() {
    const slide = $("#s-size");
    const box = $(".compare", slide);
    const canvas = $(".compare__canvas", slide);
    const ctx = canvas.getContext("2d");
    const tabs = $$(".tab", slide);
    const pill = document.createElement("span");
    pill.className = "tabs__pill";
    $(".tabs", slide).prepend(pill);
    const num = $(".compare__num", slide);
    const text = $(".compare__text", slide);
    const readout = $(".compare__readout", slide);
    const modes = {
      width: { n: 9, text: "would fit side by side across Saturn’s middle. Saturn is 116,460 km wide. Earth is only 12,742 km wide." },
      volume: { n: 764, text: "could fit inside Saturn, if it were a hollow ball. That is how much space the planet takes up." },
      mass: { n: 95, text: "together would weigh about as much as Saturn. That sounds heavy, but for its size Saturn is very light — as you will see next." },
    };
    let mode = "width", raf = 0, W = 0, dpr = 1;

    const movePill = () => {
      const t = tabs.find((b) => b.dataset.mode === mode);
      pill.style.width = `${t.offsetWidth}px`;
      pill.style.transform = `translateX(${t.offsetLeft - 4}px)`;
    };
    const fit = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = box.offsetWidth;
      canvas.width = canvas.height = Math.round(W * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    // Sunflower (Vogel) spiral packs dots evenly inside a disc
    const spiral = (count, radius) => Array.from({ length: count }, (_, i) => {
      const r = radius * Math.sqrt((i + 0.5) / count);
      const a = i * 2.39996323;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });

    const drawEarth = (x, y, r, alpha) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#3d8ee0";
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      if (r > 2.2) {
        ctx.fillStyle = "#bfe2ff";
        ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.38, 0, Math.PI * 2); ctx.fill();
      }
    };

    function animateDots() {
      cancelAnimationFrame(raf);
      fit();
      ctx.clearRect(0, 0, W, W);
      if (mode === "width") return;
      const cx = W / 2, cy = W / 2, R = W * 0.2;
      const count = modes[mode].n;
      const earthR = W * 0.0219;
      const dotR = mode === "volume" ? R * 0.031 : earthR * 0.92;
      const clusterR = mode === "volume" ? R * 0.96 : R * 1.02;
      const pts = spiral(count, clusterR);
      const duration = mode === "volume" ? 2400 : 1800;
      const start = performance.now();
      const frame = (now) => {
        const p = reduceMotion ? 1 : clamp((now - start) / duration, 0, 1);
        const shown = Math.floor(easeInOut(p) * count);
        ctx.clearRect(0, 0, W, W);
        // soft disc behind the dots
        ctx.globalAlpha = 0.55 * p;
        ctx.fillStyle = "#04050a";
        ctx.beginPath(); ctx.arc(cx, cy, R * 1.02, 0, Math.PI * 2); ctx.fill();
        for (let i = 0; i < shown; i++) {
          const [x, y] = pts[i];
          drawEarth(cx + x, cy + y, dotR, 0.92);
        }
        // the newest dots fall in from above
        for (let i = shown; i < Math.min(count, shown + 6); i++) {
          const [x, y] = pts[i];
          const k = (i - shown) / 6;
          drawEarth(cx + x, cy + y - 40 * k, dotR, 0.5 * (1 - k));
        }
        ctx.globalAlpha = 1;
        num.textContent = formatNum(shown, 0);
        if (p < 1) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }

    function setMode(m, { animate = true } = {}) {
      mode = m;
      tabs.forEach((t) => {
        const on = t.dataset.mode === m;
        t.classList.toggle("is-active", on);
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
      });
      box.classList.remove("is-width", "is-volume", "is-mass");
      box.classList.add(`is-${m}`);
      movePill();
      text.textContent = modes[m].text;
      swapIn(readout);
      if (m === "width") tweenText(num, modes[m].n, { duration: 900 });
      if (animate) animateDots(); else { cancelAnimationFrame(raf); fit(); ctx.clearRect(0, 0, W, W); }
    }

    tabs.forEach((t, i) => {
      t.addEventListener("click", () => setMode(t.dataset.mode));
      t.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault(); e.stopPropagation();
        const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
        next.focus(); setMode(next.dataset.mode);
      });
    });
    deck.on("enter", "s-size", () => setTimeout(() => setMode("width"), 50));
    deck.on("leave", "s-size", () => cancelAnimationFrame(raf));
    window.addEventListener("resize", () => { movePill(); if (deck.slides[deck.index] === slide && mode !== "width") animateDots(); });
    box.classList.add("is-width");
  })();

  /* ----- 05 · Orbit clock + age calculator ----- */
  (function timeModule() {
    const slide = $("#s-time");
    const earth = $(".orbit__earth", slide);
    const sat = $(".orbit__saturn", slide);
    const years = $(".orbit__years", slide);
    const readout = $(".orbit__readout", slide);
    const EARTH_YEAR = 2.2;          // seconds of animation per Earth year
    const SATURN_YEAR = 29.46;       // Earth years
    let t = 0;
    const place = () => {
      const a1 = -(t / EARTH_YEAR) * Math.PI * 2 - Math.PI / 2;
      const a2 = -(t / (EARTH_YEAR * SATURN_YEAR)) * Math.PI * 2 - Math.PI / 2;
      earth.setAttribute("transform", `translate(${(Math.cos(a1) * 82).toFixed(1)} ${(Math.sin(a1) * 82).toFixed(1)})`);
      sat.setAttribute("transform", `translate(${(Math.cos(a2) * 250).toFixed(1)} ${(Math.sin(a2) * 250).toFixed(1)})`);
      const y = (t / EARTH_YEAR) % SATURN_YEAR;
      years.textContent = y.toFixed(1);
    };
    deck.on("enter", "s-time", () => { t = 0; place(); });
    slideLoop("s-time", (dt) => {
      const before = (t / EARTH_YEAR) % SATURN_YEAR;
      t += dt * (reduceMotion ? 0.3 : 1);
      if ((t / EARTH_YEAR) % SATURN_YEAR < before) swapIn(readout); // a Saturn year completed
      place();
    });
    place();

    const input = $("#age-input");
    const out = $(".age__out", slide);
    const update = () => {
      const age = clamp(parseFloat(input.value) || 0, 0, 150);
      const s = age / SATURN_YEAR;
      const shown = s < 1 ? s.toFixed(2) : s.toFixed(1);
      out.innerHTML = age
        ? `On Saturn you would be <b>${shown}</b> ${shown === "1.0" ? "year" : "years"} old.`
        : "Type your age to find out.";
    };
    input.addEventListener("input", update);
    update();
  })();

  /* ----- 07 · Ring explorer ----- */
  (function ringModule() {
    const slide = $("#s-ring-explorer");
    const svg = $(".explorer__svg", slide);
    const chips = $(".chips", slide);
    const panel = $(".explorer__panel", slide);
    const K = 2.8;            // display units per 1,000 km (inner system)
    const TILT = 0.42;
    const rings = [
      { id: "D", name: "D ring", r: [187, 208], c: "#8c7a5e", o: 0.35, kicker: "Closest to Saturn",
        text: "The D ring is the innermost ring. It is so faint that it was only seen properly by visiting spacecraft.",
        facts: [["From centre", "66,900 km"], ["Width", "7,500 km"], ["Look", "Very faint"]] },
      { id: "C", name: "C ring", r: [209, 258], c: "#a68e6c", o: 0.6, kicker: "The “crepe” ring",
        text: "The C ring is wide but thin and dusty. You can see stars shining through it, like through a veil.",
        facts: [["From centre", "74,500 km"], ["Width", "17,500 km"], ["Look", "See-through"]] },
      { id: "B", name: "B ring", r: [258, 329], c: "#efd9aa", o: 0.95, kicker: "The biggest and brightest",
        text: "The B ring is the brightest and heaviest ring. It holds most of the material in the whole ring system. It is about as wide as two Earths.",
        facts: [["From centre", "92,000 km"], ["Width", "25,500 km"], ["Look", "Bright, thick"]] },
      { id: "Cassini", name: "Cassini Division", r: [329, 342], c: "#3a2f22", o: 0.5, hit: 16, kicker: "A dark gap",
        text: "This 4,700 km gap looks empty, but it is not — it just has fewer pieces of ice. The pull of the moon Mimas keeps it clear. Giovanni Cassini spotted it in 1675.",
        facts: [["From centre", "117,600 km"], ["Width", "4,700 km"], ["Found", "1675"]] },
      { id: "A", name: "A ring", r: [342, 383], c: "#d8c194", o: 0.85, kicker: "The outer bright ring",
        text: "The A ring is the outermost of the bright rings. A tiny moon called Pan sweeps a clean lane through it, called the Encke Gap.",
        facts: [["From centre", "122,200 km"], ["Width", "14,600 km"], ["Hides", "Moon Pan"]] },
      { id: "F", name: "F ring", r: [390, 394], c: "#ecdcbc", o: 0.8, hit: 16, kicker: "The twisted ring",
        text: "The F ring is narrow and looks knotted and braided. Two little “shepherd moons”, Prometheus and Pandora, guide it on each side.",
        facts: [["From centre", "140,200 km"], ["Width", "~500 km"], ["Guards", "2 moons"]] },
      { id: "G", name: "G ring", r: [416, 430], c: "#9b8c74", o: 0.35, kicker: "The faint dusty ring",
        text: "The G ring is thin and dusty. It is made of tiny grains, like smoke, so it is hard to see.",
        facts: [["From centre", "166,000 km"], ["Width", "9,000 km"], ["Look", "Faint, dusty"]] },
      { id: "E", name: "E ring", r: [440, 486], c: "#a9d4f0", o: 0.18, kicker: "Made by a moon",
        text: "The E ring is huge and very faint. It is made of ice blasted into space by the geysers of the moon Enceladus! (Drawn smaller here.)",
        facts: [["From centre", "180,000 km"], ["Width", "~300,000 km"], ["Source", "Enceladus"]] },
    ];

    const ns = "http://www.w3.org/2000/svg";
    const bandMarkup = () => rings.map((rg) => {
      const mid = (rg.r[0] + rg.r[1]) / 2, w = rg.r[1] - rg.r[0];
      return `<g class="ring-band" data-ring="${rg.id}">
        <circle r="${mid}" stroke="${rg.c}" stroke-opacity="${rg.o}" stroke-width="${w}"/>
        <circle class="ring-band__edge" r="${rg.r[0]}"/><circle class="ring-band__edge" r="${rg.r[1]}"/>
        <circle class="ring-band__hit" r="${mid}" stroke-width="${Math.max(w, rg.hit || 0)}"/>
      </g>`;
    }).join("");
    const planetR = 60.27 * K;
    svg.innerHTML = `
      <defs>
        <clipPath id="rx-back"><rect x="-500" y="-500" width="1000" height="500"/></clipPath>
        <clipPath id="rx-front"><rect x="-500" y="0" width="1000" height="500"/></clipPath>
        <radialGradient id="rx-planet" cx="38%" cy="32%" r="75%">
          <stop offset="0" stop-color="#f3dfb0"/><stop offset=".55" stop-color="#c9a46a"/><stop offset="1" stop-color="#3b2d1b"/>
        </radialGradient>
      </defs>
      <g class="rx-back" clip-path="url(#rx-back)"><g transform="scale(1 ${TILT})" fill="none">${bandMarkup()}</g></g>
      <circle r="${planetR}" fill="url(#rx-planet)"/>
      <g class="rx-front" clip-path="url(#rx-front)"><g transform="scale(1 ${TILT})" fill="none">${bandMarkup()}</g></g>
      <g class="rx-label" transform="translate(0 ${-planetR - 14})"><text text-anchor="middle">SATURN</text></g>`;

    rings.forEach((rg) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = rg.name;
      b.dataset.ring = rg.id;
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => select(rg.id));
      chips.appendChild(b);
    });

    function select(id) {
      const rg = rings.find((r) => r.id === id);
      svg.classList.add("has-active");
      $$(".ring-band", svg).forEach((g) => g.classList.toggle("is-active", g.dataset.ring === id));
      $$(".chip", chips).forEach((c) => {
        c.classList.toggle("is-active", c.dataset.ring === id);
        c.setAttribute("aria-pressed", String(c.dataset.ring === id));
      });
      $(".panel__kicker", panel).textContent = rg.kicker;
      $(".panel__title", panel).textContent = rg.name;
      $(".panel__text", panel).textContent = rg.text;
      $(".panel__facts", panel).innerHTML = rg.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
      swapIn(panel);
    }

    svg.addEventListener("click", (e) => {
      const g = e.target.closest(".ring-band");
      if (g) select(g.dataset.ring);
    });
    svg.addEventListener("pointerover", (e) => {
      const g = e.target.closest(".ring-band");
      $$(".ring-band", svg).forEach((x) => x.classList.toggle("is-hover", !!g && x.dataset.ring === g.dataset.ring));
    });
    svg.addEventListener("pointerleave", () => $$(".ring-band", svg).forEach((x) => x.classList.remove("is-hover")));
    select("B");
  })();

  /* ----- 08 · Moons ----- */
  (function moonModule() {
    const slide = $("#s-moons");
    const svg = $(".moons__svg", slide);
    const card = $(".moon-card", slide);
    const orb = $(".moon-card__orb", slide);
    const TILT = 0.3, ROT = -16 * (Math.PI / 180);
    const PLANET = 80;  // planet radius in svg units (anchor is 40% of the box)
    const moons = [
      { id: "mimas", name: "Mimas", r: 215, size: 6, c: "#c9c4bb", hi: "#fffaf0", kicker: "The crater moon", wide: "396 km", found: "1789",
        text: "Mimas has one giant crater, Herschel, that is about a third as wide as the whole moon. It makes Mimas look like a giant eye." },
      { id: "enceladus", name: "Enceladus", r: 252, size: 7, c: "#cfeaff", hi: "#ffffff", kicker: "The ocean moon", wide: "504 km", found: "1789",
        text: "Enceladus is the shiniest object in the Solar System. Jets of water shoot out from an ocean hidden under its ice." },
      { id: "tethys", name: "Tethys", r: 290, size: 9, c: "#d8d4cc", hi: "#fffdf8", kicker: "The canyon moon", wide: "1,062 km", found: "1684",
        text: "Tethys is made almost entirely of ice. A huge canyon called Ithaca Chasma runs three-quarters of the way around it." },
      { id: "dione", name: "Dione", r: 328, size: 9, c: "#cfcac0", hi: "#fffdf6", kicker: "The cliff moon", wide: "1,123 km", found: "1684",
        text: "Dione is covered in bright cliffs of ice, hundreds of metres tall. It may hide an ocean deep inside." },
      { id: "rhea", name: "Rhea", r: 372, size: 11, c: "#bdb7ad", hi: "#f8f4ec", kicker: "The second biggest", wide: "1,527 km", found: "1672",
        text: "Rhea is Saturn’s second-largest moon. It is a cold, icy world covered in old craters." },
      { id: "titan", name: "Titan", r: 428, size: 17, c: "#e39a4c", hi: "#ffd9a0", kicker: "The giant moon", wide: "5,150 km", found: "1655",
        text: "Titan is bigger than the planet Mercury. It has a thick orange sky, and lakes and seas of liquid methane." },
      { id: "iapetus", name: "Iapetus", r: 486, size: 10, c: "#7f7465", hi: "#efe8d8", kicker: "The two-tone moon", wide: "1,469 km", found: "1671", incline: -8,
        text: "One side of Iapetus is as dark as coal, the other as bright as snow. A tall ridge runs around its middle, like a walnut." },
    ];
    let selected = "titan";
    const ns = "http://www.w3.org/2000/svg";
    const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

    // Orbits: back halves sit "behind" Saturn (masked), front halves pass in front.
    const orbitEllipse = (m) => `<ellipse class="moon-orbit" data-moon="${m.id}" rx="${m.r}" ry="${(m.r * TILT).toFixed(1)}"/>`;
    const deg = -16;
    svg.innerHTML = `
      <defs>
        <clipPath id="mo-back"><rect x="-600" y="-600" width="1200" height="600"/></clipPath>
        <clipPath id="mo-front"><rect x="-600" y="0" width="1200" height="600"/></clipPath>
        <mask id="mo-hole" maskUnits="userSpaceOnUse" x="-600" y="-600" width="1200" height="1200">
          <rect x="-600" y="-600" width="1200" height="1200" fill="#fff"/><circle r="${PLANET}" fill="#000"/>
        </mask>
      </defs>
      <g mask="url(#mo-hole)">
        ${moons.map((m) => `<g transform="rotate(${deg + (m.incline || 0)})"><g clip-path="url(#mo-back)">${orbitEllipse(m)}</g></g>`).join("")}
      </g>
      ${moons.map((m) => `<g transform="rotate(${deg + (m.incline || 0)})"><g clip-path="url(#mo-front)">${orbitEllipse(m)}</g></g>`).join("")}
      <g class="moon-layer"></g>`;
    const layer = $(".moon-layer", svg);

    moons.forEach((m, i) => {
      m.angle = (i * 2.1) % (Math.PI * 2);
      m.speed = 0.55 * Math.pow(215 / m.r, 1.5);  // Kepler: farther = slower
      const g = document.createElementNS(ns, "g");
      g.setAttribute("class", "moon");
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      g.setAttribute("aria-label", `${m.name}, ${m.kicker}`);
      g.dataset.moon = m.id;
      g.innerHTML = `
        <circle class="moon__hit" r="${Math.max(24, m.size + 14)}"/>
        <circle class="moon__ring" r="${m.size + 8}"/>
        <circle class="moon__glow" r="${m.size * 2.2}" fill="${m.c}"/>
        <circle class="moon__body" r="${m.size}" fill="url(#mg-${m.id})"/>
        <text class="moon__label" y="${-m.size - 14}" text-anchor="middle">${m.name}</text>`;
      const grad = document.createElementNS(ns, "radialGradient");
      grad.setAttribute("id", `mg-${m.id}`);
      grad.setAttribute("cx", "35%"); grad.setAttribute("cy", "32%"); grad.setAttribute("r", "70%");
      grad.innerHTML = m.id === "iapetus"
        ? `<stop offset="0" stop-color="#f4eee0"/><stop offset=".48" stop-color="#d9d0bf"/><stop offset=".52" stop-color="#2c241d"/><stop offset="1" stop-color="#120e0a"/>`
        : `<stop offset="0" stop-color="${m.hi}"/><stop offset=".55" stop-color="${m.c}"/><stop offset="1" stop-color="#15130f"/>`;
      $("defs", svg).appendChild(grad);
      g.addEventListener("click", () => select(m.id));
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); select(m.id); }
      });
      layer.appendChild(g);
      m.el = g;
    });

    function place() {
      for (const m of moons) {
        const lx = Math.cos(m.angle) * m.r;
        const ly = Math.sin(m.angle) * m.r * TILT;
        const [x, y] = rot(lx, ly, ROT + ((m.incline || 0) * Math.PI) / 180);
        const behind = ly < 0;
        const hidden = behind && Math.hypot(x, y) < PLANET + m.size * 0.6;
        m.el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        m.el.style.opacity = hidden ? "0" : behind ? "0.75" : "1";
        // Moons in front of the planet should draw above the ones behind it
        m.z = ly;
      }
      moons.slice().sort((a, b) => a.z - b.z).forEach((m) => layer.appendChild(m.el));
    }

    function select(id) {
      selected = id;
      const m = moons.find((x) => x.id === id);
      moons.forEach((x) => x.el.classList.toggle("is-selected", x.id === id));
      $$(".moon-orbit", svg).forEach((o) => o.classList.toggle("is-selected", o.dataset.moon === id));
      orb.style.setProperty("--moon", m.c);
      orb.style.setProperty("--moon-hi", m.hi);
      orb.classList.toggle("is-iapetus", id === "iapetus");
      $(".panel__kicker", card).textContent = m.kicker;
      $(".panel__title", card).textContent = m.name;
      $(".panel__text", card).textContent = m.text;
      $(".panel__facts", card).innerHTML = `<div><dt>Width</dt><dd>${m.wide}</dd></div><div><dt>Discovered</dt><dd>${m.found}</dd></div>`;
      swapIn(card);
    }

    let paused = false;
    svg.addEventListener("pointerenter", () => (paused = true));
    svg.addEventListener("pointerleave", () => (paused = false));
    slideLoop("s-moons", (dt) => {
      const k = (paused ? 0.15 : 1) * (reduceMotion ? 0.2 : 1);
      // Counter-clockwise as seen from above Saturn's north pole
      moons.forEach((m) => (m.angle += m.speed * dt * k));
      place();
    });
    place();
    select(selected);
  })();

  /* ----- 09 · Titan haze toggle ----- */
  (function titanModule() {
    const slide = $("#s-titan");
    const world = $(".world--titan", slide);
    const btn = $(".world__toggle", slide);
    btn.addEventListener("click", () => {
      const clear = !world.classList.contains("is-clear");
      world.classList.toggle("is-clear", clear);
      btn.setAttribute("aria-pressed", String(clear));
      btn.textContent = clear ? "Bring back the haze" : "See through the haze";
    });
  })();

  /* ----- 10 · Enceladus geysers ----- */
  (function enceladusModule() {
    const slide = $("#s-enceladus");
    const plumes = $(".plumes", slide);
    const btn = $(".world__toggle", slide);
    const rnd = seeded(11);
    const jets = [-0.34, -0.14, 0.06, 0.26];   // tiger-stripe positions across the south pole
    let html = "";
    const count = isTouch ? 56 : 96;
    for (let i = 0; i < count; i++) {
      const jet = jets[i % jets.length];
      const spread = (rnd() - 0.5) * 0.9;
      html += `<i style="--x0:${(50 + jet * 100).toFixed(1)}%;--x:${(jet * 90 + spread * 110).toFixed(0)}px;--y:${(110 + rnd() * 190).toFixed(0)}px;--s:${(3 + rnd() * 6).toFixed(1)}px;--t:${(2.6 + rnd() * 2.4).toFixed(2)}s;--dl:${(-rnd() * 5).toFixed(2)}s"></i>`;
    }
    plumes.innerHTML = html;
    btn.addEventListener("click", () => {
      plumes.classList.remove("is-burst");
      void plumes.offsetWidth;
      plumes.classList.add("is-burst");
      clearTimeout(plumes._t);
      plumes._t = setTimeout(() => plumes.classList.remove("is-burst"), 3200);
    });
  })();

  /* ----- 12 · Cassini timeline + spacecraft ----- */
  (function cassiniModule() {
    const slide = $("#s-cassini");
    const list = $(".timeline", slide);
    const panel = $(".timeline__panel", slide);
    const path = $(".cassini__path path", slide);
    const svg = $(".cassini__path", slide);
    const craft = $(".cassini__craft", slide);
    const events = [
      { year: "1997", label: "Launch", title: "Lift-off", text: "Cassini blasts off from Florida on 15 October 1997. It carries a small passenger: the Huygens probe, built to land on Titan." },
      { year: "2004", label: "Arrival", title: "Welcome to Saturn", text: "After a seven-year trip of about 3.5 billion km, Cassini fires its engine and slips into orbit around Saturn on 1 July 2004." },
      { year: "2005", label: "Titan landing", title: "Huygens touches down", text: "On 14 January 2005, Huygens floats down by parachute and lands on Titan. It is still the farthest landing ever made." },
      { year: "2005", label: "Ocean moon", title: "Jets on Enceladus", text: "Cassini spots icy jets spraying from Enceladus. It is the first clue to a hidden ocean under the moon’s ice." },
      { year: "2017", label: "Grand Finale", title: "Diving through the gap", text: "Running low on fuel, Cassini makes 22 daring dives through the narrow gap between Saturn and its rings — places no spacecraft had ever been." },
      { year: "2017", label: "Farewell", title: "The final plunge", text: "On 15 September 2017 Cassini dives into Saturn and burns up like a meteor. This keeps the moons that might hold life safe from Earth germs." },
    ];
    list.innerHTML = events.map((e, i) => `<li><button class="tl-btn" type="button" data-i="${i}" aria-pressed="false"><span class="tl-btn__year">${e.year}</span><span class="tl-btn__label">${e.label}</span></button></li>`).join("");
    const btns = $$(".tl-btn", list);
    let current = 0, u = 0, uTarget = 0, auto = true, autoTimer;

    function select(i, fromUser) {
      current = i;
      if (fromUser) auto = false;
      btns.forEach((b, j) => { b.classList.toggle("is-active", j === i); b.setAttribute("aria-pressed", String(j === i)); });
      const e = events[i];
      $(".panel__kicker", panel).textContent = `${e.year} · ${e.label}`;
      $(".panel__title", panel).textContent = e.title;
      $(".panel__text", panel).textContent = e.text;
      swapIn(panel);
      uTarget = 0.06 + (i / (events.length - 1)) * 0.94;
    }
    btns.forEach((b, i) => b.addEventListener("click", () => select(i, true)));

    const L = path.getTotalLength();
    slideLoop("s-cassini", (dt) => {
      u = lerp(u, uTarget, 1 - Math.pow(0.04, dt));
      const W = svg.clientWidth, H = svg.clientHeight;
      const p = path.getPointAtLength(u * L);
      const q = path.getPointAtLength(Math.min(L, u * L + 2));
      const x = (p.x * W) / 1000, y = (p.y * H) / 600;
      const ang = Math.atan2(((q.y - p.y) * H) / 600, ((q.x - p.x) * W) / 1000) * (180 / Math.PI);
      const fade = u > 0.97 ? clamp((1 - u) / 0.03, 0, 1) : 1;
      craft.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${(ang + 90).toFixed(1)}deg) scale(${0.6 + fade * 0.4})`;
      craft.style.opacity = fade.toFixed(2);
    });
    deck.on("enter", "s-cassini", () => {
      auto = true; u = 0; select(0);
      clearInterval(autoTimer);
      autoTimer = setInterval(() => { if (auto) select((current + 1) % events.length); }, 5200);
    });
    deck.on("leave", "s-cassini", () => clearInterval(autoTimer));
    select(0);
  })();

  /* ----- 13 · Telescope zoom ----- */
  (function observeModule() {
    const slide = $("#s-observe");
    const scope = $(".scope", slide);
    const range = $("#zoom");
    const anchor = $(".scope__anchor", slide);
    const level = $(".scope__level", slide);
    const caption = document.createElement("p");
    caption.className = "scope__caption";
    caption.setAttribute("aria-live", "polite");
    $(".scope__view", slide).after(caption);
    const levels = [
      { s: "3%", blur: 1.2, name: "Your eyes · 1×", text: "A bright, steady, golden dot." },
      { s: "11%", blur: 0.9, name: "Binoculars · 10×", text: "A small oval. The rings blur into little “ears”." },
      { s: "44%", blur: 0, name: "Small telescope · 30×", text: "The rings! And a dot nearby — that’s Titan." },
      { s: "94%", blur: 0, name: "Big telescope · 150×", text: "Cloud bands, the ring shadow and the Cassini Division." },
    ];
    function apply(i, animate = true) {
      const l = levels[i];
      anchor.style.setProperty("--s", l.s);
      anchor.dataset.blur = String(l.blur);
      scope.dataset.level = String(i);
      level.textContent = l.name;
      caption.textContent = l.text;
      range.setAttribute("aria-valuetext", l.name);
      range.style.setProperty("--p", `${(i / 3) * 100}%`);
      if (animate && deck.slides[deck.index] === slide) saturn.morph(slide, { mode: "quick" });
    }
    range.addEventListener("input", () => apply(parseInt(range.value, 10)));
    apply(2, false);
  })();

  /* ----- 14 · Flip cards ----- */
  $$("#s-facts .card__btn").forEach((b) => b.addEventListener("click", () => {
    const on = !b.classList.contains("is-flipped");
    b.classList.toggle("is-flipped", on);
    b.setAttribute("aria-pressed", String(on));
  }));
  deck.on("leave", "s-facts", (s) => $$(".card__btn", s).forEach((b) => { b.classList.remove("is-flipped"); b.setAttribute("aria-pressed", "false"); }));

  /* ----- 15 · Quiz ----- */
  (function quizModule() {
    const slide = $("#s-quiz");
    const body = $(".quiz__body", slide);
    const nEl = $(".quiz__n", slide);
    const bar = $(".quiz__bar", slide);
    const top = $(".quiz__top", slide);
    const questions = [
      { q: "Saturn is which planet from the Sun?", a: ["The 4th", "The 6th", "The 8th"], c: 1, why: "Saturn is the 6th planet, after Mercury, Venus, Earth, Mars and Jupiter." },
      { q: "What are Saturn’s rings mostly made of?", a: ["Gas", "Ice", "Lava"], c: 1, why: "The rings are mostly water ice, from tiny grains to chunks as big as a house." },
      { q: "Which moon has a thick, orange sky?", a: ["Titan", "Enceladus", "Mimas"], c: 0, why: "Titan is the only moon in the Solar System with a thick atmosphere." },
      { q: "Why could Saturn float in a giant bathtub?", a: ["It is very cold", "It is hollow", "It is less dense than water"], c: 2, why: "Saturn is so light for its size that it is less dense than water." },
      { q: "Which spacecraft orbited Saturn for 13 years?", a: ["Voyager", "Cassini", "Hubble"], c: 1, why: "Cassini studied Saturn from 2004 to 2017, then dived into the planet." },
      { q: "How long is one year on Saturn?", a: ["About 1 Earth year", "About 10 Earth years", "About 29 Earth years"], c: 2, why: "Saturn takes about 29.5 Earth years to go once around the Sun." },
    ];
    $(".quiz__total", slide).textContent = questions.length;
    let i = 0, score = 0;

    function render() {
      const item = questions[i];
      nEl.textContent = i + 1;
      bar.style.setProperty("--p", i / questions.length);
      top.hidden = false;
      body.innerHTML = `
        <h3 class="quiz__q">${item.q}</h3>
        <div class="quiz__options">${item.a.map((t, j) => `<button class="quiz__opt" type="button" data-j="${j}"><span class="quiz__key">${"ABC"[j]}</span>${t}</button>`).join("")}</div>
        <div class="quiz__feedback" hidden></div>`;
      swapIn(body);
      $$(".quiz__opt", body).forEach((b) => b.addEventListener("click", () => answer(parseInt(b.dataset.j, 10))));
    }

    function answer(j) {
      const item = questions[i];
      const ok = j === item.c;
      if (ok) score++;
      $$(".quiz__opt", body).forEach((b, k) => {
        b.disabled = true;
        if (k === item.c) b.classList.add("is-correct");
        else if (k === j) b.classList.add("is-wrong");
      });
      const fb = $(".quiz__feedback", body);
      fb.hidden = false;
      fb.innerHTML = `<p><b class="${ok ? "ok" : "no"}">${ok ? "Correct!" : "Not quite."}</b> ${item.why}</p>
        <button class="btn quiz__next" type="button">${i < questions.length - 1 ? "Next question" : "See my score"}
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 8h11M9 4l4 4-4 4"/></svg></button>`;
      bar.style.setProperty("--p", (i + 1) / questions.length);
      const next = $(".quiz__next", fb);
      next.addEventListener("click", () => { i++; i < questions.length ? render() : results(); });
      next.focus({ preventScroll: true });
    }

    function results() {
      const total = questions.length;
      const msg = score === total ? "Perfect! You are a true Saturn expert."
        : score >= total - 2 ? "Great job! You really know your rings from your moons."
        : score >= 2 ? "Nice try! Take the journey again and you’ll ace it."
        : "Every astronomer starts somewhere. Try the journey again!";
      top.hidden = true;
      body.innerHTML = `
        <div class="quiz__result">
          <p class="panel__kicker">Your score</p>
          <p class="quiz__score"><span class="quiz__score-n">0</span><small>/ ${total}</small></p>
          <p class="quiz__msg">${msg}</p>
          <p class="quiz__farewell">Thank you for travelling with us. Next time the sky is clear, look up — Saturn is waiting.</p>
          <div class="quiz__actions">
            <button class="btn quiz__retry" type="button">Try the quiz again</button>
            <button class="btn btn--ghost quiz__restart" type="button">Restart the journey</button>
          </div>
        </div>`;
      swapIn(body);
      tweenText($(".quiz__score-n", body), score, { duration: 1100 });
      $(".quiz__retry", body).addEventListener("click", reset);
      $(".quiz__restart", body).addEventListener("click", () => { deck.go(0); setTimeout(reset, 1200); });
      if (score >= Math.ceil(total / 2)) burst($(".quiz__score", body));
    }

    function burst(target) {
      if (reduceMotion) return;
      const host = document.createElement("div");
      host.className = "confetti";
      host.setAttribute("aria-hidden", "true");
      let h = "";
      for (let k = 0; k < 42; k++) {
        const a = (k / 42) * Math.PI * 2 + Math.random() * 0.3;
        const d = 80 + Math.random() * 160;
        h += `<i style="--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d - 40).toFixed(0)}px;--r:${Math.round(Math.random() * 720)}deg;--dl:${(Math.random() * 0.15).toFixed(2)}s"></i>`;
      }
      host.innerHTML = h;
      target.appendChild(host);
      setTimeout(() => host.remove(), 2200);
    }

    function reset() { i = 0; score = 0; render(); }
    render();
  })();

  // Start once fonts are ready so text splitting measures correctly
  const start = () => {
    if (isTouch) $(".hint").innerHTML = "Swipe or tap the arrows";
    // Let the intro breathe for a moment, then lift the curtain and fly Saturn in
    setTimeout(() => {
      document.body.classList.add("is-ready");
      deck.init();
    }, reduceMotion ? 0 : 900);
  };

  // Soft light that follows the pointer (desktop only)
  if (!isTouch && !reduceMotion) {
    const light = $(".cursor-light");
    let lx = innerWidth / 2, ly = innerHeight / 2, tx = lx, ty = ly, on = false;
    window.addEventListener("pointermove", (e) => {
      tx = e.clientX; ty = e.clientY;
      if (!on) { on = true; light.classList.add("is-on"); loop(); }
    }, { passive: true });
    const loop = () => {
      lx = lerp(lx, tx, 0.12); ly = lerp(ly, ty, 0.12);
      light.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0)`;
      if (Math.abs(lx - tx) + Math.abs(ly - ty) > 0.5) requestAnimationFrame(loop); else on = false;
    };
  }
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]).then(start);
  } else start();

  // Expose for debugging & later modules
  window.SATURN = { deck, saturn, starfield, buildSaturn, runCounters, utils: { $, $$, clamp, lerp, easeInOut, seeded, reduceMotion, isTouch } };
})();
