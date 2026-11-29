"use strict";

// Replace this configuration and media files when the Blender export is ready.
// Story positions are fractions of the selected clip's playable range.
window.storyPlayback = {
  placeholder: true,
  scrollScreens: 2.6,
  portraitQuery: "(orientation: portrait)",
  media: {
    landscape: {
      src: "media/placeholder-wide.mp4",
      poster: "media/placeholder-wide-start.jpg",
      width: 960,
      height: 540,
      stills: {
        start: "media/placeholder-wide-start.jpg",
        room: "media/placeholder-wide-room.jpg",
        unfold: "media/placeholder-wide-unfold.jpg",
        end: "media/placeholder-wide-end.jpg",
      },
    },
    // Set portrait to null to use the landscape clip on every screen.
    portrait: {
      src: "media/placeholder-tall.mp4",
      poster: "media/placeholder-tall-start.jpg",
      width: 540,
      height: 960,
      stills: {
        start: "media/placeholder-tall-start.jpg",
        room: "media/placeholder-tall-room.jpg",
        unfold: "media/placeholder-tall-unfold.jpg",
        end: "media/placeholder-tall-end.jpg",
      },
    },
  },
  clip: {
    startSeconds: 0,
    // null uses the actual duration minus one frame.
    endSeconds: null,
    frameRate: 24,
  },
  timeline: {
    enter: 0.39,
    unfold: 0.43,
    map: 0.96,
    introFade: [0.015, 0.17],
  },
  staticSteps: [
    { at: 0, progress: 0, still: "start" },
    { at: 0.22, progress: 0.39, still: "room" },
    { at: 0.58, progress: 0.74, still: "unfold" },
    { at: 0.89, progress: 1, still: "end" },
  ],
  // Set to null to retain the final video frames instead of a separate map.
  // This rectangle is relative to the clip, not the browser viewport.
  endImage: {
    src: "media/placeholder-map.png",
    alt: "森林地图，一条小径经过树木与山丘。",
    width: 0.89,
    maxHeight: 0.89,
    minHeight: 0.46,
    verticalMarginPixels: 90,
  },
};
