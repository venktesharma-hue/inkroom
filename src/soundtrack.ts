export type Soundtrack = {
  name: string;
  buffer: AudioBuffer;
  start: number;
  volume: number;
  muted: boolean;
  peaks: number[];
};

function waveform(buffer: AudioBuffer) {
  const channel = buffer.getChannelData(0);
  const count = Math.min(256, channel.length);
  const step = channel.length / count;
  const stride = Math.max(1, Math.floor(step / 128));
  return Array.from({ length: count }, (_, i) => {
    let peak = 0;
    const end = Math.floor((i + 1) * step);
    for (let j = Math.floor(i * step); j < end; j += stride) {
      peak = Math.max(peak, Math.abs(channel[j]));
    }
    return peak;
  });
}

export async function readSoundtrack(file: File): Promise<Soundtrack> {
  const decoder = new OfflineAudioContext(2, 1, 44100);
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer());
  if (!Number.isFinite(buffer.duration) || buffer.duration <= 0) {
    throw new Error("The file contains no playable audio.");
  }
  return {
    name: file.name,
    buffer,
    start: 0,
    volume: 0.5,
    muted: false,
    peaks: waveform(buffer),
  };
}

/** Play the intersection of a timeline interval and a music track at normal speed. */
export function scheduleSoundtrack(
  context: BaseAudioContext,
  destination: AudioNode,
  track: Soundtrack | null,
  timelineStart: number,
  duration: number,
): () => void {
  if (!track || track.muted || track.volume <= 0) return () => {};
  const start = Math.max(timelineStart, track.start);
  const end = Math.min(
    timelineStart + duration,
    track.start + track.buffer.duration,
  );
  if (end <= start) return () => {};

  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = track.buffer;
  gain.gain.value = track.volume;
  source.connect(gain).connect(destination);
  const disconnect = () => {
    source.disconnect();
    gain.disconnect();
  };
  source.onended = disconnect;
  source.start(
    context.currentTime + start - timelineStart,
    start - track.start,
    end - start,
  );
  return () => {
    source.onended = null;
    source.stop();
    disconnect();
  };
}
