"use strict";

(() => {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const portrait = new Image();
  // Measured on the original 1920 × 1080 film still.
  const opening = { left: 484, top: 184, right: 1428, bottom: 895 };
  const wood = { left: 415, top: 108, right: 1499, bottom: 972 };
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (time, start, end) => {
    const t = Math.max(0, Math.min(1, (time - start) / (end - start)));
    return t * t * (3 - 2 * t);
  };

  function slice(ctx, image, source, target) {
    ctx.drawImage(image, source.left, source.top, source.right - source.left, source.bottom - source.top,
      target.left, target.top, target.right - target.left, target.bottom - target.top);
  }

  function featheredPrint(image) {
    const print = document.createElement("canvas");
    const width = print.width = opening.right - opening.left;
    const height = print.height = opening.bottom - opening.top;
    const ctx = print.getContext("2d");
    slice(ctx, image, opening, { left: 0, top: 0, right: width, bottom: height });
    // Only the clear margins soften into the extending sheet. All three
    // figures remain within the fully opaque part of the original print.
    ctx.globalCompositeOperation = "destination-in";
    for (const [x, y] of [[width, 0], [0, height]]) {
      const fade = ctx.createLinearGradient(0, 0, x, y);
      const margin = 28 / (x || y);
      fade.addColorStop(0, "transparent");
      fade.addColorStop(margin, "#000");
      fade.addColorStop(1 - margin, "#000");
      fade.addColorStop(1, "transparent");
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, width, height);
    }
    return print;
  }

  function drawPaper(ctx, image, print, fixed, paper, time, background) {
    const { left, top, right, bottom } = paper;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    // Extend the unprinted top margin behind the intact photographic print.
    slice(ctx, image, { ...opening, top: 188, bottom: 298 }, paper);
    ctx.globalAlpha = 1 - ease(time, .69, 1.32);
    ctx.drawImage(print, fixed.left, fixed.top, fixed.right - fixed.left, fixed.bottom - fixed.top);
    ctx.globalAlpha = ease(time, .91, 1.49);
    ctx.fillStyle = background;
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.restore();
  }

  function drawWood(ctx, image, paper, scale, time) {
    const { left, right, top, bottom } = paper;
    const outerLeft = left - (opening.left - wood.left) * scale;
    const outerRight = right + (wood.right - opening.right) * scale;
    const outerTop = top - (opening.top - wood.top) * scale;
    const outerBottom = bottom + (wood.bottom - opening.bottom) * scale;
    ctx.save();
    ctx.globalAlpha = 1 - ease(time, 1.15, 1.49);
    ctx.shadowColor = `rgba(30,17,10,${.36 * (1 - ease(time, .6, 1.25))})`;
    ctx.shadowBlur = 12 * scale;
    slice(ctx, image, { ...wood, bottom: opening.top }, { left: outerLeft, right: outerRight, top: outerTop, bottom: top });
    slice(ctx, image, { ...wood, top: opening.bottom }, { left: outerLeft, right: outerRight, top: bottom, bottom: outerBottom });
    slice(ctx, image, { ...opening, left: wood.left, right: opening.left }, { left: outerLeft, right: left, top, bottom });
    slice(ctx, image, { ...opening, left: opening.right, right: wood.right }, { left: right, right: outerRight, top, bottom });
    ctx.restore();
  }

  function reveal(dialog, section) {
    const options = { duration: 420, easing: "cubic-bezier(.2,.7,.25,1)", fill: "both" };
    const header = dialog.querySelector(".chapter-reader-header");
    const fadeIn = [{ opacity: 0 }, { opacity: 1 }];
    const navigation = { ...options, delay: 240, duration: 300 };
    const animations = [header.animate(fadeIn, navigation)];
    if (!section.matches(".report-conclusion")) {
      const reportHeader = section.ownerDocument.querySelector(".report-header");
      if (reportHeader) animations.push(reportHeader.animate(fadeIn, navigation));
    }
    for (const [index, node] of [...section.children].entries()) {
      animations.push(node.animate([
        { opacity: 0, transform: `translateY(${index === 1 ? 18 : 10}px)` },
        { opacity: 1, transform: "translateY(0)" },
      ], { ...options, delay: [0, 25, 145, 215][index] }));
    }
    return animations;
  }

  function exposeText(dialog, frame, section, canvas) {
    const styles = frame.contentDocument.createElement("style");
    const landing = section.id === "q1-comparison" ? "#q1-comparison"
      : section.matches(".report-intro") ? ".report-intro" : ".report-conclusion";
    // Keep the actual iframe at its landing offset. Only its content and
    // navigation paint over the moving canvas until the sheet fills the view.
    styles.textContent = `
      html, body, #q1-report > ${landing} { background: transparent; }
      #q1-report > :not(${landing}, .report-header) { visibility: hidden; }
      ${landing} .trend-sticky { background: transparent; }
    `;
    const header = dialog.querySelector(".chapter-reader-header");
    const slot = frame.parentElement;
    frame.contentDocument.head.append(styles);
    frame.style.backgroundColor = "transparent";
    canvas.style.zIndex = "0";
    slot.style.zIndex = "1";
    header.style.position = "relative";
    header.style.zIndex = "1";
    return () => {
      styles.remove();
      frame.style.removeProperty("background-color");
      slot.style.removeProperty("z-index");
      slot.style.removeProperty("clip-path");
      header.style.removeProperty("position");
      header.style.removeProperty("z-index");
    };
  }

  window.startQ1PortraitTransition = (dialog, frame, edge, entrySent, onFinish) => {
    if (motion.matches || dialog.querySelector("#q1-portrait-transition")) return false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx || !canvas.animate) return false;

    const media = [document.getElementById("story-still"), document.getElementById("story-video")]
      .find(node => !node.hidden && (node.naturalWidth || node.readyState >= 2));
    const snapshot = document.createElement("canvas");
    if (media) {
      snapshot.width = media.naturalWidth || media.videoWidth;
      snapshot.height = media.naturalHeight || media.videoHeight;
      snapshot.getContext("2d").drawImage(media, 0, 0);
    }
    portrait.src ||= "media/toronto-portrait.jpg";
    canvas.id = "q1-portrait-transition";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;inset:0;z-index:4;width:100%;height:100%;touch-action:none";
    canvas.addEventListener("wheel", event => {
      if (!event.ctrlKey) event.preventDefault();
    }, { passive: false });
    dialog.append(canvas);
    frame.inert = true;
    frame.dataset.paperEntry = "true";

    const opened = performance.now();
    const background = getComputedStyle(dialog).backgroundColor;
    let start, request, animations, restoreLayers, print;
    let finished = false;
    function cleanUp() {
      if (finished) return false;
      finished = true;
      cancelAnimationFrame(request);
      animations?.forEach(animation => animation.cancel());
      motion.removeEventListener("change", onMotion);
      canvas.remove();
      restoreLayers?.();
      delete frame.dataset.paperEntry;
      return true;
    }
    function finish() {
      if (!cleanUp()) return;
      if (dialog.open && dialog.dataset.chapter === "q1") {
        if (frame.dataset.ready === "true" && entrySent()) frame.inert = false;
        onFinish();
      }
    }
    function onMotion() {
      if (motion.matches) finish();
    }
    motion.addEventListener("change", onMotion);

    function draw(now) {
      if (!dialog.open) return finish();
      if (canvas.style.opacity === "0") {
        if (animations.every(animation => animation.playState === "finished")) return finish();
        request = requestAnimationFrame(draw);
        return;
      }
      const hasPortrait = portrait.complete && portrait.naturalWidth;
      if (hasPortrait) start ??= now;
      if (!hasPortrait && now - opened > 900 || now - opened > 4000) return finish();
      const time = start === undefined ? 0 : Math.min(1.5, (now - start) / 1000);
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return finish();
      const ratio = Math.min(devicePixelRatio, 2);
      const pixelsX = Math.round(width * ratio), pixelsY = Math.round(height * ratio);
      if (canvas.width !== pixelsX || canvas.height !== pixelsY) {
        canvas.width = pixelsX;
        canvas.height = pixelsY;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = "#0b0d0c";
      ctx.fillRect(0, 0, width, height);

      const fit = Math.min(width / 1920, height / 1080);
      const push = ease(time, 0, .6);
      const scale = fit * mix(1, Math.min(1.31, width / (850 * fit)), push);
      const x = width / 2 - mix(960, 957, push) * scale;
      const y = height / 2 - 540 * scale;
      if (hasPortrait) ctx.drawImage(portrait, x, y, 1920 * scale, 1080 * scale);
      if (snapshot.width && time < .32) {
        ctx.globalAlpha = 1 - ease(time, .04, .32);
        ctx.drawImage(snapshot, x, y, 1920 * scale, 1080 * scale);
        ctx.globalAlpha = 1;
      }
      let paper;
      if (hasPortrait && time >= .6) {
        const fixed = { left: x + opening.left * scale, top: y + opening.top * scale,
          right: x + opening.right * scale, bottom: y + opening.bottom * scale };
        const spread = ease(time, .6, 1.5);
        paper = { left: mix(fixed.left, Math.min(-2, fixed.left), spread),
          top: mix(fixed.top, Math.min(-2, fixed.top), spread),
          right: mix(fixed.right, Math.max(width + 2, fixed.right), spread),
          bottom: mix(fixed.bottom, Math.max(height + 2, fixed.bottom), spread) };
        print ??= featheredPrint(portrait);
        drawPaper(ctx, portrait, print, fixed, paper, time, background);
        drawWood(ctx, portrait, paper, scale, time);
      }
      // At 1.20 s the original portrait is at about 9% opacity, and
      // the wooden edges still have about 300 ms of outward travel.
      if (time >= 1.2 && !animations && frame.dataset.ready === "true" && entrySent()) {
        const doc = frame.contentDocument;
        const conclusion = doc?.querySelector(".report-conclusion");
        const bounds = conclusion?.getBoundingClientRect();
        const section = edge === "end" || edge === "resume" && bounds?.top < frame.clientHeight && bounds.bottom > 0
          ? conclusion : doc?.querySelector("#q1-comparison") || doc?.querySelector(".report-intro");
        if (!section) return finish();
        animations = reveal(dialog, section);
        if (time < 1.5) restoreLayers = exposeText(dialog, frame, section, canvas);
      }
      if (animations && time >= 1.5) {
        canvas.style.opacity = "0";
        restoreLayers?.();
        restoreLayers = undefined;
      } else if (restoreLayers && paper) {
        const slot = frame.parentElement;
        const offset = slot.getBoundingClientRect().top - canvas.getBoundingClientRect().top;
        slot.style.clipPath = `inset(${Math.max(0, paper.top - offset)}px ${Math.max(0, width - paper.right)}px ${Math.max(0, offset + slot.clientHeight - paper.bottom)}px ${Math.max(0, paper.left)}px)`;
      }
      request = requestAnimationFrame(draw);
    }
    request = requestAnimationFrame(draw);
    return { cancel: cleanUp };
  };
})();
