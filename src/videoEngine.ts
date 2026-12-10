import {
  clipDuration,
  outputSize,
  projectDuration,
  type VideoAspect,
  type VideoAsset,
  type VideoClip,
} from "./videoProject";

function mediaEvent(
  video: HTMLVideoElement,
  name: string,
  signal?: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      video.removeEventListener(name, ready);
      video.removeEventListener("error", failed);
      signal?.removeEventListener("abort", cancelled);
      if (error) reject(error);
      else resolve();
    };
    const ready = () => finish();
    const failed = () =>
      finish(new Error("This video could not be decoded in this browser."));
    const cancelled = () =>
      finish(new DOMException("Export cancelled", "AbortError"));
    const timer = setTimeout(
      () => finish(new Error("Timed out while loading video.")),
      20000,
    );
    video.addEventListener(name, ready);
    video.addEventListener("error", failed);
    signal?.addEventListener("abort", cancelled, { once: true });
    if (signal?.aborted) cancelled();
  });
}
function newPlayer() {
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  return video;
}
function releasePlayer(video: HTMLVideoElement) {
  video.pause();
  video.removeAttribute("src");
  video.load();
}
export async function readVideoAsset(file: File): Promise<VideoAsset> {
  const url = URL.createObjectURL(file);
  const video = newPlayer();
  try {
    const loaded = mediaEvent(video, "loadedmetadata");
    video.src = url;
    await loaded;
    if (!Number.isFinite(video.duration)) {
      const sought = mediaEvent(video, "seeked");
      video.currentTime = 1e9;
      await sought;
    }
    const duration = Number.isFinite(video.duration)
      ? video.duration
      : video.currentTime;
    if (
      !video.videoWidth ||
      !video.videoHeight ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      duration >= 1e9
    )
      throw Error(
        "Choose a video with a playable picture and a finite duration.",
      );
    const posterReady = mediaEvent(video, "seeked");
    video.currentTime = Math.min(duration / 2, 0.25);
    await posterReady;
    const poster = document.createElement("canvas");
    poster.width = 128;
    poster.height = 64;
    const posterScale = Math.max(
      poster.width / video.videoWidth,
      poster.height / video.videoHeight,
    );
    const posterWidth = video.videoWidth * posterScale,
      posterHeight = video.videoHeight * posterScale;
    poster
      .getContext("2d")
      ?.drawImage(
        video,
        (poster.width - posterWidth) / 2,
        (poster.height - posterHeight) / 2,
        posterWidth,
        posterHeight,
      );
    return {
      url,
      name: file.name,
      duration,
      width: video.videoWidth,
      height: video.videoHeight,
      thumbnail: poster.toDataURL("image/jpeg", 0.72),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  } finally {
    releasePlayer(video);
  }
}

export function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  clip: VideoClip,
) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "#090b09";
  ctx.fillRect(0, 0, width, height);
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
  const w = video.videoWidth * scale,
    h = video.videoHeight * scale;
  ctx.save();
  const filtered = clip.brightness !== 1 || clip.saturation !== 1;
  const canvasFilters = typeof ctx.filter === "string";
  if (filtered && canvasFilters)
    ctx.filter = `brightness(${clip.brightness}) saturate(${clip.saturation})`;
  ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
  ctx.restore();
  if (filtered && !canvasFilters) {
    const left = Math.floor((width - w) / 2),
      top = Math.floor((height - h) / 2);
    const frame = ctx.getImageData(
      left,
      top,
      Math.max(1, Math.ceil(w)),
      Math.max(1, Math.ceil(h)),
    );
    const pixels = frame.data;
    for (let p = 0; p < pixels.length; p += 4) {
      const light =
        0.213 * pixels[p] + 0.715 * pixels[p + 1] + 0.072 * pixels[p + 2];
      for (let c = 0; c < 3; c++)
        pixels[p + c] =
          (light + (pixels[p + c] - light) * clip.saturation) * clip.brightness;
    }
    ctx.putImageData(frame, left, top);
  }
  const caption = clip.caption.trim();
  if (caption) {
    const fontSize = Math.max(8, Math.round(Math.min(width, height) * 0.066));
    ctx.save();
    ctx.font = `600 ${fontSize}px sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const maxWidth = width * 0.86,
      padding = fontSize * 0.4;
    const textWidth = Math.min(maxWidth, ctx.measureText(caption).width);
    const y = height - fontSize * 1.25;
    ctx.fillStyle = "rgba(10,13,10,.78)";
    ctx.fillRect(
      (width - textWidth) / 2 - padding,
      y - fontSize * 0.73,
      textWidth + padding * 2,
      fontSize * 1.46,
    );
    ctx.fillStyle = "white";
    ctx.fillText(caption, width / 2, y, maxWidth);
    ctx.restore();
  }
}
export function videoExportFormat() {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof HTMLCanvasElement.prototype.captureStream !== "function" ||
    typeof AudioContext === "undefined"
  )
    return;
  const mimeType = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/mp4",
    "video/webm",
  ].find((type) => MediaRecorder.isTypeSupported(type));
  if (mimeType)
    return {
      mimeType,
      extension: mimeType.startsWith("video/mp4") ? "mp4" : "webm",
    };
}
function playSegment(
  video: HTMLVideoElement,
  clip: VideoClip,
  signal: AbortSignal,
  frame: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    let raf = 0;
    let lastTime = video.currentTime,
      lastFrame = performance.now();
    function finish(error?: Error) {
      cancelAnimationFrame(raf);
      video.pause();
      signal.removeEventListener("abort", cancel);
      video.removeEventListener("ended", ended);
      video.removeEventListener("error", fail);
      error ? reject(error) : resolve();
    }
    const cancel = () =>
      finish(new DOMException("Export cancelled", "AbortError"));
    const ended = () => finish();
    const fail = () =>
      finish(new Error("Unable to play an imported clip during export."));
    const update = () => {
      if (video.currentTime >= clip.end || video.ended) {
        finish();
        return;
      }
      if (video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        lastFrame = performance.now();
      }
      if (performance.now() - lastFrame > 15000) {
        finish(
          new Error("Playback stalled. Keep the editor tab visible and retry."),
        );
        return;
      }
      try {
        frame();
      } catch (e) {
        finish(e instanceof Error ? e : new Error(String(e)));
        return;
      }
      raf = requestAnimationFrame(update);
    };
    signal.addEventListener("abort", cancel, { once: true });
    video.addEventListener("ended", ended, { once: true });
    video.addEventListener("error", fail, { once: true });
    if (signal.aborted) {
      cancel();
      return;
    }
    video
      .play()
      .then(() => {
        if (!signal.aborted) update();
      })
      .catch(fail);
  });
}
export async function exportVideo(
  clips: VideoClip[],
  aspect: VideoAspect,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) {
  const format = videoExportFormat();
  if (!format || !clips.length)
    throw Error(
      "Video export requires clips and a browser with media recording support.",
    );
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  Object.assign(canvas, outputSize(clips[0].asset, aspect));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Unable to allocate a video canvas.");
  const audio = new AudioContext();
  const video = newPlayer();
  const dest = audio.createMediaStreamDestination();
  const gain = audio.createGain();
  audio.createMediaElementSource(video).connect(gain).connect(dest);
  const stream = canvas.captureStream(30);
  for (const track of dest.stream.getAudioTracks()) stream.addTrack(track);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  let recorder: MediaRecorder | undefined;
  try {
    await audio.resume();
    recorder = new MediaRecorder(stream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: Math.max(
        2000000,
        Math.min(20000000, canvas.width * canvas.height * 6),
      ),
    });
    const chunks: BlobPart[] = [];
    const stopped = new Promise<void>((resolve) =>
      recorder!.addEventListener("stop", () => resolve(), { once: true }),
    );
    let recorderError = false;
    recorder.addEventListener("error", () => {
      recorderError = true;
      controller.abort();
    });
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    const total = projectDuration(clips);
    let elapsed = 0;
    for (const clip of clips) {
      controller.signal.throwIfAborted();
      if (video.getAttribute("src") !== clip.asset.url) {
        const ready = mediaEvent(video, "loadeddata", controller.signal);
        video.src = clip.asset.url;
        await ready;
      }
      if (Math.abs(video.currentTime - clip.start) > 0.0001) {
        const seek = mediaEvent(video, "seeked", controller.signal);
        video.currentTime = clip.start;
        await seek;
      }
      video.playbackRate = clip.speed;
      gain.gain.value = clip.volume;
      drawVideoFrame(ctx, video, clip);
      if (recorder.state === "inactive") recorder.start(250);
      else recorder.resume();
      await playSegment(video, clip, controller.signal, () => {
        drawVideoFrame(ctx, video, clip);
        onProgress(
          Math.min(
            0.999,
            (elapsed +
              Math.max(0, video.currentTime - clip.start) / clip.speed) /
              total,
          ),
        );
      }).catch((e) => {
        if (recorderError)
          throw Error("The browser encoder stopped during export.");
        throw e;
      });
      elapsed += clipDuration(clip);
      if (recorder.state === "recording") recorder.pause();
    }
    recorder.stop();
    await stopped;
    signal.throwIfAborted();
    if (!chunks.length) throw Error("The encoder returned an empty video.");
    onProgress(1);
    return new Blob(chunks, { type: format.mimeType });
  } finally {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    signal.removeEventListener("abort", abort);
    controller.abort();
    stream.getTracks().forEach((track) => track.stop());
    releasePlayer(video);
    await audio.close();
  }
}
