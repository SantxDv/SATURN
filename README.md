# Saturn — The Jewel of the Solar System

A cinematic, 15-slide presentation website about Saturn. Plain HTML, CSS and JavaScript — no build step, no libraries.

**Run it:** open `index.html` in a browser, or serve the folder (`python3 -m http.server`) and visit `http://localhost:8000`.

## Navigate
- **Keyboard:** `←` `→` `↑` `↓`, `Space`, `Page Up/Down`, `Home`, `End`, `M` for the chapters menu, `Esc` to close it
- **Mouse / trackpad:** scroll, the side dots, or the arrow buttons
- **Touch:** swipe up/down or left/right
- **Deep links:** `index.html#7` opens slide 7

## Chapters
1. Saturn · 2. Meet Saturn · 3. How big is it? · 4. A planet that could float · 5. Days & years · 6. The rings · 7. Ring explorer · 8. A family of moons · 9. Titan · 10. Enceladus · 11. Atmosphere & storms · 12. The Cassini mission · 13. How to see it · 14. Fun facts · 15. Quiz

## How it's built
- `index.html` — all slide content
- `style.css` — design tokens, layouts, transitions, responsive rules
- `script.js` — starfield, procedural SVG Saturn, slide engine, interactive modules

**Shared-element morph:** one Saturn lives outside the slides. Each slide has an invisible `.saturn-anchor` box, and on every slide change Saturn flies into that box (position, size, tilt, blur). To move it on a slide, restyle that slide's anchor in CSS.

**Performance:** the ring and planet art is painted once and cached. Only two small particle layers animate. Animations pause when their slide is off screen, and `prefers-reduced-motion` is respected.
