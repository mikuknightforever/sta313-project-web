"use strict";

// Markers follow the supplied Blender film, in seconds. The last decoded
// frame of this 15-second, 25-fps export is at 14.96 seconds.
(() => {
  const progress = seconds => seconds / (15 - 1 / 25);
  window.storyPlayback = {
    placeholder: false,
    scrollScreens: 5.4,
    portraitQuery: "(orientation: portrait)",
    media: {
      landscape: {
        src: "media/toronto-home-story.mp4",
        poster: "media/toronto-start.jpg",
        width: 1920,
        height: 1080,
        stills: {
          start: "media/toronto-start.jpg",
          room: "media/toronto-room.jpg",
          "map-approach": "media/toronto-map-approach.jpg",
          map: "media/toronto-map.jpg",
          "return-map": "media/toronto-return-map.jpg",
          "portrait-approach": "media/toronto-portrait-approach.jpg",
          portrait: "media/toronto-portrait.jpg",
          "return-portrait": "media/toronto-return-portrait.jpg",
          "window-approach": "media/toronto-window-approach.jpg",
          window: "media/toronto-window.jpg",
        },
      },
      // The supplied film is landscape; "Portrait" in its filename refers
      // to the family picture. Keep the full frame on phones as well.
      portrait: null,
    },
    clip: { startSeconds: 0, endSeconds: null, frameRate: 25 },
    timeline: {
      enter: progress(1),
      introFade: [progress(0.04), progress(0.72)],
      chapters: [
        { at: 0, id: "room", label: "Living room", hint: "Scroll to explore" },
        { at: progress(1), id: "map-approach", label: "Approaching map", hint: "Scroll toward the map" },
        { at: progress(2.16), id: "map", label: "Tabletop map", hint: "Scroll back to the room" },
        { at: progress(3.84), id: "return-map", label: "Back in room", hint: "Scroll to the portrait" },
        { at: progress(5.84), id: "portrait-approach", label: "Approaching portrait", hint: "Scroll to continue" },
        { at: progress(7.04), id: "portrait", label: "Family portrait", hint: "Scroll back to the room" },
        { at: progress(8.80), id: "return-portrait", label: "Back in room", hint: "Scroll toward the window" },
        { at: progress(10.96), id: "window-approach", label: "Approaching window", hint: "Scroll to continue" },
        { at: progress(12.72), id: "window", label: "Window", complete: true, completion: "At the window" },
      ],
    },
    // Reading order follows the room, while the question numbers stay intact.
    // Focus markers also match the corresponding reduced-motion stills.
    readers: [
      { id: "q2", scene: "map", focus: progress(3), rearmBefore: progress(1),
        title: "Q2 · Regional caseloads", src: "../q2-final/?embedded=1",
        rootSelector: ".page" },
      { id: "q1", scene: "portrait", focus: progress(7.8), rearmBefore: progress(5.84),
        title: "Q1 · Crisis and support", src: "../q1/?embedded=1",
        rootSelector: "#q1-report" },
      { id: "q3", scene: "window", focus: 1, rearmBefore: progress(10.96),
        title: "Q3 · Time on assistance", src: "../q3-final/?embedded=1",
        rootSelector: "#analysis" },
    ],
    // A frame taken from each real shot keeps reduced-motion and load-error
    // fallbacks consistent with the video and its chapter labels.
    staticSteps: [
      { at: 0, progress: 0, still: "start" },
      { at: progress(1), progress: progress(1.68), still: "map-approach" },
      { at: progress(2.16), progress: progress(3), still: "map" },
      { at: progress(3.84), progress: progress(5.4), still: "return-map" },
      { at: progress(5.84), progress: progress(6.4), still: "portrait-approach" },
      { at: progress(7.04), progress: progress(7.8), still: "portrait" },
      { at: progress(8.8), progress: progress(10.4), still: "return-portrait" },
      { at: progress(10.96), progress: progress(11.68), still: "window-approach" },
      { at: progress(12.72), progress: 1, still: "window" },
    ],
    // The map is already rendered with the correct perspective in the film.
    mapImage: null,
  };
})();
