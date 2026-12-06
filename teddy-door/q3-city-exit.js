"use strict";

(() => {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const artwork = new Image();
  artwork.src = storyPlayback.media.landscape.stills.window;

  // Traces use the original window still's 1920 × 1080 coordinates. The
  // same silhouettes mask the source photo and guide the decorative marks.
  const tower = new Path2D("M570 914 L584 528 L573 525 L564 510 L565 499 L573 487 L587 480 L587 406 L582 399 L587 391 L591 254 L595 254 L600 392 L603 397 L598 407 L599 464 L605 470 L603 480 L615 482 L615 491 L622 502 L621 513 L614 525 L602 529 L614 914 Z");
  const buildings = new Path2D("M509 914 V815 L536 825 V795 H546 V783 H554 V732 L561 729 H578 L588 914 L612 914 V821 H624 V806 H636 V787 H642 V762 H654 V749 L664 719 H685 V642 H714 L720 636 V579 H723 V639 H734 V610 H737 V642 H761 V684 H768 V658 H779 V665 H799 V594 H802 V665 H812 V599 H815 V666 H845 V713 H851 V685 H870 V692 H864 V714 H883 V632 L895 626 L909 620 L910 549 H916 L918 619 L938 622 V554 H941 V622 H965 V784 H980 V705 H1003 V701 H1007 V704 H1038 V797 H1044 V719 H1081 V821 H1094 V806 H1111 V815 H1126 V866 H1159 L1164 914 Z");
  const palette = ["#84709d", "#9984ad", "#a28bb6", "#b59cc4"];
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (start, end, time) => {
    const t = Math.max(0, Math.min(1, (time - start) / (end - start)));
    return t * t * (3 - 2 * t);
  };

  function sourceDots(regional, canvas) {
    const outer = regional.ownerDocument.defaultView.frameElement.getBoundingClientRect();
    const inner = regional.getBoundingClientRect(), origin = canvas.getBoundingClientRect();
    const panel = regional.contentDocument.querySelector('[data-scene="context"].regional-scene > .scene-content').getBoundingClientRect();
    return [...regional.contentDocument.querySelectorAll("#f5a .f5dot")].flatMap(node => {
      const rect = node.getBoundingClientRect();
      if (!rect.width) return [];
      const style = node.ownerDocument.defaultView.getComputedStyle(node);
      return [{
        node, visible: rect.bottom >= panel.top && rect.top <= panel.bottom &&
          rect.bottom >= 0 && rect.top <= inner.height,
        x: outer.left + inner.left + rect.left + rect.width / 2 - origin.left,
        y: outer.top + inner.top + rect.top + rect.height / 2 - origin.top,
        radius: rect.width / 2, fill: style.fill, stroke: style.stroke,
        line: parseFloat(style.strokeWidth), opacity: Number(style.opacity),
      }];
    });
  }

  function particleTargets(ctx) {
    const targets = [];
    for (const [shape, area, step, delay] of [
      [tower, [562, 252, 623, 914], 8, 0],
      [buildings, [509, 548, 1164, 914], 19, 110],
    ]) {
      for (let y = area[1]; y <= area[3]; y += step) {
        for (let x = area[0]; x <= area[2]; x += step) {
          if (ctx.isPointInPath(shape, x, y)) targets.push({ x, y, delay });
        }
      }
    }
    // The original points land at intervals across the whole silhouette.
    return targets.sort((a, b) => (a.x * 73 + a.y * 109) % 997 - (b.x * 73 + b.y * 109) % 997);
  }

  function dot(ctx, x, y, radius, fill, opacity, stroke, line) {
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke && stroke !== "none" && line > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = line;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function silhouette(ctx, path, time, early) {
    const settle = ease(early ? 790 : 925, early ? 1320 : 1450, time);
    if (!settle) return;
    const color = ease(1310, 2000, time);
    ctx.save();
    ctx.clip(path);
    // Grow the material upward with the gathering particles. Reuse the
    // photograph inside precisely the same mask as the purple artwork.
    ctx.globalAlpha = settle * (1 - color);
    ctx.fillStyle = early ? "#857099" : "#a08aaf";
    ctx.fillRect(500, mix(905, 248, settle), 680, 670 * settle);
    ctx.globalAlpha = settle * color;
    ctx.drawImage(artwork, 0, 0, 1920, 1080);
    ctx.restore();
  }

  window.startQ3CityExit = (dialog, frame, complete) => {
    const regional = frame.contentDocument?.getElementById("regional-frame");
    const doc = regional?.contentDocument;
    const story = regional?.contentWindow.regionStory;
    const stage = doc?.getElementById("regional-stage");
    if (motion.matches || !artwork.naturalWidth || !story ||
        stage?.dataset.scene !== "context" || stage.dataset.transition !== "settled" ||
        story.getState().period.id !== story.periodIds.at(-1)) return null;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    canvas.id = "q3-city-exit";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;inset:0;z-index:4;width:100%;height:100%;touch-action:none";
    dialog.append(canvas);
    const marks = sourceDots(regional, canvas);
    if (!marks.length) { canvas.remove(); return null; }

    const seeds = particleTargets(ctx);
    for (const mark of marks) mark.node.style.visibility = "hidden";
    const stageUI = [...document.querySelectorAll("#stage .topbar, #stage .navigation, #stage .chapter-invitation[data-scene=window]")];
    const header = dialog.querySelector(".chapter-reader-header");
    const readerUI = [frame, header];
    header.style.backgroundColor = getComputedStyle(dialog).backgroundColor;
    const media = document.getElementById("media-frame");
    const paper = regional.contentWindow.getComputedStyle(doc.body).backgroundColor;
    const roomPaper = getComputedStyle(document.body).backgroundColor;
    const start = performance.now();
    let request, idle, finished = false;

    // A wheel burst may remain latched to the old iframe after it closes.
    // Release after a quiet interval, or immediately for a new reverse gesture.
    function removeGuard() {
      clearTimeout(idle);
      removeEventListener("wheel", guard, true);
    }
    function guard(event) {
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      if (finished && event.deltaY < 0) { removeGuard(); return; }
      if (event.cancelable) event.preventDefault();
      if (finished) {
        clearTimeout(idle);
        idle = setTimeout(removeGuard, 180);
      }
    }
    addEventListener("wheel", guard, { capture: true, passive: false });

    function clean() {
      if (finished) return false;
      finished = true;
      cancelAnimationFrame(request);
      motion.removeEventListener("change", onMotion);
      canvas.remove();
      for (const mark of marks) mark.node.style.removeProperty("visibility");
      dialog.style.removeProperty("background-color");
      header.style.removeProperty("background-color");
      for (const node of [...stageUI, ...readerUI]) node.style.removeProperty("opacity");
      return true;
    }
    function cancel() { if (clean()) removeGuard(); }
    function finish() {
      if (!clean()) return;
      idle = setTimeout(removeGuard, 180);
      complete(false);
    }
    function onMotion() { if (motion.matches) finish(); }
    motion.addEventListener("change", onMotion);

    function draw(now) {
      if (!dialog.open) return cancel();
      const time = now - start;
      if (time >= 2800) return finish();
      const width = canvas.clientWidth, height = canvas.clientHeight;
      const ratio = Math.min(devicePixelRatio, 2);
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const landing = ease(2340, 2790, time);
      const bounds = media.getBoundingClientRect(), origin = canvas.getBoundingClientRect();
      const fit = bounds.width / 1920;
      const camera = ease(1550, 2720, time);
      const close = Math.min(width / 820, height / 805);
      const scale = mix(close, fit, camera);
      const left = mix(width * .5 - 835 * close, bounds.left - origin.left, camera);
      const top = mix(height * .51 - 580 * close, bounds.top - origin.top, camera);
      const sky = ease(1130, 1960, time);
      const room = ease(1740, 2380, time);

      ctx.globalAlpha = sky;
      ctx.fillStyle = "#d2b3af";
      ctx.fillRect(0, 0, width, height);
      if (room) {
        // The same camera moves both the original window and its masked city.
        ctx.globalAlpha = room;
        ctx.fillStyle = roomPaper;
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(artwork, left, top, 1920 * scale, 1080 * scale);
      }
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(left, top);
      ctx.scale(scale, scale);
      silhouette(ctx, buildings, time, false);
      silhouette(ctx, tower, time, true);
      ctx.restore();

      const ui = 1 - ease(80, 500, time);
      for (const node of readerUI) node.style.setProperty("opacity", ui, "important");
      dialog.style.backgroundColor = time < 2340 ? paper : "transparent";
      canvas.style.opacity = 1 - landing;
      for (const node of stageUI) node.style.opacity = ease(2250, 2750, time);

      const settle = 1 - ease(1360, 1960, time);
      const split = ease(390, 690, time);
      seeds.forEach((target, index) => {
        const original = index < marks.length;
        if (!original && !split) return;
        const mark = marks[index % marks.length];
        const travel = ease(210 + target.delay + index % 8 * 12, 1150 + target.delay, time);
        const x = mix(mark.x, left + target.x * scale, travel);
        const y = mix(mark.y, top + target.y * scale, travel)
          - Math.sin(travel * Math.PI) * (15 + index % 9 * 9);
        const radius = mix(mark.radius, Math.max(.8, scale * (1.4 + index % 4 * .39)), split);
        const fromClip = mark.visible ? 1 : ease(0, .35, travel);
        const opacity = settle * fromClip * (original ? mark.opacity : split * .64);
        dot(ctx, x, y, radius, original && time < 480 ? mark.fill : palette[index % palette.length],
          opacity, original ? mark.stroke : null, mark.line * (1 - split));
      });
      request = requestAnimationFrame(draw);
    }
    draw(start);
    return { advance() {}, reverse() {}, cancel };
  };
})();
