// Angle's theme brand: the lines motif and the ANGLE lockup, drawn into a scene's own <svg> so no scene repeats their
// paths. The mark is split into its two pieces so they can meet. The paths are @angleos/brand's marks, KB.angleMarks
// from the brand layer's brand.js, which runs first (npm install builds it, scripts/angle-theme.js). Gradient and clip ids get a counter: a gradient in a scene the
// runtime hides paints nothing, so two mounts must never share one. A theme's brand.js adds { motif, lockup, lockupBox } to window.KB; the kit's
// motif, mark and endcard scenes call those, so the kit itself carries no brand (D-003, D-007). Colours come from
// theme.css's --brand-mark, --brand-word and --brand-line, so they follow the ground (.on-paper) instead of being drawn
// in Pear and white on every one.
(function () {
  const NS = "http://www.w3.org/2000/svg";
  // layout.js may load after this file, so AL is read when a scene draws.
  /** @returns {{ W: number, H: number, mode: string }} */
  const al = () => /** @type {any} */ (window).AL;
  let n = 0;
  // The icon's two pieces, the wordmark's letters, and the lockup's box in the marks' own units; `mark` is the icon's
  // width.
  const { mark: MARK, word: WORD, box: BOX } = /** @type {any} */ (window).KB.angleMarks;
  /** @param {Element} parent @param {string} tag @param {Record<string, string | number>} attrs @returns {any} */
  const add = (parent, tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, String(attrs[k]));
    parent.appendChild(e);
    return e;
  };
  /** @param {Element} defs @param {string} id @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 */
  const fade = (defs, id, x1, y1, x2, y2) => {
    const g = add(defs, "linearGradient", { id, gradientUnits: "userSpaceOnUse", x1, y1, x2, y2 });
    add(g, "stop", { offset: 0, style: "stop-color: var(--brand-line)" });
    add(g, "stop", { offset: 1, style: "stop-color: var(--brand-line); stop-opacity: 0" });
  };

  // Five 45° lines rising from the bottom and eight horizontal lines at the right edge, each fading out from its
  // bright end (guide pp. 1, 20–22), placed for this frame: smaller strokes and spacing off 16:9. Draw them in with
  // strokeDashoffset 1 → 0.
  /** @param {SVGSVGElement} svg @param {SVGLineElement[]} diag @param {SVGLineElement[]} horiz */
  const placeLines = (svg, diag, horiz) => {
    const { W, H, mode } = al(), s = mode === "L" ? 1 : 0.8, R = Math.round;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    diag.forEach((l, i) => {
      const x1 = W * 0.51 + i * 100 * s;
      l.setAttribute("x1", String(x1)); l.setAttribute("y1", String(H + 20)); l.setAttribute("x2", String(x1 + 900 * s)); l.setAttribute("y2", String(H + 20 - 900 * s));
      l.setAttribute("stroke-width", String(R(16 * s)));
    });
    const top = H - horiz.length * 70 * s;
    horiz.forEach((l, i) => {
      const y = top + i * 70 * s + 30 * s;
      l.setAttribute("x1", String(W + 20)); l.setAttribute("y1", String(y)); l.setAttribute("x2", String(W * 0.6)); l.setAttribute("y2", String(y));
      l.setAttribute("stroke-width", String(R(16 * s)));
    });
    return { gdY1: H, gdY2: H - 880 * s, ghX1: W, ghX2: W * 0.6 };
  };

  /** @param {SVGSVGElement} svg @returns {{ diag: SVGLineElement[], horiz: SVGLineElement[] }} */
  const lines = (svg) => {
    const k = ++n, defs = add(svg, "defs", {});
    const diag = Array.from({ length: 5 }, () => add(svg, "line", { stroke: `url(#kb-gd-${k})`, pathLength: 1 }));
    const horiz = Array.from({ length: 8 }, () => add(svg, "line", { stroke: `url(#kb-gh-${k})`, pathLength: 1 }));
    const g = placeLines(svg, diag, horiz);
    fade(defs, `kb-gd-${k}`, 0, g.gdY1, 0, g.gdY2);
    fade(defs, `kb-gh-${k}`, g.ghX1, 0, g.ghX2, 0);
    return { diag, horiz };
  };

  // The lockup in an <svg> sized by KB.lockupBox: the mark's parallelogram and triangle, and the wordmark behind a wipe
  // (animate wipe's width 0 → 60).
  /** @param {SVGSVGElement} svg */
  const lockup = (svg) => {
    const k = ++n;
    svg.setAttribute("viewBox", `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`);
    svg.setAttribute("overflow", "visible");
    const clip = add(add(svg, "defs", {}), "clipPath", { id: `kb-wipe-${k}` });
    const wipe = add(clip, "rect", { x: 68, y: 47, width: 0, height: 14 });
    const mark = add(svg, "g", {});
    const para = add(mark, "path", { style: "fill: var(--brand-mark)", d: MARK[0] });
    const tri = add(mark, "path", { style: "fill: var(--brand-mark)", d: MARK[1] });
    const word = add(svg, "g", { style: "fill: var(--brand-word)", "clip-path": `url(#kb-wipe-${k})` });
    for (const d of WORD) add(word, "path", { d });
    return { mark, para, tri, word, wipe };
  };

  // The lockup's box at width w, centred on cy, with where the mark's centre sits and how far the mark steps left as
  // the wordmark wipes in (from the centre).
  /** @param {number} w @param {number} cy */
  const lockupBox = (w, cy) => {
    const R = Math.round, ppu = w / BOX.w, h = R(BOX.h * ppu);
    return { w, h, left: R((al().W - w) / 2), top: R(cy - h / 2), markCx: R((BOX.mark / 2) * ppu), shift: R(((BOX.w - BOX.mark) / 2) * ppu) };
  };

  const w = /** @type {any} */ (window);
  w.KB = { ...w.KB, motif: lines, lines, lockup, lockupBox };
})();
