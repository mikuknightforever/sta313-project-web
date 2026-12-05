"use strict";

// A paused video with a latest-target-wins seek queue; no autoplay or WebGL.
window.StoryVideoPlayer = class StoryVideoPlayer {
  constructor(video, clip, { onProgress, onState, onSize }) {
    this.video = video;
    this.clip = clip;
    this.onProgress = onProgress;
    this.onState = onState;
    this.onSize = onSize;
    this.generation = 0;
    this.target = 0;
    this.raf = 0;
    this.frameCallback = null;
    this.timer = 0;
    this.active = false;
    this.busy = false;
    video.muted = true;
    video.playsInline = true;
  }

  cancelPending() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    clearTimeout(this.timer);
    if (this.frameCallback !== null) {
      this.video.cancelVideoFrameCallback?.(this.frameCallback);
      this.frameCallback = null;
    }
  }

  stop() {
    this.generation += 1;
    this.active = false;
    this.busy = false;
    this.ready = false;
    this.listeners?.abort();
    this.cancelPending();
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
  }

  load(media, progress = 0) {
    this.stop();
    const generation = this.generation;
    const video = this.video;
    this.active = true;
    this.target = this.clamp(progress);
    this.presentedTime = null;
    this.listeners = new AbortController();
    const listen = (event, callback) => video.addEventListener(event, () => {
      if (this.active && generation === this.generation) callback();
    }, { signal: this.listeners.signal });
    listen("loadedmetadata", () => {
      const frame = 1 / (this.clip.frameRate || 24);
      this.start = Math.max(0, this.clip.startSeconds || 0);
      this.end = Math.min(this.clip.endSeconds ?? video.duration - frame, video.duration - frame);
      if (!Number.isFinite(this.end) || this.end <= this.start) {
        this.fail();
        return;
      }
      this.ready = true;
      this.onSize(video.videoWidth, video.videoHeight);
      this.schedule();
    });
    listen("loadeddata", () => {
      clearTimeout(this.timer);
      this.schedule();
    });
    listen("canplay", () => this.schedule());
    listen("seeked", () => this.finishSeek(generation));
    listen("error", () => this.fail());
    video.poster = media.poster;
    video.preload = "auto";
    this.onState("loading");
    this.armTimeout(generation);
    video.src = media.src;
    video.load();
  }

  clamp(value) { return Math.max(0, Math.min(1, value)); }

  armTimeout(generation) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.active && generation === this.generation) this.fail();
    }, 15000);
  }

  fail() {
    if (!this.active) return;
    this.active = false;
    this.busy = false;
    this.cancelPending();
    this.video.pause();
    this.onState("error");
  }

  seek(progress) {
    this.target = this.clamp(progress);
    this.schedule();
  }

  schedule() {
    if (this.raf || !this.active || !this.ready || this.busy) return;
    const generation = this.generation;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (this.active && generation === this.generation) this.pump();
    });
  }

  report(time) {
    this.onProgress(this.clamp((time - this.start) / (this.end - this.start)));
    this.onState("ready");
  }

  pump() {
    const video = this.video;
    if (video.readyState < 2 || video.seeking) return;
    const time = this.start + this.target * (this.end - this.start);
    // Assigning an unchanged currentTime need not fire seeked. Only allow
    // timestamp rounding here: an 8ms dead zone can straddle a chapter cue,
    // leaving its requested focus unpresented and the reader waiting forever.
    if (Math.abs(video.currentTime - time) < 0.000001) {
      clearTimeout(this.timer);
      this.report(video.currentTime);
      return;
    }
    const generation = this.generation;
    this.busy = true;
    this.issuedTime = time;
    this.presentedTime = null;
    this.onState("seeking");
    this.armTimeout(generation);
    // Register BEFORE seeking; paused media can present before seeked fires.
    // rVFC is deliberately not the only way to release the seek queue.
    if (video.requestVideoFrameCallback) {
      this.frameCallback = video.requestVideoFrameCallback((_, metadata) => {
        if (!this.active || generation !== this.generation) return;
        this.frameCallback = null;
        if (Math.abs(metadata.mediaTime - time) <= 1.5 / (this.clip.frameRate || 24)) {
          this.presentedTime = metadata.mediaTime;
        }
      });
    }
    try { video.currentTime = time; } catch { this.fail(); }
  }

  finishSeek(generation) {
    // Decoding has completed even if the tab is hidden and RAF is suspended.
    clearTimeout(this.timer);
    if (!this.busy) { this.schedule(); return; }
    // Some servers deliver a complete MP4 but expose no seekable range.
    // Browsers can then finish every seek at zero. Fail once instead of
    // retrying forever and keeping the CPU busy without changing the image.
    if (Math.abs(this.video.currentTime - this.issuedTime) > 2 / (this.clip.frameRate || 24)) {
      this.fail();
      return;
    }
    // Give the compositor a frame without waiting indefinitely for rVFC.
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (!this.active || generation !== this.generation) return;
      clearTimeout(this.timer);
      if (this.frameCallback !== null) {
        this.video.cancelVideoFrameCallback?.(this.frameCallback);
        this.frameCallback = null;
      }
      this.busy = false;
      this.report(this.presentedTime ?? this.video.currentTime);
      // The target may have changed repeatedly while the decoder was busy.
      this.schedule();
    });
  }
};
