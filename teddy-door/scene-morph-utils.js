"use strict";

(() => {
  const smooth = (value, start, end) => {
    const u = Math.max(0, Math.min(1, (value - start) / (end - start)));
    return u * u * (3 - 2 * u);
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const rgb = value => value.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  const perceptual = CSS.supports("color", "oklab(.5 0 0)");
  function workingColor(rgb) {
    if (!perceptual) return rgb;
    const [r, g, b] = rgb.map(value => {
      const channel = value / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
    const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
    const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [
      .2104542553 * l + .793617785 * m - .0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
      .0259040371 * l + .7827717662 * m - .808675766 * s,
    ];
  }
  function blend(from, to, t) {
    const channels = from.map((value, index) => mix(value, to[index], t));
    return perceptual ? `oklab(${channels.join(" ")})` : `rgb(${channels.join(",")})`;
  }

  window.sceneMorph = { smooth, mix, rgb, workingColor, blend };
})();
