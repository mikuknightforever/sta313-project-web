"use strict";

(() => {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const artwork = document.createElement("img");
  // Coordinates below are measured on this original film still at 960 × 540.
  const corners = [[220, 110], [798, 188], [811, 488], [113, 386]];
  const warm = [231, 213, 178];
  const ramp = (t, start, end) => {
    const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
    return u * u * (3 - 2 * u);
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const point = (a, b, t) => a.map((value, i) => mix(value, b[i], t));
  const rgb = values => `rgb(${values.map(Math.round).join(",")})`;
  const channels = color => color.match(/[\d.]+/g)?.slice(0, 3).map(Number) || warm;
  const quad = (points, u, v) => point(point(points[0], points[1], u), point(points[3], points[2], u), v);

  function polygon(ctx, points, fill) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function textureTriangle(ctx, image, source, target) {
    const [[x, y], [x1, y1], [x2, y2]] = source;
    const [[u, v], [u1, v1], [u2, v2]] = target;
    const det = (x1 - x) * (y2 - y) - (x2 - x) * (y1 - y);
    const a = ((u1 - u) * (y2 - y) - (u2 - u) * (y1 - y)) / det;
    const b = ((v1 - v) * (y2 - y) - (v2 - v) * (y1 - y)) / det;
    const c = ((x1 - x) * (u2 - u) - (x2 - x) * (u1 - u)) / det;
    const d = ((x1 - x) * (v2 - v) - (x2 - x) * (v1 - v)) / det;
    ctx.save();
    ctx.beginPath();
    target.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
    ctx.closePath();
    // Extend the clip by a fraction of a pixel to hide mesh antialias seams.
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = "#d9c79c";
    ctx.stroke();
    ctx.clip();
    ctx.transform(a, b, c, d, u - a * x - c * y, v - b * x - d * y);
    ctx.drawImage(image, 0, 0, 960, 540);
    ctx.restore();
  }

  function drawPaper(ctx, target) {
    polygon(ctx, target.map(([x, y]) => [x, y + 5]), "#b3a17e");
    for (let v = 0; v < 6; v++) {
      for (let u = 0; u < 8; u++) {
        const grid = [[u, v], [u + 1, v], [u + 1, v + 1], [u, v + 1]];
        const from = grid.map(([x, y]) => quad(corners, x / 8, y / 6));
        const to = grid.map(([x, y]) => quad(target, x / 8, y / 6));
        for (const ids of [[0, 1, 2], [0, 2, 3]]) {
          textureTriangle(ctx, artwork, ids.map(i => from[i]), ids.map(i => to[i]));
        }
      }
    }
  }

  const mountains = [[.50, .37, .13], [.60, .37, .19], [.66, .41, .12], [.72, .43, .08]];
  const forestCenters = [[.17, .34], [.63, .68], [.34, .79]];
  const trees = forestCenters.flatMap(([x, y], group) => Array.from({ length: [17, 23, 10][group] }, (_, i) => {
    const angle = i * 2.39996;
    const radius = Math.sqrt((i + 1) / 24);
    return [x + Math.cos(angle) * radius * .13, y + Math.sin(angle) * radius * .14, .013 + (i % 5) * .003];
  })).sort((a, b) => a[1] - b[1]);

  function landscape(ctx, paper, rise, size) {
    for (const [u, v, h] of mountains) {
      const [x, y] = quad(paper, u, v);
      const height = h * size * rise;
      const width = h * size * .48;
      ctx.save();
      ctx.shadowColor = "#4a442340";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 5;
      polygon(ctx, [[x - width, y], [x, y - height], [x + width, y + width * .24]], "#87936b");
      ctx.restore();
      polygon(ctx, [[x, y - height], [x + width, y + width * .24], [x + width * .18, y - height * .12]], "#53694f");
      polygon(ctx, [[x, y - height], [x - width * .35, y - height * .65], [x + width * .11, y - height * .72], [x + width * .38, y - height * .57]], "#e5dfc4");
    }
    for (const [u, v, h] of trees) {
      const [x, y] = quad(paper, u, v);
      const height = size * h * rise;
      const width = size * h * .39;
      ctx.fillStyle = "#7f7350";
      ctx.fillRect(x - width * .15, y - height / 3, width * .3, height / 3);
      polygon(ctx, [[x, y - height], [x - width, y - height * .18], [x + width, y - height * .14]], "#697e4f");
      polygon(ctx, [[x, y - height], [x + width, y - height * .14], [x, y - height * .1]], "#435b42");
    }
    for (const [u, v, scale] of [[.17, .67, 1], [.84, .34, .7]]) {
      const [x, y] = quad(paper, u, v);
      const w = size * .021 * scale;
      const h = size * .038 * rise * scale;
      polygon(ctx, [[x - w, y], [x - w, y - h], [x + w, y - h], [x + w, y]], "#d8bd90");
      polygon(ctx, [[x + w, y], [x + w * 1.45, y - h * .22], [x + w * 1.45, y - h * 1.2], [x + w, y - h]], "#a98d65");
      polygon(ctx, [[x - w * 1.24, y - h * .92], [x, y - h * 1.55], [x + w * 1.2, y - h]], "#a15b48");
    }
  }

  function readBlocks(frame) {
    const doc = frame.contentDocument;
    const view = frame.contentWindow;
    if (!doc || !view) return [];
    const offset = frame.getBoundingClientRect();
    return [...doc.querySelectorAll("#f1 .blocks .blk")].map(block => {
      const faces = [...block.querySelectorAll(".wall, .mk")].map(path => {
        const matrix = path.getScreenCTM();
        const numbers = (path.getAttribute("d") || "").match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)?.map(Number);
        if (!matrix || numbers?.length !== 8) return null;
        const vertices = [];
        for (let i = 0; i < numbers.length; i += 2) {
          const p = new DOMPoint(numbers[i], numbers[i + 1]).matrixTransform(matrix);
          vertices.push([offset.left + p.x, offset.top + p.y]);
        }
        return { vertices, color: channels(view.getComputedStyle(path).fill),
          side: path.classList.contains("mk") ? "mk" : path.classList.contains("wall-l") ? "wall-l" : "wall-r" };
      }).filter(Boolean);
      if (!faces.length) return null;
      return faces;
    }).filter(Boolean);
  }

  function drawBlocks(ctx, blocks, paper, t) {
    const move = ramp(t, 2.32, 4.25);
    const color = ramp(t, 3.05, 4.3);
    const blend = ramp(t, 3.88, 4.5);
    ctx.globalAlpha = ramp(t, 2.15, 2.7) * (1 - blend);
    for (const [index, faces] of blocks.entries()) {
      const u = (index % 5) / 5;
      const v = Math.floor(index / 5) / 3;
      const top = [[u, v], [u + .194, v], [u + .194, v + .323], [u, v + .323]]
        .map(([x, y]) => quad(paper, x, y));
      const raised = top.map(([x, y]) => [x, y - 16 * ramp(t, 2.25, 3.1)]);
      faces.forEach(({ vertices, color: final, side }) => {
        const from = side === "wall-l" ? [top[3], top[2], raised[2], raised[3]]
          : side === "wall-r" ? [top[1], top[2], raised[2], raised[1]] : raised;
        const paperColor = side === "mk" ? [202, 181, 142] : [158, 137, 100];
        polygon(ctx, vertices.map((vertex, i) => point(from[i], vertex, move)),
          rgb(point(paperColor, final, color)));
      });
    }
    ctx.globalAlpha = 1;
  }

  window.startQ2MapTransition = (dialog, frame, onFinish) => {
    if (motion.matches || document.getElementById("q2-map-transition")) return false;
    if (frame.dataset.ready === "true" && !frame.contentDocument?.querySelector("#fig1")) return false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    const media = [...document.querySelectorAll("#story-video, #story-still, #map-view")]
      .find(node => !node.hidden && (node.videoWidth || node.naturalWidth));
    const snapshot = document.createElement("canvas");
    const mediaBounds = media?.getBoundingClientRect();
    if (media) {
      snapshot.width = media.videoWidth || media.naturalWidth;
      snapshot.height = media.videoHeight || media.naturalHeight;
      snapshot.getContext("2d").drawImage(media, 0, 0);
    }

    artwork.src ||= "media/toronto-map.jpg";
    canvas.id = "q2-map-transition";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;inset:0;z-index:4;width:100%;height:100%;pointer-events:auto";
    dialog.dataset.q2Transition = "paper";
    const previousAnimation = dialog.style.animation;
    dialog.style.animation = "none";
    dialog.append(canvas);
    frame.inert = true;
    frame.dataset.paperEntry = "true";
    let request, start, elapsed = 0, blocks = [], lastWidth = 0, lastHeight = 0;
    let landingScroll = null;
    let rootStyle;
    const opened = performance.now();
    let finished = false;
    const cleanUp = () => {
      if (finished) return false;
      finished = true;
      cancelAnimationFrame(request);
      motion.removeEventListener("change", onMotion);
      canvas.remove();
      delete frame.dataset.paperEntry;
      if (rootStyle) rootStyle.removeProperty("overflow-anchor");
      dialog.style.animation = previousAnimation;
      delete dialog.dataset.q2Transition;
      return true;
    };
    const finish = () => {
      if (!cleanUp()) return;
      if (dialog.open) frame.inert = false;
      onFinish();
    };
    const onMotion = () => { if (motion.matches) finish(); };
    motion.addEventListener("change", onMotion);

    function draw(now) {
      if (!dialog.open || frame.dataset.ready === "false" && now - opened > 6500) return finish();
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return finish();
      const scale = Math.min(devicePixelRatio, 2);
      if (width !== lastWidth || height !== lastHeight) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        lastWidth = width;
        lastHeight = height;
      }
      const map = frame.contentDocument?.querySelector("#f1 .blocks");
      if (map && frame.dataset.ready === "true") {
        const view = frame.contentWindow;
        if (landingScroll === null) {
          rootStyle = frame.contentDocument.documentElement.style;
          rootStyle.setProperty("overflow-anchor", "none");
          view.scrollTo({ top: 0, behavior: "instant" });
          // Scroll only as far as the whole map needs. The chapter is laid out so the
          // page title, year controls, key and map share one screen, so this keeps
          // the title in view; a short window still shows the complete map.
          const mapBounds = map.getBoundingClientRect();
          landingScroll = Math.max(0, mapBounds.bottom - view.innerHeight + 16);
        }
        // Stay on the map side of the map-to-story handoff. Centering the
        // blocks alone can land inside that passage, where the next wheel
        // would cover the map before its year sequence can consume input.
        // Recheck during the animation too: resizing can move the boundary.
        const story = frame.contentDocument.querySelector(".story-slide");
        if (story) landingScroll = Math.min(landingScroll,
          Math.max(0, story.getBoundingClientRect().top + view.scrollY - view.innerHeight));
        if (Math.abs(view.scrollY - landingScroll) > 2) {
          view.scrollTo({ top: landingScroll, behavior: "instant" });
        }
        blocks = readBlocks(frame);
      }
      const hasArt = artwork.complete && artwork.naturalWidth;
      if (!start && hasArt) start = now;
      if (!hasArt && now - opened > 1800 || !blocks.length && now - opened > 6500) return finish();
      // Hold the handoff until the real chart is available. Move the
      // clock forward during a slow load so no intermediate stage is skipped.
      if (start && !blocks.length && now - start > 1950) start = now - 1950;
      elapsed = start ? (now - start) / 1000 : 0;
      if (elapsed >= 4.5) return finish();
      dialog.dataset.q2Transition = elapsed < .8 ? "paper" : elapsed < 2 ? "landscape" : elapsed < 3.2 ? "blocks" : "assembly";
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const landing = ramp(elapsed, 3.83, 4.5);
      const bg = blocks.length ? channels(frame.contentWindow.getComputedStyle(frame.contentDocument.body).backgroundColor) : warm;
      ctx.globalAlpha = 1 - landing;
      ctx.fillStyle = rgb(point(warm, bg, ramp(elapsed, 2, 3.4)));
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
      const fit = Math.min(width / 960, height / 540);
      const zoom = ramp(elapsed, 0, .83);
      const imageScale = mix(fit, Math.max(width / 775, height / 440), zoom);
      const x = width / 2 - mix(480, 464, zoom) * imageScale;
      const y = height / 2 - mix(270, 300, zoom) * imageScale;
      const paper = corners.map(([px, py]) => [x + px * imageScale, y + py * imageScale]);
      const tilt = ramp(elapsed, .74, 2.4);
      const projected = [[.38, .28], [.91, .48], [.63, .78], [.09, .56]]
        .map(([u, v], i) => point(paper[i], [u * width, v * height], tilt));
      if (hasArt && elapsed < 1.36) {
        ctx.globalAlpha = 1 - ramp(elapsed, .74, 1.36);
        ctx.drawImage(artwork, x, y, 960 * imageScale, 540 * imageScale);
      }
      if (snapshot.width && mediaBounds && elapsed < .56) {
        ctx.globalAlpha = 1 - ramp(elapsed, .06, .56);
        const ratio = imageScale / fit;
        ctx.drawImage(snapshot, x + (mediaBounds.left - (width - 960 * fit) / 2) * ratio,
          y + (mediaBounds.top - (height - 540 * fit) / 2) * ratio, mediaBounds.width * ratio, mediaBounds.height * ratio);
      }
      if (hasArt && elapsed > .65 && elapsed < 3.04) {
        ctx.globalAlpha = ramp(elapsed, .65, 1.24) * (1 - ramp(elapsed, 2.12, 3.04));
        drawPaper(ctx, projected);
      }
      if (elapsed > .8 && elapsed < 2.78) {
        ctx.globalAlpha = ramp(elapsed, .8, 1.15) * (1 - ramp(elapsed, 2.05, 2.78));
        landscape(ctx, projected, ramp(elapsed, .78, 1.94) * (1 - ramp(elapsed, 2.02, 2.8)),
          Math.min(width, height));
      }
      drawBlocks(ctx, blocks, projected, elapsed);
      request = requestAnimationFrame(draw);
    }

    request = requestAnimationFrame(draw);
    return { cancel: cleanUp };
  };
})();
