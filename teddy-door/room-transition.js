"use strict";

(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const scene = document.getElementById("stage");
  const media = document.getElementById("media-frame");
  const controls = [...scene.querySelectorAll(".topbar, .navigation, .chapter-invitation")];

  // The film reader is an ordinary overlay. Both surfaces remain composited
  // at their current scroll and film positions until the fade has finished.
  window.startRoomTransition = (dialog, entering, complete) => {
    if (reduced.matches || !dialog.animate) return null;
    const style = getComputedStyle(dialog);
    const duration = Number(style.getPropertyValue("--room-transition-duration")) || 1050;
    const easing = style.getPropertyValue("--room-transition-easing").trim() || "ease-in-out";
    const options = { duration, easing, fill: "both", direction: entering ? "reverse" : "normal" };
    const animations = [
      dialog.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: .98 }], options),
      media.animate([{ scale: 1.025 }, { scale: 1 }], options),
      ...controls.map(node => node.animate([
        { opacity: 0 }, { opacity: 0, offset: .58 }, { opacity: 1 },
      ], options)),
    ];
    let reversed = false, finished = false;
    const cleanUp = () => {
      if (finished) return false;
      finished = true;
      reduced.removeEventListener("change", onMotion);
      dialog.removeEventListener("close", cancel);
      return true;
    };
    const cancel = () => {
      if (cleanUp()) animations.forEach(animation => animation.cancel());
    };
    const finish = () => {
      if (!cleanUp()) return;
      // Commit the reader state while animation styles still cover the handoff.
      complete(reversed);
      animations.forEach(animation => animation.cancel());
    };
    const onMotion = () => { if (reduced.matches) finish(); };
    reduced.addEventListener("change", onMotion);
    dialog.addEventListener("close", cancel);
    Promise.allSettled(animations.map(animation => animation.finished)).then(finish);
    return {
      reverse() {
        if (finished || reversed) return;
        reversed = true;
        animations.forEach(animation => animation.reverse());
      },
      cancel,
    };
  };
})();
