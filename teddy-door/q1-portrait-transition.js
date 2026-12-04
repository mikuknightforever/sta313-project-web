"use strict";

(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const photo = new Image();
  const artWidth = 960, artHeight = 540;
  const frame = { x: 208, y: 55, width: 542, height: 431 };
  const paper = { x: 232, y: 83, width: 491, height: 377 };
  const origin = [479, 270];
  // Trace the shared silhouette so the three original figures and their overlaps
  // lift together as one sheet of paper. The photo supplies every visible pixel.
  const family = new Path2D(
    "M270 183 Q274 157 300 155 Q323 153 340 164 Q387 147 425 170 " +
    "Q458 143 481 167 Q499 159 519 176 Q569 156 623 175 " +
    "Q656 157 674 176 Q695 199 667 214 Q663 248 629 267 " +
    "Q668 279 671 308 L668 322 Q693 339 681 359 Q669 384 636 383 " +
    "Q610 379 600 370 Q567 376 548 364 Q549 388 529 393 Q506 399 484 385 " +
    "Q460 399 432 390 Q412 383 411 368 Q380 380 346 371 Q324 389 296 381 " +
    "Q267 374 267 349 Q266 328 286 319 Q274 301 288 287 Q296 273 321 261 " +
    "Q290 246 294 213 Q267 205 270 183 Z",
  );
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (t, start, end) => {
    const u = Math.min(1, Math.max(0, (t - start) / (end - start)));
    return u * u * (3 - 2 * u);
  };
  const color = (from, to, t) => `rgb(${from.map((v, i) => Math.round(mix(v, to[i], t))).join(",")})`;

  function crop(ctx, { x, y, width, height }) {
    const sx = photo.naturalWidth / artWidth, sy = photo.naturalHeight / artHeight;
    ctx.drawImage(photo, x * sx, y * sy, width * sx, height * sy, x, y, width, height);
  }

  function fillPaper(ctx, sourceX, x, y, width, height) {
    // Stretch the unobstructed top margin of the same photographic
    // paper underneath the lifted cutout so no duplicate bears are revealed.
    const sx = photo.naturalWidth / artWidth, sy = photo.naturalHeight / artHeight;
    ctx.drawImage(photo, sourceX * sx, 93 * sy, width * sx, 51 * sy, x, y, width, height);
  }

  function fold(ctx, side, opening) {
    const pivot = side < 0 ? paper.x : paper.x + paper.width;
    const angle = opening * Math.PI * .52;
    const width = paper.width / 2;
    ctx.save();
    ctx.translate(pivot + side * opening * 480, paper.y);
    ctx.transform(Math.cos(angle), side * Math.sin(angle) * .26, 0, 1, 0, 0);
    const x = side < 0 ? 0 : -width;
    ctx.shadowColor = "#100d0b64";
    ctx.shadowBlur = 11;
    fillPaper(ctx, x + pivot, x, 0, width, paper.height);
    ctx.restore();
  }

  function unfold(ctx, t) {
    const lift = smooth(t, .76, 1.76);
    const opening = smooth(t, 1.78, 3.32);
    const retreat = smooth(t, 1.95, 3.35);
    const cool = smooth(t, 1.78, 3.19);
    const layers = smooth(t, .78, 1.29);
    const frameFade = smooth(t, 2.1, 3.36);
    ctx.save();
    ctx.filter = `saturate(${mix(1, .56, cool)}) brightness(${mix(1, .54, cool)})`;
    ctx.globalAlpha = layers * (1 - frameFade);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * opening * 570, 0);
      ctx.beginPath();
      ctx.rect(frame.x, frame.y, frame.width, frame.height);
      ctx.rect(paper.x, paper.y, paper.width, paper.height);
      ctx.clip("evenodd");
      crop(ctx, { ...frame, x: side < 0 ? frame.x : origin[0], width: frame.width / 2 });
      ctx.restore();
    }
    if (opening === 0) {
      ctx.globalAlpha = layers;
      fillPaper(ctx, paper.x, paper.x, paper.y, paper.width, paper.height);
    } else {
      ctx.globalAlpha = 1 - smooth(t, 2.86, 3.32);
      for (const side of [-1, 1]) fold(ctx, side, opening);
    }
    ctx.translate(origin[0], origin[1] + retreat * 42);
    const scale = 1 + lift * .055 - retreat * .57;
    ctx.transform(scale, lift * .018, 0, scale, 0, 0);
    ctx.translate(-origin[0], -origin[1] - lift * 12);
    ctx.globalAlpha = layers * (1 - smooth(t, 2.51, 3.33));
    ctx.shadowColor = "#34261a80";
    ctx.shadowOffsetX = lift * 5;
    ctx.shadowOffsetY = lift * 11;
    ctx.shadowBlur = lift * 13;
    ctx.fillStyle = "#9f8669";
    ctx.fill(family);
    ctx.shadowColor = "transparent";
    ctx.clip(family);
    ctx.drawImage(photo, 0, 0, artWidth, artHeight);
    ctx.restore();
  }

  function prepareIntro(frame) {
    const doc = frame.contentDocument;
    const intro = doc?.querySelector("#q1-report[data-ready='true'] .report-intro");
    if (!intro) return null;
    const view = frame.contentWindow;
    view.scrollTo({ top: 0, behavior: "instant" });
    const html = doc.documentElement;
    html.style.setProperty("overflow-anchor", "none");
    const timed = [
      [intro.querySelector(".report-eyebrow"), 3.18, .34],
      [intro.querySelector("h1"), 3.35, .66, [
        { opacity: 0, clipPath: "inset(0 0 100% 0)" },
        { opacity: 1, clipPath: "inset(0 0 50% 0)", offset: .48 },
        { opacity: 1, clipPath: "inset(0)" },
      ]],
      [intro.querySelector("p:not(.report-eyebrow)"), 3.9, .37],
      [intro.querySelector(".begin-evidence"), 4.15, .35],
    ].map(([node, start, duration, keys = [{ opacity: 0 }, { opacity: 1 }]]) => {
      const animation = node.animate(keys, { duration: duration * 1000, fill: "both", easing: "ease-out" });
      animation.pause();
      animation.currentTime = 0;
      return { animation, start, duration };
    });
    return {
      render(t) {
        if (view.scrollY) view.scrollTo({ top: 0, behavior: "instant" });
        for (const { animation, start, duration } of timed) {
          animation.currentTime = Math.max(0, Math.min(duration, t - start)) * 1000;
        }
      },
      release() {
        timed.forEach(({ animation }) => animation.cancel());
        html.style.removeProperty("overflow-anchor");
      },
    };
  }

  window.startQ1PortraitTransition = (dialog, reader, onFinish) => {
    if (reduced.matches) {
      reader.contentWindow?.scrollTo({ top: 0, behavior: "instant" });
      return false;
    }
    if (document.getElementById("q1-portrait-transition")) return false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    const media = [...document.querySelectorAll("#story-video, #story-still")].find(node =>
      !node.hidden && (node.naturalWidth || node.readyState >= 2 && node.videoWidth));
    const still = media && document.createElement("canvas");
    if (still) {
      still.width = media.videoWidth || media.naturalWidth;
      still.height = media.videoHeight || media.naturalHeight;
      still.getContext("2d").drawImage(media, 0, 0);
    }

    photo.src ||= "media/toronto-portrait.jpg";
    canvas.id = "q1-portrait-transition";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;inset:0;z-index:4;width:100%;height:100%;touch-action:none";
    canvas.addEventListener("wheel", event => event.preventDefault(), { passive: false });
    dialog.style.animation = "none";
    dialog.dataset.q1Transition = "portrait";
    dialog.append(canvas);
    reader.inert = true;
    const opened = performance.now();
    let request, started, intro, finished = false;

    function finish() {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(request);
      reduced.removeEventListener("change", onMotion);
      intro?.release();
      canvas.remove();
      delete dialog.dataset.q1Transition;
      if (dialog.open) {
        reader.inert = false;
        onFinish();
      }
    }
    function onMotion() { if (reduced.matches) finish(); }
    reduced.addEventListener("change", onMotion);
    dialog.addEventListener("close", () => {
      finish();
      dialog.style.removeProperty("animation");
    }, { once: true });

    function draw(now) {
      if (!dialog.open || finished) return finish();
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return finish();
      const scale = Math.min(devicePixelRatio, 2);
      if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
      }
      const photoReady = photo.complete && photo.naturalWidth;
      if (photoReady && started === undefined) started = now;
      if (now - opened > 7500 || (!photoReady && now - opened > 1800)) return finish();
      if (!intro && reader.dataset.ready === "true") intro = prepareIntro(reader);
      // On a slower load, hold the opened paper stage before revealing the page.
      if (!intro && started !== undefined && now - started > 3100) started = now - 3100;
      const t = started === undefined ? 0 : (now - started) / 1000;
      if (t >= 4.5) return finish();
      dialog.dataset.q1Transition = t < .8 ? "portrait" : t < 1.8 ? "paper" : t < 3.2 ? "unfold" : "intro";
      intro?.render(t);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = 1 - smooth(t, 3.12, 3.54);
      ctx.fillStyle = color([144, 99, 66], [16, 24, 30], smooth(t, 1.73, 3.17));
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;

      const fit = Math.min(width / artWidth, height / artHeight);
      const push = smooth(t, 0, .88);
      const zoom = Math.min(Math.max(width / 540, height / 455), width / 439);
      const camera = mix(fit, zoom, push) * (1 + .12 * smooth(t, .78, 1.9));
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(camera, camera);
      ctx.translate(-mix(artWidth / 2, origin[0], push), -origin[1]);
      if (photoReady) {
        if (t < 1.29) {
          ctx.globalAlpha = 1 - smooth(t, .78, 1.29);
          ctx.drawImage(photo, 0, 0, artWidth, artHeight);
        }
        if (t > .78 && t < 3.36) unfold(ctx, t);
      }
      if (still && t < .46) {
        ctx.globalAlpha = 1 - smooth(t, .07, .46);
        ctx.drawImage(still, 0, 0, artWidth, artHeight);
      }
      ctx.restore();
      request = requestAnimationFrame(draw);
    }

    draw(opened);
    return true;
  };
})();
