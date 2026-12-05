"use strict";

(() => {
  const { smooth, mix, rgb, workingColor, blend } = window.sceneMorph;

  function visibleLines(reader, selector, title) {
    const doc = reader.contentDocument;
    const element = doc?.querySelector(selector);
    if (!element) return [];
    const originX = reader.parentElement.offsetLeft + reader.offsetLeft;
    const originY = reader.parentElement.offsetTop + reader.offsetTop;
    const style = doc.defaultView.getComputedStyle(element);
    const color = rgb(style.color);
    if (!color || color.length !== 3) return [];
    const range = doc.createRange();
    const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const lines = new Map();
    while (walker.nextNode()) {
      const node = walker.currentNode;
      for (const word of node.textContent.matchAll(/\S+/g)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const box = range.getBoundingClientRect();
        if (!box.width || box.top < 0 || box.bottom > reader.clientHeight) continue;
        const row = Math.round(box.top);
        if (!lines.has(row)) lines.set(row, []);
        lines.get(row).push({ text: word[0], x: originX + box.left, width: box.width, height: box.height });
      }
    }
    return [...lines].map(([y, words]) => ({
      words, y: y + originY + words[0].height / 2, title,
      font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, color: workingColor(color),
    }));
  }

  // Sample a continuous strand. The final path crosses at the knot and
  // traverses both loops before reaching the second tail.
  function samplePath(d) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    const length = path.getTotalLength();
    return Array.from({ length: 73 }, (_, i) => path.getPointAtLength(length * i / 72));
  }

  function drawBand(ctx, points, halfWidth, color, shade, light, depth) {
    const edges = [[], []];
    points.forEach(({ x, y }, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      const dx = b.x - a.x, dy = b.y - a.y;
      const length = Math.hypot(dx, dy) || 1;
      const taper = .65 + .35 * Math.sin(Math.PI * i / (points.length - 1));
      const width = halfWidth * taper * (1 - depth * .3 * Math.cos(i * .19));
      edges[0].push([x - dy / length * width, y + dx / length * width]);
      edges[1].push([x + dy / length * width, y - dx / length * width]);
    });
    const start = points[0], middle = points[Math.floor(points.length / 2)];
    const gradient = ctx.createLinearGradient(middle.x, middle.y - halfWidth * 3 - 1, start.x, start.y + halfWidth * 3 + 1);
    gradient.addColorStop(0, shade);
    gradient.addColorStop(.42, color);
    gradient.addColorStop(.64, light);
    gradient.addColorStop(1, shade);
    const outline = [...edges[0], ...edges[1].reverse()];
    ctx.beginPath();
    ctx.moveTo(...outline[0]);
    outline.slice(1).forEach(point => ctx.lineTo(...point));
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
  }

  window.createSceneRibbonMorph = (reader, media, config, duration, artwork) => {
    if (!reader?.contentDocument || !artwork?.naturalWidth) return null;
    const title = visibleLines(reader, config.titleSelector, true);
    const body = visibleLines(reader, config.bodySelector, false);
    if (!title.length && !body.length) return null;
    const lines = [...title, ...body];
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    canvas.className = "reader-path-morph";
    canvas.dataset.morph = "ribbon";
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);

    // A temporary surface feathers the real portrait around the three anchors.
    const reveal = document.createElement("canvas");
    reveal.width = config.artWidth;
    reveal.height = config.artHeight;
    const revealCtx = reveal.getContext("2d");
    const bows = config.bows.map((bow, i) => {
      const group = lines.filter((_, index) => index % config.bows.length === i);
      return {
        ...bow, group: group.length ? group : [lines[i % lines.length]],
        strand: samplePath(bow.path), clip: new Path2D(bow.outline),
        color: workingColor(bow.color), shade: workingColor(bow.shade), light: workingColor(bow.light),
      };
    });

    function drawPortrait(t, frame, sx, sy) {
      const amount = smooth(t, config.revealStart, config.revealEnd);
      if (!amount || !revealCtx) return;
      revealCtx.clearRect(0, 0, config.artWidth, config.artHeight);
      for (const { x, y } of bows) {
        const radius = 20 + 285 * amount;
        const gradient = revealCtx.createRadialGradient(x, y, radius * .40, x, y, radius);
        gradient.addColorStop(0, "black");
        gradient.addColorStop(1, "transparent");
        revealCtx.fillStyle = gradient;
        revealCtx.fillRect(0, 0, config.artWidth, config.artHeight);
      }
      revealCtx.globalCompositeOperation = "source-in";
      revealCtx.drawImage(artwork, 0, 0, config.artWidth, config.artHeight);
      revealCtx.globalCompositeOperation = "source-over";
      ctx.save();
      const [x, y, width, height] = config.picture;
      ctx.beginPath();
      ctx.rect(frame.left + x * sx, frame.top + y * sy, width * sx, height * sy);
      ctx.clip();
      ctx.globalAlpha = smooth(t, config.revealStart, config.revealStart + 230) * (1 - smooth(t, config.revealEnd, config.settleEnd));
      ctx.drawImage(reveal, frame.left, frame.top, frame.width, frame.height);
      ctx.restore();
    }

    return {
      draw(progress) {
        const t = (progress ?? 0) * duration;
        const density = Math.min(2, devicePixelRatio || 1);
        const width = Math.round(innerWidth * density), height = Math.round(innerHeight * density);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        ctx.setTransform(density, 0, 0, density, 0, 0);
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        if (t < config.bodyStart || t >= config.settleEnd) return;
        const frame = media.getBoundingClientRect();
        const sx = frame.width / config.artWidth, sy = frame.height / config.artHeight;
        drawPortrait(t, frame, sx, sy);

        for (const bow of bows) {
          const textile = smooth(t, config.colorStart, config.colorEnd);
          const fold = smooth(t, config.foldStart + bow.delay, config.foldEnd + bow.delay);
          const replace = smooth(t, config.artStart, config.artEnd);
          const fade = 1 - smooth(t, config.artEnd, config.settleEnd);
          const primary = bow.group[0];
          const minX = primary.words[0].x;
          const last = primary.words.at(-1);
          const lineWidth = last.x + last.width - minX;
          const light = blend(primary.color, bow.light, textile);
          const color = blend(primary.color, bow.color, textile);
          const shade = blend(primary.color, bow.shade, textile);
          const endX = frame.left + bow.x * sx, endY = frame.top + bow.y * sy;
          const gatherAmount = line => smooth(t, (line.title ? config.titleStart : config.bodyStart) + bow.delay, config.gatherEnd + bow.delay);
          const primaryGather = gatherAmount(primary);
          const flow = smooth(t, config.flowStart + bow.delay, config.gatherEnd + bow.delay);
          for (const [index, line] of bow.group.entries()) {
            const start = line.title ? config.titleStart : config.bodyStart;
            const crush = smooth(t, start, start + config.compress);
            if (!crush) continue;
            const gather = gatherAmount(line);
            const merge = smooth(t, config.mergeStart, config.gatherEnd + bow.delay);
            ctx.font = line.font;
            ctx.textBaseline = "middle";
            ctx.fillStyle = blend(line.color, bow.color, textile);
            ctx.globalAlpha = smooth(t, start, start + 90) * (1 - crush);
            for (const word of line.words) {
              ctx.save();
              ctx.translate(word.x, line.y);
              ctx.scale(1, Math.max(.08, 1 - .93 * crush));
              ctx.fillText(word.text, 0, 0, word.width);
              ctx.restore();
            }
            if (!index) continue;
            const first = line.words[0], lastWord = line.words.at(-1);
            ctx.globalAlpha = crush * (1 - merge);
            ctx.strokeStyle = ctx.fillStyle;
            ctx.lineWidth = Math.max(1, first.height * .08);
            ctx.beginPath();
            const left = mix(first.x, mix(minX, endX, primaryGather), gather);
            const right = mix(lastWord.x + lastWord.width, mix(minX + lineWidth, endX, primaryGather), gather);
            const y = mix(line.y, mix(primary.y, endY, primaryGather), gather);
            ctx.moveTo(left, y);
            ctx.bezierCurveTo(mix(left, right, .3), y + 19 * gather, mix(left, right, .7), y - 16 * gather, right, y);
            ctx.stroke();
          }

          const current = bow.strand.map((point, i) => {
            const u = i / (bow.strand.length - 1);
            const wave = Math.sin(u * Math.PI * 2 + bow.delay / 70 + flow * 1.7) * Math.sin(Math.PI * u);
            const x = mix(minX + lineWidth * u, endX + (u - .5) * bow.span * sx * 2, primaryGather);
            const y = mix(primary.y, endY, primaryGather) + wave * flow * Math.min(44, 95 * sx);
            return { x: mix(x, frame.left + point.x * sx, fold), y: mix(y, frame.top + point.y * sy, fold) };
          });
          const lineStart = primary.title ? config.titleStart : config.bodyStart;
          ctx.globalAlpha = smooth(t, lineStart + 95, lineStart + config.compress) * (1 - replace);
          const ribbonWidth = mix(Math.max(1, primary.words[0].height * .06), bow.width * sx, flow);
          drawBand(ctx, current, ribbonWidth, color, shade, light, flow);
          if (replace > 0) {
            ctx.save();
            ctx.globalAlpha = replace * fade;
            ctx.translate(frame.left, frame.top);
            ctx.scale(sx, sy);
            ctx.clip(bow.clip);
            ctx.drawImage(artwork, 0, 0, config.artWidth, config.artHeight);
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
      },
      remove() { canvas.remove(); },
    };
  };
})();
