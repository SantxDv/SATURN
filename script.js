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

    const rings = `<g fill="none" transform="scale(1 ${sinB})">${ringlets}${spin}</g>`;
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

    return `
<svg class="saturn-svg" viewBox="-500 -500 1000 1000" aria-hidden="true" focusable="false">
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
  <g transform="rotate(-16)">
    <g clip-path="url(#${uid}-back)">${rings}${shadow}</g>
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
</svg>`;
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
        return;
      }
      const r = this.layoutRect(a, slide);
      const s = r.w / 1000;
      const tx = r.x + r.w / 2 - 500;
      const ty = r.y + r.h / 2 - 500;
      const tilt = parseFloat(a.dataset.tilt || "0");
      this.el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${s.toFixed(4)}) rotate(${tilt}deg)`;
      this.el.style.opacity = a.dataset.opacity || "1";
      this.el.style.filter = a.dataset.blur ? `blur(${a.dataset.blur}px)` : "";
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
        if (e.target.closest("[data-no-swipe]")) return;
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
        if (startedScrollable || document.body.classList.contains("menu-open")) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - sx, dy = t.clientY - sy;
        if (performance.now() - st > 800) return;
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 60) {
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
  // (interactive modules register here with deck.on("enter", id, fn))

  // Start once fonts are ready so text splitting measures correctly
  const start = () => {
    deck.init();
    requestAnimationFrame(() => document.body.classList.add("is-ready"));
  };
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]).then(start);
  } else start();

  // Expose for debugging & later modules
  window.SATURN = { deck, saturn, starfield, buildSaturn, runCounters, utils: { $, $$, clamp, lerp, easeInOut, seeded, reduceMotion, isTouch } };
})();
