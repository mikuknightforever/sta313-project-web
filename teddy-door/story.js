"use strict";

(() => {
  const config = window.storyPlayback;
  const stage = document.querySelector("#stage");
  const journey = document.querySelector("#journey");
  const frame = document.querySelector("#media-frame");
  const video = document.querySelector("#story-video");
  const still = document.querySelector("#story-still");
  const map = document.querySelector("#map-view");
  const intro = document.querySelector(".intro");
  const chapter = document.querySelector("#chapter");
  const hint = document.querySelector("#scroll-hint");
  const ending = document.querySelector("#ending-label");
  const status = document.querySelector("#media-status");
  const statusText = document.querySelector("#media-status-text");
  const retry = document.querySelector("#retry");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const portrait = matchMedia(config.portraitQuery);
  let media;
  let dimensions;
  let mode = "video";
  let mapReady = false;
  let stillVersion = 0;
  let stillURL = "";
  let queued = 0;
  let shown = 0;
  let desired = 0;
  let endingOffset = 0;

  const clamp = value => Math.max(0, Math.min(1, value));
  const smooth = (a, b, value) => {
    const t = clamp((value - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  journey.style.height = `${100 + config.scrollScreens * 100}svh`;
  desired = progress();
  document.querySelector("#placeholder-label").hidden = !config.placeholder;

  // The viewport, not the svh-sized sticky stage, defines the reachable page
  // bottom when a mobile browser's address bar changes the available height.
  function range() { return Math.max(1, journey.offsetHeight - innerHeight); }
  function progress() { return clamp((scrollY - journey.offsetTop) / range()); }

  function layout() {
    if (!dimensions?.width || !dimensions?.height) return;
    const scale = Math.min(stage.clientWidth / dimensions.width, stage.clientHeight / dimensions.height);
    frame.style.width = `${dimensions.width * scale}px`;
    frame.style.height = `${dimensions.height * scale}px`;
    if (config.mapImage) {
      const card = config.mapImage;
      map.style.width = `${card.width * 100}%`;
      map.style.height = `${Math.min(card.maxHeight, Math.max(card.minHeight,
        1 - card.verticalMarginPixels / dimensions.height)) * 100}%`;
    }
  }

  function render(value) {
    shown = value;
    const timeline = config.timeline;
    const introOpacity = 1 - smooth(...timeline.introFade, value);
    const section = [...timeline.chapters].reverse().find(item => value >= item.at) || timeline.chapters[0];
    stage.style.setProperty("--progress", value);
    stage.style.setProperty("--intro", introOpacity);
    stage.dataset.chapter = section.id;
    stage.dataset.complete = String(Boolean(section.complete));
    chapter.textContent = section.label;
    hint.textContent = section.hint || "Scroll to continue";
    hint.hidden = Boolean(section.complete);
    ending.textContent = section.completion || "";
    ending.hidden = !section.complete;
    intro.inert = introOpacity < 0.075;
    intro.setAttribute("aria-hidden", String(intro.inert));
    const overlay = config.mapImage;
    map.hidden = !overlay || !mapReady || value < overlay.from || value >= overlay.to;
    window.dispatchEvent(new CustomEvent("story:frame", {
      detail: { progress: value, chapter: section.id, mode },
    }));
  }

  function message(text = "", canRetry = false) {
    status.hidden = !text;
    if (statusText.textContent !== text) statusText.textContent = text;
    retry.hidden = !canRetry;
  }

  function showStill(value) {
    const step = [...config.staticSteps].reverse().find(item => value >= item.at) || config.staticSteps[0];
    const src = media.stills?.[step.still] || media.poster;
    video.hidden = true;
    still.hidden = false;
    if (src === stillURL) {
      render(step.progress);
      return;
    }
    stillURL = src;
    const version = ++stillVersion;
    const image = new Image();
    image.onload = () => {
      if (version !== stillVersion || mode === "video") return;
      still.src = src;
      render(step.progress);
    };
    image.onerror = () => {
      if (version !== stillVersion || mode === "video") return;
      // Missing fallback art must not trap navigation or the end card.
      render(step.progress);
    };
    image.src = src;
  }

  const player = new StoryVideoPlayer(video, config.clip, {
    onProgress(value) {
      if (mode !== "video") return;
      video.hidden = false;
      still.hidden = true;
      render(value);
    },
    onSize(width, height) { dimensions = { width, height }; layout(); },
    onState(state) {
      stage.dataset.mediaState = state;
      stage.setAttribute("aria-busy", String(state === "loading"));
      if (state === "loading") message("Loading the film…");
      if (state === "ready") message();
      if (state === "error") {
        mode = "fallback";
        showStill(desired);
        message("The film could not load. Showing still frames instead.", true);
      }
    },
  });

  function connect() {
    media = portrait.matches && config.media.portrait ? config.media.portrait : config.media.landscape;
    dimensions = { width: media.width, height: media.height };
    layout();
    stillVersion += 1;
    stillURL = "";
    still.src = media.poster;
    still.hidden = false;
    video.hidden = true;
    map.hidden = true;
    if (reduced.matches) {
      mode = "static";
      player.stop();
      stage.dataset.mediaState = "static";
      stage.setAttribute("aria-busy", "false");
      message();
      showStill(desired);
    } else {
      mode = "video";
      player.load(media, desired);
    }
  }

  function update() {
    queued = 0;
    const reader = document.querySelector("#chapter-dialog");
    if (reader?.open) return;
    // Browser zoom can round the docked scroll offset to a fraction of a CSS
    // pixel before the cue. A requested chapter needs its exact film position,
    // especially Q3's last frame; document pixels only position the page.
    const cue = reader?.dataset.entryState === "focusing"
      ? config.readers?.find(item => item.id === reader.dataset.chapter) : null;
    endingOffset = cue ? 0 : Math.max(0, (scrollY - journey.offsetTop - range()) / innerHeight);
    desired = cue ? cue.focus : progress();
    if (mode === "video") player.seek(desired);
    else showStill(desired);
  }

  function requestUpdate() {
    if (!queued) queued = requestAnimationFrame(update);
  }

  function goTo(value) {
    window.scrollTo({ top: journey.offsetTop + range() * value,
      behavior: reduced.matches ? "instant" : "smooth" });
  }

  function restart() {
    window.dispatchEvent(new Event("story:restart"));
    goTo(0);
  }

  if (config.mapImage) {
    map.onload = () => { mapReady = true; render(shown); };
    map.onerror = () => { mapReady = false; map.hidden = true; };
    map.alt = config.mapImage.alt;
    map.src = config.mapImage.src;
  }
  document.querySelector("#enter").addEventListener("click", () => goTo(config.timeline.enter));
  document.querySelector("#restart").addEventListener("click", restart);
  document.querySelector(".wordmark").addEventListener("click", event => {
    event.preventDefault();
    restart();
  });
  retry.addEventListener("click", connect);
  window.addEventListener("scroll", requestUpdate, { passive: true });
  window.addEventListener("resize", () => {
    // A change of viewport height changes the scroll range. Retain the story
    // position instead of interpreting the old pixel offset as a new frame.
    const retained = desired;
    layout();
    if (document.querySelector("#chapter-dialog")?.open) return;
    window.scrollTo({ top: journey.offsetTop + range() * retained + endingOffset * innerHeight, behavior: "instant" });
    requestUpdate();
  });
  portrait.addEventListener("change", connect);
  reduced.addEventListener("change", connect);
  window.addEventListener("pageshow", requestUpdate);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) requestUpdate();
  });
  connect();
})();
