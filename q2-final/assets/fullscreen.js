"use strict";

const mapSlide = document.querySelector(".map-slide");
const storySlide = document.querySelector(".story-slide");
const slideMotion = matchMedia("(min-width: 821px) and (prefers-reduced-motion: no-preference)");
const slideBridge = window.ChapterBridge;
let slideActive = (slideBridge?.active ?? true) && !document.hidden;
let frame = 0;
let displayedProgress;
let lastTime;
let passage;
let wheelDistance = 0;
let lastWheel = 0;

const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => value * value * value * (value * (value * 6 - 15) + 10);

function progress() {
  return clamp(1 - storySlide.getBoundingClientRect().top / window.innerHeight);
}

function stopPassage() {
  passage = null;
  wheelDistance = 0;
}

function coverStory(direction) {
  if (!slideActive || !slideMotion.matches) return;
  const from = window.scrollY;
  const storyTop = storySlide.getBoundingClientRect().top + from;
  const to = Math.max(0, storyTop - (direction > 0 ? 0 : window.innerHeight));
  // A brief anticipation, then a fast middle and a soft landing.
  passage = { from, to, direction, start: performance.now(), duration: 920 };
  wheelDistance = 0;
  queueSlide();
}

function drawSlide(time) {
  frame = 0;
  if (!slideActive || !slideMotion.matches) return;
  if (passage) {
    const phase = clamp((time - passage.start - 85) / passage.duration);
    window.scrollTo({ top: passage.from + (passage.to - passage.from) * ease(phase), behavior: "instant" });
    if (phase === 1) passage = null;
  }
  const viewport = window.innerHeight;
  const target = progress();
  storySlide.dataset.covered = target <= 1 / viewport ? "true" : "false";
  const elapsed = lastTime === undefined ? 16 : Math.min(48, time - lastTime);
  lastTime = time;
  displayedProgress ??= target;
  displayedProgress = passage ? target : displayedProgress + (target - displayedProgress) * (1 - Math.exp(-elapsed / 65));
  const settled = Math.abs(target - displayedProgress) < .003;
  if (settled) {
    displayedProgress = target;
    lastTime = undefined;
  }
  paintSlide(displayedProgress, viewport);
  if (!settled || passage) queueSlide();
}

function paintSlide(position, viewport) {
  const eased = ease(position);
  // Outgoing content elongates while incoming content relaxes to its natural height.
  // Both directions use the same states, so reversing a gesture stays continuous.
  storySlide.style.setProperty("--story-visibility", .8 + .2 * eased);
  // Compensate for native scrolling so the incoming panel accelerates across the map.
  storySlide.style.setProperty("--story-drift", (position - eased) * viewport + "px");
  storySlide.style.setProperty("--story-stretch", 1 + .12 * (1 - eased));
  storySlide.style.setProperty("--story-width", 1 - .012 * (1 - eased));
  mapSlide.style.setProperty("--map-drift", -90 * eased + "px");
  mapSlide.style.setProperty("--map-stretch", 1 + .12 * eased);
  mapSlide.style.setProperty("--map-width", 1 - .012 * eased);
  mapSlide.style.setProperty("--map-visibility", 1 - .65 * eased);
}

function queueSlide() {
  if (!frame && slideActive && slideMotion.matches) frame = requestAnimationFrame(drawSlide);
}

function resetSlide() {
  cancelAnimationFrame(frame);
  frame = 0;
  stopPassage();
  lastWheel = 0;
  lastTime = undefined;
  displayedProgress = undefined;
}

function syncSlide() {
  resetSlide();
  if (!slideActive) return;
  mapSlide.style.setProperty("--map-slide-height", mapSlide.offsetHeight + "px");
  const viewport = window.innerHeight;
  displayedProgress = progress();
  storySlide.dataset.covered = slideMotion.matches && displayedProgress <= 1 / viewport ? "true" : "false";
  // Entry can restore the same scrollY, so it may emit no scroll event. Paint
  // the complete current pose now, without easing from a cached hidden pose.
  paintSlide(displayedProgress, viewport);
}

function updateSlideActive() {
  slideActive = (slideBridge?.active ?? true) && !document.hidden;
  if (slideActive) syncSlide();
  else resetSlide();
}

new ResizeObserver(() => {
  if (!slideActive) return;
  mapSlide.style.setProperty("--map-slide-height", mapSlide.offsetHeight + "px");
  queueSlide();
}).observe(mapSlide);
window.addEventListener("scroll", queueSlide, { passive: true });
window.addEventListener("resize", queueSlide);
// Only the passage between panels takes one wheel gesture. Both charts scroll normally.
window.addEventListener("wheel", event => {
  if (!slideActive || !slideMotion.matches || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  if (event.target.closest("input, select, textarea, [contenteditable=true], .tbl-wrap")) return;
  const position = progress();
  const direction = Math.sign(event.deltaY);
  if (!direction || (!passage && (position <= .015 || position >= .985))) return;
  event.preventDefault();
  if (passage) {
    if (direction !== passage.direction) coverStory(direction);
    return;
  }
  const now = performance.now();
  if (now - lastWheel > 180 || Math.sign(wheelDistance) !== direction) wheelDistance = 0;
  lastWheel = now;
  wheelDistance += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
  if (Math.abs(wheelDistance) >= 32) coverStory(direction);
}, { passive: false });

document.querySelector(".fullscreen-passage a").addEventListener("click", event => {
  if (!slideActive || !slideMotion.matches || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  coverStory(1);
});
window.addEventListener("pointerdown", stopPassage);
window.addEventListener("keydown", stopPassage);
window.addEventListener("resize", stopPassage);
slideMotion.addEventListener("change", syncSlide);
document.addEventListener("visibilitychange", updateSlideActive);
if (slideBridge) {
  slideBridge.onActiveChange(updateSlideActive);
  slideBridge.onScrollEntry(syncSlide);
} else updateSlideActive();
