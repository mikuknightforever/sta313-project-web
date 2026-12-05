/* Q2 block versions (L = equal tiles, M = treemap, N = the CMAs' own shapes): Figure 1a as blocks, after the "Causes of untimely
   death" graphic a teammate proposed. One encoding per channel (L3: separable channels):
     height     = the gap (pp), on one scale for every block (orthographic view: same value, same pixels);
     top colour = change against a year earlier (the 5-class slate → magenta palette of versions G–K);
     footprint  = L: equal tiles in rough map positions (L7 "equal area + glyphs"; area carries no data)
                  M: average number of single-person cases (OW + ODSP) over 2003 Q1 – 2026 Q1, fixed;
                     CMAs grouped on base slabs by location (L4-1 enclosure, instead of hue);
     side faces = the top colour, darker (shape cue only).
   N keeps M's height and colours on version K's map shapes (north up, tilted, parallel view); footprint = location only.
   View: isometric or top view; "Turn 90°" rotates the ground so hidden blocks come into view.
   Everything else is the shared map-lab engine (q2-maplab.js); geometry is ../../shared/iso-blocks.js. */
window.Q2Blocks = (kind, { animateQuarters = false } = {}) => {
  const motionEnabled = animateQuarters;
  // Chapter page: one fixed isometric view. The printed number carries the gap, so every block has the same
  // height (no height scale, no view or turn controls, no north arrow), and nothing can hide behind a tall block.
  const VIEW = "iso", TURN = 0;
  let M = null, WGT = null;
  const ZMAX = 40;                                        // height scale domain (pp); the largest gap in the data is 36.0
  const ZK = kind === "tiles" ? 1.05 : 0.30;              // 40 pp = ZK × the ground unit, in pixels
  const ZFLAT = 9;                                        // the one block height, in the same pp units (a low slab)
  const SLAB = 5;                                         // base-slab height (px) under each location group (M)
  const weights = A => new Map(A.DATA.CMAS.map(c => [c.id, d3.mean(c.rows, r => r.owF + r.odF)]));
  // The tallest drawing that keeps the page title, the year controls, the key and the whole map on one screen.
  function maxHeight() {
    const head = document.querySelector(".q-head"), host = document.getElementById("f1");
    if (!head || !host || innerWidth < 821) return Infinity;
    const above = host.getBoundingClientRect().top - head.getBoundingClientRect().top;
    return Math.max(340, innerHeight - above - 24);
  }

  // ---------- N: the CMAs' own shapes (version K's map), north up and tilted, with M's colours ----------
  let GM = null;
  const MAPZ = 0.17;                                      // 40 pp = MAPZ × the drawing width, in pixels
  function cube(g, cx, yb, s, z, c) {                     // a reference block for the scale, in the same tilted view
    const yf = yb + s * c;
    g.append("path").attr("class", "rwall-l").attr("d", Iso.pathOf([[cx, yf], [cx + s, yf], [cx + s, yf - z], [cx, yf - z]]));
    g.append("path").attr("class", "rtop").attr("d", Iso.pathOf([[cx, yb - z], [cx + s, yb - z], [cx + s, yf - z], [cx, yf - z]]));
    return [cx + s / 2, yb - z - 5];
  }
  function renderMapShapes(A) {
    const w = Q2.W("f1");
    if (M && M.w === w && M.view === VIEW && M.turn === TURN) return;
    const ids = A.DATA.CMAS.map(c => c.id), n = w < 560, top = VIEW === "top", pad = 10;
    if (!GM) GM = Iso.mapGround(A.GEOJ.features, ids);
    const T = Iso.turnShapes(GM, TURN), zmax = top ? 0 : MAPZ * (w - 2 * pad), kz = zmax / ZMAX, RB = top ? 0 : 40 + 20 * kz;
    const F = Iso.oblique(T.W, T.H, w, zmax + 16 + RB, pad, 0.62, top), P = F.P;
    const svg = Q2.svgIn("f1", w, F.h, "Map of the 15 CMAs, tilted, each CMA raised to a height proportional to its gap; top colour = change against a year earlier");
    svg.attr("role", "group");
    A.hatch(svg);
    svg.append("clipPath").attr("id", "nclip").append("rect").attr("width", w).attr("height", F.h);
    svg.append("path").attr("class", "land").attr("clip-path", "url(#nclip)").attr("d", Iso.landPath(A.OUTLINE, GM, TURN, F));
    const b = T.tbBox; svg.append("path").attr("class", "tbbox").attr("d", Iso.pathOf([P(b.x, b.y), P(b.x + b.w, b.y), P(b.x + b.w, b.y + b.h), P(b.x, b.y + b.h)]));
    const [tlx, tly] = P(b.x + 4, b.y + b.h); svg.append("text").attr("class", "lbl tblbl").attr("x", tlx).attr("y", tly - 4).style("font-size", "10px").text(n ? "Thunder Bay (not to position)" : "Thunder Bay (not to position)");
    const blocks = svg.append("g").attr("class", "blocks").selectAll("g.blk").data(T.shapes, d => d.id).join("g").attr("class", "blk").attr("data-id", d => d.id);
    blocks.append("g").attr("class", "walls"); blocks.append("path").attr("class", "mk").attr("data-id", d => d.id); blocks.append("path").attr("class", "hatchov");
    svg.append("path").attr("class", "mk hov outl").style("fill", "none").style("pointer-events", "none");
    svg.append("path").attr("class", "mk on outl").style("fill", "none").style("pointer-events", "none");
    svg.append("g").attr("class", "blabels");
    if (!top) { // scale band above the map: 10 and 20 pp reference blocks, and a north arrow
      const rg = svg.append("g").attr("class", "ruler"), x0 = pad + 4, s = 16, yb = pad + 34 + 20 * kz;
      rg.append("text").attr("class", "lbl").attr("x", x0).attr("y", pad + 10).style("font-size", "11px").text("Height = gap (pp)");
      [10, 20].forEach((v, i) => { const [tx, ty] = cube(rg, x0 + i * (s + 22), yb, s, v * kz, F.c); rg.append("text").attr("class", "lbl").attr("x", tx).attr("y", ty).attr("text-anchor", "middle").style("font-size", "10.5px").text(v); });
      const [nx, ny] = Iso.northMap(TURN, GM, F), cxn = x0 + 2 * (s + 22) + 40, cyn = pad + RB / 2;
      const ng = svg.append("g").attr("class", "northa");
      ng.append("line").attr("x1", cxn - nx * 10).attr("y1", cyn - ny * 10).attr("x2", cxn + nx * 12).attr("y2", cyn + ny * 12);
      ng.append("path").attr("d", `M${cxn + nx * 16},${cyn + ny * 16}L${cxn + nx * 8 - ny * 4},${cyn + ny * 8 + nx * 4}L${cxn + nx * 8 + ny * 4},${cyn + ny * 8 - nx * 4}Z`);
      ng.append("text").attr("class", "lbl").attr("x", cxn + nx * 24).attr("y", cyn + ny * 24).attr("dy", "0.35em").attr("text-anchor", "middle").style("font-size", "11px").text("N");
    }
    svg.append("text").attr("class", "olabel").attr("x", w - 8).attr("y", RB ? pad + 12 : F.h - 8).attr("text-anchor", "end").style("display", "none");
    A.interactive(blocks);
    M = { w, view: VIEW, turn: TURN, svg, F, kz, z0: 0, blocks, n };
  }
  function updateMapShapes(A) {
    if (!M) return;
    const t = A.S.t, out = A.isOut(t), { svg, F, kz } = M, f1 = A.fmt.f1, label = new Map();
    svg.selectAll("g.blk").each(function (s) {
      const id = s.id, v = A.val(id, t), d = A.chg(id, t), c = d === null ? 2 : A.chgClsOf(d), z1 = v * kz, f = Iso.prism(s, 0, z1, F), fill = `var(--c${c})`, g = d3.select(this);
      g.select("g.walls").selectAll("path").data(f.walls).join("path").attr("class", "wall").attr("d", e => e.d).style("fill", e => Iso.shade(fill, e.shade));
      g.select("path.mk").attr("d", f.top).style("fill", fill).attr("data-t", t).attr("data-c", c).attr("data-h", f1(v)).attr("data-z", z1.toFixed(2))
        .attr("data-v", `${f1(v)} / ${d === null ? "—" : A.fmt.spp(d)}`).attr("data-a", s.area.toFixed(1))
        .classed("on", id === A.S.sel).classed("hov", id === A.S.hover && A.S.hover !== A.S.sel);
      g.select(".hatchov").attr("d", f.top).style("display", out ? null : "none");
      g.attr("aria-label", A.aria(id, t));
      label.set(id, { s, z1, top: f.top });
    });
    const outl = id => (id && label.has(id) ? label.get(id).top : null);
    svg.select("path.outl.hov").attr("d", A.S.hover && A.S.hover !== A.S.sel ? outl(A.S.hover) : null);
    svg.select("path.outl.on").attr("d", outl(A.S.sel));
    svg.select("text.olabel").style("display", out ? null : "none").text(out ? `OUTLOOK · ${A.ruleOf().label.toUpperCase()} RULE` : "");
    const nm = id => A.MAPNAME[id] || A.ent(id).short;
    const order = [...label.keys()].sort((p, q) => (q === A.S.sel) - (p === A.S.sel) || (q === A.S.hover) - (p === A.S.hover) || label.get(q).s.area - label.get(p).s.area || p.localeCompare(q));
    const lab = svg.select("g.blabels").selectAll("text").data(order, d => d).join(en => { const tx = en.append("text").attr("class", "maplbl").attr("text-anchor", "middle");
      tx.append("tspan").attr("class", "nm"); tx.append("tspan").attr("class", "v"); return tx; });
    lab.each(function (id) { const L = label.get(id), [x, y] = Iso.shapeCentre(L.s, L.z1, F);
      const tx = d3.select(this).attr("x", x).attr("y", y - 4).style("font-size", (M.n ? 10.5 : 11) + "px").style("display", null).classed("on", id === A.S.sel);
      tx.select(".nm").attr("x", x).attr("dy", "-0.2em").text(nm(id));
      tx.select(".v").attr("x", x).attr("dy", "1.15em").text(f1(A.val(id, t))); });
    lab.order();
    Q2.declutter([...svg.selectAll(".ruler text, .northa text, text.olabel, text.tblbl").nodes().filter(x => x.style.display !== "none" && x.textContent), ...lab.nodes()], 1);
  }

  function render(A) {
    if (kind === "map") return renderMapShapes(A);
    const room = Q2.W("f1"), hmax = maxHeight();
    if (M && M.room === room && M.hmax === hmax) return;
    const ids = A.DATA.CMAS.map(c => c.id), top = VIEW === "top", pad = 10;
    if (!WGT) WGT = weights(A);
    const base = kind === "tiles" ? Iso.tiles(ids) : Iso.treemap(id => WGT.get(id), 1.6, 1);
    const T = Iso.turn(base.boxes, TURN, base.W, base.H), TG = base.groups ? Iso.turn(base.groups, TURN, base.W, base.H).list : [];
    // Fit the drawing to the width, then shrink it until it also fits the screen height (two passes settle it).
    let w = room, k0, zmax, F;
    for (let pass = 0; pass < 3; pass++) {
      k0 = (w - 2 * pad) / ((T.W + T.H) * Iso.C30); zmax = top ? 0 : ZK * k0;
      F = Iso.fit(T.W, T.H, w, zmax * ZFLAT / ZMAX + (base.groups ? SLAB : 0) + 16, pad, top);
      if (F.h <= hmax) break;
      w = Math.max(320, Math.floor(w * hmax / F.h));
    }
    const n = w < 560, kz = zmax / ZMAX, z0 = base.groups && !top ? SLAB : 0;
    const svg = Q2.svgIn("f1", w, F.h, kind === "tiles" ? "Isometric blocks, one per CMA in rough map positions: height = gap, top colour = change against a year earlier"
      : "Isometric treemap of the 15 CMAs: footprint = average single-person cases, printed number = gap, top colour = change against a year earlier");
    svg.attr("role", "group");
    A.hatch(svg);
    // ground plate
    const P = F.P, plate = top ? [P(0, 0), P(T.W, 0), P(T.W, T.H), P(0, T.H)] : [P(0, 0, 0), P(T.W, 0, 0), P(T.W, T.H, 0), P(0, T.H, 0)];
    svg.append("path").attr("class", "plate").attr("d", "M" + plate.map(p => p.join(",")).join("L") + "Z");
    // location-group slabs (M)
    const slabs = svg.append("g").attr("class", "slabs");
    Iso.order(TG).forEach(g => { const f = Iso.faces(g, 0, z0, F), s = slabs.append("g").attr("class", "slab").attr("data-group", g.id);
      if (f.left) s.append("path").attr("class", "slab-l").attr("d", f.left); if (f.right) s.append("path").attr("class", "slab-r").attr("d", f.right); s.append("path").attr("class", "slab-t").attr("d", f.top); });
    // blocks, back to front
    const blocks = svg.append("g").attr("class", "blocks").selectAll("g.blk").data(Iso.order(T.list), d => d.id).join("g").attr("class", "blk").attr("data-id", d => d.id);
    blocks.append("path").attr("class", "wall wall-l"); blocks.append("path").attr("class", "wall wall-r");
    blocks.append("path").attr("class", "mk").attr("data-id", d => d.id); blocks.append("path").attr("class", "hatchov");
    // overlays: outlines of the hovered and selected tops, drawn above every block
    svg.append("path").attr("class", "mk hov outl").style("fill", "none").style("pointer-events", "none");
    svg.append("path").attr("class", "mk on outl").style("fill", "none").style("pointer-events", "none");
    svg.append("g").attr("class", "blabels");
    // group names (M): every strip reaches one front edge of the plate; the name sits just outside that edge
    const glab = svg.append("g").attr("class", "glabels").selectAll("text").data(TG).join("text").attr("class", "glbl").each(function (g) {
      const fullV = g.v1 - g.v0 > 0.8 * T.H, len = (fullV ? g.u1 - g.u0 : g.v1 - g.v0) * F.k;
      const [x, y] = top ? P((g.u0 + g.u1) / 2, g.v1) : fullV ? P((g.u0 + g.u1) / 2, g.v1, 0) : P(g.u1, (g.v0 + g.v1) / 2, 0);
      d3.select(this).attr("x", top ? x : x + (fullV ? -8 : 8)).attr("y", y + (top ? 14 : 17)).attr("text-anchor", top ? "middle" : fullV ? "end" : "start")
        .text(len > 190 && !n ? g.label : g.short);
      const bb = this.getBBox(), dx = bb.x < 2 ? 2 - bb.x : bb.x + bb.width > w - 2 ? w - 2 - bb.x - bb.width : 0;
      if (dx) d3.select(this).attr("x", +d3.select(this).attr("x") + dx); });
    Q2.declutter(glab.nodes().sort((p, q) => d3.select(q).datum().u1 - d3.select(q).datum().u0 + d3.select(q).datum().v1 - d3.select(q).datum().v0 - (d3.select(p).datum().u1 - d3.select(p).datum().u0 + d3.select(p).datum().v1 - d3.select(p).datum().v0)), 2);
    // outlook label (not used on the chapter page, which shows data only)
    svg.append("text").attr("class", "olabel").attr("x", w - 8).attr("y", F.h - 8).attr("text-anchor", "end").style("display", "none");
    A.interactive(blocks);
    // a click on the ground, away from every block, closes the selected CMA's card
    svg.on("click", event => { if (!event.target.closest(".blk")) A.pick(null); });
    M = { room, hmax, w, svg, F, kz, z0, blocks, n, glab };
  }

  function update(A) {
    if (kind === "map") return updateMapShapes(A);
    if (!M) return;
    const t = A.S.t, out = A.isOut(t), { svg, F, kz, z0 } = M, f1 = A.fmt.f1;
    const changed = M.quarter !== undefined && M.quarter !== t;
    M.quarter = t;
    const motion = motionEnabled && !Q2.reduced();
    const duration = document.body.dataset.play === "playing" ? 95 : 270;
    M.targets ??= new WeakMap();

    function position(selection, attribute, value) {
      const node = selection.node();
      if (!node) return selection;
      if (motion && M.targets.get(node) === value) return selection;
      M.targets.set(node, value);
      selection.interrupt("quarter");
      if (motion && changed && value != null && node.getAttribute(attribute)) {
        selection.transition("quarter").duration(duration).ease(d3.easeCubicOut).attr(attribute, value);
        return selection;
      }
      return selection.attr(attribute, value);
    }

    const label = new Map();
    svg.selectAll("g.blk").each(function (b) {
      const id = b.id, v = A.val(id, t), d = A.chg(id, t), c = d === null ? 2 : A.chgClsOf(d), z1 = z0 + ZFLAT * kz, f = Iso.faces(b, z0, z1, F), fill = `var(--c${c})`;
      const g = d3.select(this);
      position(g.select(".wall-l"), "d", f.left).style("fill", f.left ? Iso.shade(fill, 0.9) : null);
      position(g.select(".wall-r"), "d", f.right).style("fill", f.right ? Iso.shade(fill, 0.45) : null);
      position(g.select("path.mk"), "d", f.top).style("fill", fill).attr("data-t", t).attr("data-c", c).attr("data-h", f1(v)).attr("data-z", (z1 - z0).toFixed(2))
        .attr("data-v", `${f1(v)} / ${d === null ? "—" : A.fmt.spp(d)}`).attr("data-a", Iso.area(b).toFixed(6)).attr("data-w", b.w ? Math.round(b.w) : null)
        .classed("on", id === A.S.sel).classed("hov", id === A.S.hover && A.S.hover !== A.S.sel);
      position(g.select(".hatchov"), "d", f.top).style("display", out ? null : "none");
      g.attr("aria-label", A.aria(id, t));
      label.set(id, { b, z1, f });
    });
    const outl = id => (id && label.has(id) ? label.get(id).f.top : null);
    svg.select("path.outl.hov").attr("d", A.S.hover && A.S.hover !== A.S.sel ? outl(A.S.hover) : null);
    position(svg.select("path.outl.on"), "d", outl(A.S.sel));
    // labels on the tops: name and gap; selected and hovered first, then larger tops, then the rest where they fit
    const nm = id => A.TILENAME[id] || A.ent(id).short, sz = id => Iso.area(label.get(id).b);
    const order = [...label.keys()].sort((p, q) => (q === A.S.sel) - (p === A.S.sel) || (q === A.S.hover) - (p === A.S.hover) || sz(q) - sz(p) || p.localeCompare(q));
    svg.select("text.olabel").style("display", out ? null : "none").text(out ? `OUTLOOK · ${A.ruleOf().label.toUpperCase()} RULE` : "");
    const lab = svg.select("g.blabels").selectAll("text").data(order, d => d).join(en => { const tx = en.append("text").attr("class", "maplbl").attr("text-anchor", "middle");
      tx.append("tspan").attr("class", "nm"); tx.append("tspan").attr("class", "v"); return tx; });
    lab.each(function (id) { const L = label.get(id), [x, y] = Iso.centre(L.b, L.z1, F), small = M.n || sz(id) < (kind === "tiles" ? 0 : 0.03);
      const tx = d3.select(this).attr("x", x).attr("y", y).style("font-size", (small ? 10.5 : 11.5) + "px").style("display", null).classed("on", id === A.S.sel);
      tx.select(".nm").style("display", null).attr("x", x).attr("dy", "-0.2em").text(nm(id));
      tx.select(".v").attr("x", x).attr("dy", "1.15em").text(f1(A.val(id, t))); });
    lab.order();
    Q2.declutter([...svg.selectAll("text.olabel").nodes().filter(t => t.style.display !== "none" && t.textContent), ...lab.nodes()], A.chartOnly ? 3 : 1);
    // The printed number is the only measure of the gap, so a block too small for its name still shows its number
    // (the name is in the card and the block's label for screen readers) wherever the number alone fits.
    const box = n => { const b = n.getBBox(); return { x0: b.x - 1, x1: b.x + b.width + 1, y0: b.y - 1, y1: b.y + b.height + 1 }; };
    const kept = lab.nodes().filter(n => n.style.display !== "none").map(box);
    lab.filter(function () { return this.style.display === "none"; }).each(function () {
      const tx = d3.select(this).style("display", null);
      tx.select(".nm").style("display", "none");
      tx.select(".v").attr("dy", "0.35em");
      const b = box(this);
      if (kept.some(k => b.x0 < k.x1 && b.x1 > k.x0 && b.y0 < k.y1 && b.y1 > k.y0)) tx.style("display", "none"); else kept.push(b);
    });
    svg.select("text.olabel").style("display", out ? null : "none").text(out ? `OUTLOOK · ${A.ruleOf().label.toUpperCase()} RULE` : "");
  }

  const title = A => `Gap (number on each block) and its change against a year earlier (top colour) in each CMA, ${A.LAB[A.S.t]}` + (A.isOut(A.S.t) ? ` (outlook, ${A.ruleOf().label.toLowerCase()} rule)` : "");
  function note(A) {
    if (A.chartOnly) {
      return "The number on each block is the gap in percentage points; every block has the same height. Base area shows average single-person cases across both programs. Top colour shows change compared with a year earlier. The first year is grey.";
    }
    if (kind === "map") return `${VIEW === "top" ? "Top view: the map seen from above, so height is not shown; the printed number is the gap." : "Each CMA is its 2021 Census boundary (simplified), raised to a height proportional to its gap on one scale for every block (see the 10 / 20 pp reference blocks). The map is tilted with north up, as in version K, and the view is parallel, so the same height is the same number of pixels anywhere."} ` +
      `Top colour = change against a year earlier (lighter = narrowed, darker magenta = widened), as in version M; in the first four quarters there is no earlier year and the middle grey is used. ` +
      `The shapes only show location: large CMAs cover more of the map than small ones, but area carries no data. Thunder Bay sits in the north-west corner, not in its true position. Side faces are the top colour, darker, shaded by the direction they face: they only show the shape. A tall block can hide one behind it: use Turn 90°, the top view, the card or Table 2. Names are shown where they fit.`;
    const fp = kind === "tiles" ? "Every block has the same footprint, placed in a rough map position (Thunder Bay is far north-west of where it is shown), so only height and colour carry data."
      : `Footprint = the CMA's average number of single-person cases (OW + ODSP), ${A.LAB[0]} – ${A.LAB[A.NQ - 1]}; it does not change with the slider. Blocks sit on a base slab for their location group (Toronto area, southwest and central, east, north), which is not an official region. Do not read the volume: footprint and height mean different things.`;
    return `${VIEW === "top" ? "Top view: the blocks seen from above, so height is not shown; the printed number is the gap." : `Height = the gap, on one scale for every block (see the ${kind === "tiles" ? "10 / 20 / 30" : "10 / 20"} pp reference blocks); the view is isometric, so the same height is the same number of pixels anywhere in the picture.`} ` +
      `Top colour = change against a year earlier (lighter = narrowed, darker magenta = widened); in the first four quarters there is no earlier year and the middle grey is used. ${fp} ` +
      `Side faces are the top colour, darker: they only show the shape. A tall block can hide one behind it: use Turn 90°, the top view, the card or Table 2. Names are shown where they fit.`;
  }
  function legend(A) {
    const sw = c => `<svg width="14" height="14"><rect width="14" height="14" rx="2" style="fill:var(--c${c});stroke:var(--ring)"/></svg>`;
    // Chapter page: a short key for the left column, one swatch per line.
    if (A.chartOnly && kind === "treemap") {
      const short = ["Narrowed 1.5+", "Narrowed 0.5–1.5", "Within ±0.5", "Widened 0.5–1.5", "Widened 1.5+"];
      return `<p class="key-h">Change from a year earlier (pp)</p>` + short.map((l, c) => `<span>${sw(c)}${l}</span>`).join("") +
        `<p class="key-h">On each block</p><span class="key-t"><b>Number</b> gap (pp)</span><span class="key-t"><b>Area</b> average single-person cases</span>`;
    }
    return `<span class="lab-t">Top colour: change against a year earlier (pp):</span>` + A.CHG.map((l, c) => `<span>${sw(c)}${l}</span>`).join("") +
      `<span class="lab-t">Number: gap (pp)${kind === "tiles" ? "" : kind === "map" ? " · Shapes: CMA boundaries (location only)" : " · Footprint: average single-person cases"}</span>`;
  }
  return { fig1: { render, update, note, title }, legend, tick: 110 };
};
