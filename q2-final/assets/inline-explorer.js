"use strict";

// Fit the same-origin explorer to its content so the chapter has one scroll surface.
const explorerFrame = document.getElementById("explorerFrame");
let explorerObserver;
explorerFrame.addEventListener("load", () => {
  explorerObserver?.disconnect();
  const doc = explorerFrame.contentDocument;
  const content = doc.querySelector(".page");
  if (!content) return;
  const resize = () => {
    // Include rounding and chart strokes at the document edge to avoid an inner scrollbar.
    explorerFrame.style.height = Math.ceil(content.getBoundingClientRect().height) + 4 + "px";
  };
  explorerObserver = new ResizeObserver(resize);
  explorerObserver.observe(content);
  resize();
});
