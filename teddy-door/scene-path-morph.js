"use strict";

(() => {
  const { smooth, mix, rgb, workingColor, blend } = window.sceneMorph;

  function visibleMarks(reader, selector) {
    const doc = reader.contentDocument;
    const originX = reader.parentElement.offsetLeft + reader.offsetLeft;
    const originY = reader.parentElement.offsetTop + reader.offsetTop;
    const plot = doc?.querySelector("#scChart");
    if (!plot) return [];
    const bounds = plot.getBoundingClientRect();
    const left = Math.max(0, bounds.left), right = Math.min(reader.clientWidth, bounds.right);
    const top = Math.max(0, bounds.top), bottom = Math.min(reader.clientHeight, bounds.bottom);
    return [...plot.querySelectorAll(selector)].flatMap(mark => {
      if (mark.checkVisibility && !mark.checkVisibility({opacityProperty: true, visibilityProperty: true})) return [];
      const box = mark.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height / 2;
      const style = doc.defaultView.getComputedStyle(mark);
      const color = rgb(style.fill), alpha = Number(style.opacity);
      return box.width > 0 && alpha > .12 && color?.length === 3 && x >= left && x <= right && y >= top && y <= bottom
        ? [{x: x + originX, y: y + originY, r: box.width / 2, color, alpha}] : [];
    }).sort((a, b) => a.x - b.x || a.y - b.y);
  }

  function prepare(reader, specification) {
    const marks = visibleMarks(reader, specification.selector);
    if (marks.length < 2) return null;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", specification.path);
    const length = path.getTotalLength();
    const count = Math.min(marks.length, 100);
    const selected = Array.from({length: count}, (_, i) => marks[Math.round(i * (marks.length - 1) / (count - 1))]);
    const sourceOverride = specification.sourceColor && workingColor(specification.sourceColor);
    const points = selected.map((mark, i) => {
      const distance = length * i / (count - 1);
      const end = path.getPointAtLength(distance);
      const previous = path.getPointAtLength(Math.max(0, distance - 2));
      const next = path.getPointAtLength(Math.min(length, distance + 2));
      return { ...mark, color: sourceOverride ?? workingColor(mark.color), end, dx: next.x - previous.x, dy: next.y - previous.y };
    });
    return {
      ...specification, points, stroke: new Path2D(specification.path),
      sourceColor: sourceOverride ?? [0, 1, 2].map(channel => points.reduce((sum, point) => sum + point.color[channel], 0) / count),
      targetColor: workingColor(specification.color),
      edgeColor: specification.edgeColor && workingColor(specification.edgeColor),
    };
  }

  window.createScenePathMorph = (reader, media, config, duration) => {
    const series = config.routes.map(route => prepare(reader, route)).filter(Boolean);
    // A view without the share chart (for example the treemap or a gap-only
    // plot) uses the spatial handoff. There are no synthetic data marks.
    if (series.length !== config.routes.length) return null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    canvas.className = "reader-path-morph";
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);

    return {
      draw(progress) {
        const t = (progress ?? 0) * duration;
        const density = Math.min(2, devicePixelRatio || 1);
        const w = Math.round(innerWidth * density), h = Math.round(innerHeight * density);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx.setTransform(density, 0, 0, density, 0, 0);
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        if (t < config.proxyStart || t >= config.settleEnd) return;
        const frame = media.getBoundingClientRect();
        const sx = frame.width / config.artWidth, sy = frame.height / config.artHeight;
        const paths = smooth(t, config.traceStart, config.traceEnd) * (1 - smooth(t, config.settleStart, config.settleEnd));
        const colorProgress = smooth(t, config.colorStart, config.colorEnd);
        const stretch = smooth(t, config.traceStart, config.traceEnd);
        const dotAlpha = smooth(t, config.proxyStart, config.proxyEnd)
          * (1 - smooth(t, config.mergeStart, config.traceEnd));
        for (const route of series) {
          ctx.save();
          ctx.translate(frame.left, frame.top);
          ctx.scale(sx, sy);

          ctx.lineCap = route.dash ? "butt" : "round";
          ctx.lineJoin = "round";
          ctx.setLineDash(route.dash || []);
          if (route.edgeColor) {
            ctx.globalAlpha = paths * smooth(t, config.mergeStart, config.colorEnd);
            ctx.strokeStyle = blend(route.sourceColor, route.edgeColor, colorProgress);
            ctx.lineWidth = route.edgeWidth;
            ctx.stroke(route.stroke);
          }
          ctx.globalAlpha = paths;
          ctx.strokeStyle = blend(route.sourceColor, route.targetColor, colorProgress);
          ctx.lineWidth = route.width;
          ctx.stroke(route.stroke);
          ctx.restore();

          if (!dotAlpha) continue;
          for (const [index, dot] of route.points.entries()) {
            const lag = (index / (route.points.length - 1)) * config.stagger;
            const move = smooth(t, config.gatherStart + lag, config.gatherEnd);
            const x = mix(dot.x, frame.left + dot.end.x * sx, move);
            const y = mix(dot.y, frame.top + dot.end.y * sy, move);
            const angle = Math.atan2(dot.dy * sy, dot.dx * sx) * move;
            const thickness = route.width * Math.min(sx, sy) / 2;
            ctx.globalAlpha = dotAlpha * mix(dot.alpha, .9, move);
            ctx.fillStyle = blend(dot.color, route.targetColor, colorProgress);
            ctx.beginPath();
            ctx.ellipse(x, y, Math.max(.35, mix(dot.r, thickness * (route.dash ? 1.7 : 2.5), stretch)),
              Math.max(.35, mix(dot.r, thickness, stretch)), angle, 0, 2 * Math.PI);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      },
      remove() { canvas.remove(); },
    };
  };
})();
