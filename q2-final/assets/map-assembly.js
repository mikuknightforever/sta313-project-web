"use strict";

const assemblyFigure = document.getElementById("fig1");
const assemblyMap = document.getElementById("f1");
// Optional: the chapter page no longer shows a replay button; the entrance still plays on its own.
const assemblyButton = assemblyFigure.querySelector(".map-assembly-button");
const assemblyMotion = matchMedia("(prefers-reduced-motion: no-preference)");
let assemblyRun = 0;
let hasScrolled = false;
let entranceFrame = 0;
let playedThisVisit = false;

function setAssemblyState(state) {
  assemblyFigure.dataset.mapAssembly = state;
  assemblyMap.inert = state !== "ready";
}

function prepareAssembly() {
  if (assemblyButton) assemblyButton.hidden = !assemblyMotion.matches;
  setAssemblyState("ready");
  if (assemblyButton) assemblyButton.textContent = "Play map assembly";
}

async function playAssembly() {
  const blocks = [...assemblyMap.querySelectorAll(".blk")];
  if (!assemblyMotion.matches || !blocks.length || assemblyMap.inert) return;
  playedThisVisit = true;

  const run = ++assemblyRun;
  setAssemblyState("running");
  if (assemblyButton) assemblyButton.textContent = "Replay map assembly";
  const animations = blocks.map((block, index) => {
    block.getAnimations().forEach(animation => animation.cancel());
    const angle = index * 2.39996;
    const x = Math.round(Math.cos(angle) * (180 + index % 3 * 48));
    const y = Math.round(Math.sin(angle) * (110 + index % 3 * 35));
    return block.animate([
      {
        transform: `translate(${x}px, ${y}px) rotate(${x > 0 ? 11 : -11}deg) scale(.82)`,
        opacity: .12,
      },
      { opacity: 1, offset: .52 },
      { transform: "none", opacity: 1 },
    ], { duration: 690, delay: index * 23, easing: "cubic-bezier(.2,.72,.22,1)", fill: "both" });
  });
  await Promise.allSettled(animations.map(animation => animation.finished));
  animations.forEach(animation => animation.cancel());
  if (run !== assemblyRun) return;
  setAssemblyState("ready");
  scheduleAssemblyEntrance();
}

function checkAssemblyEntrance() {
  entranceFrame = 0;
  if (!hasScrolled || !assemblyMotion.matches || window.frameElement?.dataset.paperEntry === "true") return;
  const group = assemblyMap.querySelector(".blocks");
  if (!group || assemblyFigure.dataset.mapAssembly === "running") return;
  const bounds = group.getBoundingClientRect();
  const viewport = window.innerHeight;
  const center = (bounds.top + bounds.bottom) / 2;
  if (bounds.height <= 0) return;
  if (center < viewport * .12 || center > viewport * .82) {
    playedThisVisit = false;
  }
  if (!playedThisVisit && center <= viewport * .72 && center >= viewport * .2) {
    playAssembly();
  }
}

function scheduleAssemblyEntrance() {
  if (!entranceFrame) entranceFrame = requestAnimationFrame(checkAssemblyEntrance);
}

function onAssemblyScroll() {
  // The paper entrance positions the real figure while its overlay is active.
  if (window.frameElement?.dataset.paperEntry === "true") return;
  hasScrolled = true;
  scheduleAssemblyEntrance();
}

const renderObserver = new MutationObserver(scheduleAssemblyEntrance);
assemblyButton?.addEventListener("click", playAssembly);

assemblyMotion.addEventListener("change", () => {
  assemblyRun++;
  assemblyMap.querySelectorAll(".blk").forEach(block => {
    block.getAnimations().forEach(animation => animation.cancel());
  });
  playedThisVisit = false;
  prepareAssembly();
  scheduleAssemblyEntrance();
});

prepareAssembly();
window.addEventListener("scroll", onAssemblyScroll, { passive: true });
renderObserver.observe(assemblyMap, { childList: true });
