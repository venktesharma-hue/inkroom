import type { ModelMessage, RecognizerMessage, ServerMessageResult } from "vosk-browser/dist/interfaces";
import type { TextLayer } from "./timedTitles";
import type { VideoClip } from "./videoProject";

const sampleRate = 16000;
type SpeechWord = ServerMessageResult["result"]["result"][number];

function waitForReply<T>(
  target: EventTarget,
  names: string[],
  signal: AbortSignal,
  send: () => void,
): Promise<T> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("The speech model took too long to respond. Try generating captions again."));
    }, 180000);
    function cleanup() {
      clearTimeout(timer);
      for (const event of names) target.removeEventListener(event, receive);
      target.removeEventListener("error", fail);
      signal.removeEventListener("abort", abort);
    }
    function receive(event: Event) {
      cleanup();
      resolve((event as CustomEvent<T>).detail);
    }
    function fail(event: Event) {
      cleanup();
      reject(new Error((event as CustomEvent<{ error: string }>).detail?.error || "Speech recognition failed."));
    }
    function abort() {
      cleanup();
      reject(signal.reason);
    }
    for (const event of names) target.addEventListener(event, receive);
    target.addEventListener("error", fail);
    signal.addEventListener("abort", abort, { once: true });
    try {
      send();
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

function makeLayers(words: SpeechWord[], clip: VideoClip): TextLayer[] {
  const layers: TextLayer[] = [];
  let phrase: SpeechWord[] = [];
  function finish() {
    if (!phrase.length) return;
    const start = Math.min(clip.end, clip.start + phrase[0].start);
    const end = Math.min(clip.end, clip.start + phrase[phrase.length - 1].end);
    if (end > start) {
      layers.push({
        id: crypto.randomUUID(), origin: "speech", start, end,
        text: phrase.map(({ word }) => word).join(" "),
        size: 5.5, color: "#ffffff", x: 50, y: 88,
      });
    }
    phrase = [];
  }
  for (const word of words) {
    if (!word.word || !Number.isFinite(word.start) || !Number.isFinite(word.end)) continue;
    const previous = phrase.at(-1);
    if (previous && (word.start - previous.end > 0.55 || phrase.length >= 7 || word.end - phrase[0].start > 3.5)) finish();
    phrase.push(word);
  }
  finish();
  return layers;
}

async function readClipAudio(clip: VideoClip, signal: AbortSignal) {
  const response = await fetch(clip.asset.url, { signal });
  if (!response.ok) throw new Error("The clip could not be opened for captions.");
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const context = new OfflineAudioContext(1, Math.max(1, Math.ceil((clip.end - clip.start) * sampleRate)), sampleRate);
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(bytes);
  } catch {
    throw new Error("This browser could not read the clip’s audio. Try an MP4 with AAC audio or a WebM with Opus audio.");
  }
  signal.throwIfAborted();
  const source = context.createBufferSource();
  source.buffer = decoded;
  source.connect(context.destination);
  source.start(0, clip.start, clip.end - clip.start);
  const mono = await context.startRendering();
  signal.throwIfAborted();
  return mono.getChannelData(0);
}

export async function transcribeClip(
  clip: VideoClip,
  signal: AbortSignal,
  onProgress: (message: string) => void,
): Promise<TextLayer[]> {
  signal.throwIfAborted();
  onProgress("Reading clip audio…");
  const samples = await readClipAudio(clip, signal);
  onProgress("Opening the English speech model…");
  const { Model } = await import("vosk-browser/dist/vosk.js");
  signal.throwIfAborted();
  const url = new URL(import.meta.env.BASE_URL + "speech/model.tar.gz", document.baseURI);
  const model = new Model(url.href, -1);
  try {
    const loaded = await waitForReply<ModelMessage>(model, ["load"], signal, () => {});
    if (loaded.event !== "load" || !loaded.result) throw new Error("The English speech model could not be opened.");
    const recognizer = new model.KaldiRecognizer(sampleRate);
    recognizer.setWords(true);
    const words: SpeechWord[] = [];
    // Acknowledge each block before sending the next to bound the worker's queue.
    for (let offset = 0; offset < samples.length; offset += sampleRate) {
      onProgress(`Transcribing English speech · ${Math.floor(100 * offset / samples.length)}%`);
      const reply = await waitForReply<RecognizerMessage>(recognizer, ["result", "partialresult"], signal, () => {
        recognizer.acceptWaveformFloat(samples.subarray(offset, offset + sampleRate), sampleRate);
      });
      if (reply.event === "result" && reply.result.result) words.push(...reply.result.result);
    }
    const final = await waitForReply<ServerMessageResult>(recognizer, ["result"], signal, () => recognizer.retrieveFinalResult());
    if (final.result.result) words.push(...final.result.result);
    return makeLayers(words, clip);
  } finally {
    // In 0.0.8 Model.terminate() assumes initialization succeeded. Stop the
    // actual worker on every exit, including cancellation during download.
    const worker = Reflect.get(model, "worker");
    if (worker instanceof Worker) worker.terminate();
    else model.terminate();
  }
}
