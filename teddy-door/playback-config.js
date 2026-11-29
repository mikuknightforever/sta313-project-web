"use strict";

// Replace this configuration and media files when the Blender export is ready.
// Story positions are fractions of the selected clip's playable range.
window.storyPlayback = {
  placeholder: true,
  scrollScreens: 6.8,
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
        map: "media/placeholder-wide-map.jpg",
        "return-map": "media/placeholder-wide-return-map.jpg",
        portrait: "media/placeholder-wide-portrait.jpg",
        "return-portrait": "media/placeholder-wide-return-portrait.jpg",
        window: "media/placeholder-wide-window.jpg",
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
        map: "media/placeholder-tall-map.jpg",
        "return-map": "media/placeholder-tall-return-map.jpg",
        portrait: "media/placeholder-tall-portrait.jpg",
        "return-portrait": "media/placeholder-tall-return-portrait.jpg",
        window: "media/placeholder-tall-window.jpg",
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
    enter: 0.12,
    introFade: [0.005, 0.06],
    // Chapter boundaries describe the entire clip. A chapter with complete
    // hides the onward hint; the paused video still follows backward scroll.
    chapters: [
      { at: 0, id: "room", label: "客厅", hint: "下滑继续" },
      { at: 0.12, id: "unfold", label: "展开地图", hint: "继续下滑，展开地图" },
      { at: 0.28, id: "map", label: "森林地图", hint: "下滑回到客厅" },
      { at: 0.34, id: "return-map", label: "回到客厅", hint: "继续下滑，看看全家福" },
      { at: 0.46, id: "portrait-approach", label: "靠近全家福", hint: "继续下滑" },
      { at: 0.58, id: "portrait", label: "全家福", hint: "下滑回到客厅" },
      { at: 0.66, id: "return-portrait", label: "回到客厅", hint: "继续下滑，看看窗外" },
      { at: 0.78, id: "window-approach", label: "靠近窗户", hint: "继续下滑" },
      { at: 0.94, id: "window", label: "窗户", complete: true, completion: "停在窗前" },
    ],
  },
  staticSteps: [
    { at: 0, progress: 0, still: "start" },
    { at: 0.06, progress: 0.10, still: "room" },
    { at: 0.12, progress: 0.22, still: "unfold" },
    { at: 0.28, progress: 0.30, still: "map" },
    { at: 0.34, progress: 0.45, still: "return-map" },
    { at: 0.46, progress: 0.62, still: "portrait" },
    { at: 0.66, progress: 0.77, still: "return-portrait" },
    { at: 0.78, progress: 1, still: "window" },
  ],
  // Optional high-resolution overlay ONLY while the map is held open.
  // Set to null to use video throughout. Never cover later portrait/window
  // shots. The rectangle is relative to the clip, not the browser viewport.
  mapImage: {
    from: 0.28,
    to: 0.34,
    src: "media/placeholder-map.png",
    alt: "森林地图，一条小径经过树木与山丘。",
    width: 0.89,
    maxHeight: 0.89,
    minHeight: 0.46,
    verticalMarginPixels: 90,
  },
};
