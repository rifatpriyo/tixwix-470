import type { Tone } from "@/lib/check-in";

/** Told apart without looking: a yes rises, a warning repeats, a no is low and
    long. Each note is [frequency, start, length] in hertz and seconds. */
const notes: Record<Tone, [number, number, number][]> = {
  pass: [
    [740, 0, 0.09],
    [1110, 0.1, 0.16],
  ],
  hold: [
    [520, 0, 0.14],
    [520, 0.22, 0.14],
  ],
  stop: [[190, 0, 0.5]],
  none: [
    [320, 0, 0.12],
    [260, 0.16, 0.12],
  ],
};
const buzz: Record<Tone, number[]> = {
  pass: [70],
  hold: [110, 90, 110],
  stop: [420],
  none: [60, 60, 60, 60, 60],
};
let audio: AudioContext | undefined;

/** Browsers only let a page make sound after a tap, so call this from one. */
export async function readySound() {
  try {
    audio ??= new AudioContext();
    await audio.resume();
  } catch {
    /* No sound here. The screen still says it. */
  }
}
export const canVibrate = () =>
  typeof navigator !== "undefined" && "vibrate" in navigator;

export function signal(
  tone: Tone,
  { sound, vibration }: { sound: boolean; vibration: boolean },
) {
  if (vibration && canVibrate()) navigator.vibrate(buzz[tone]);
  if (!sound || !audio || audio.state !== "running") return;
  const from = audio.currentTime + 0.01;
  for (const [frequency, start, length] of notes[tone]) {
    const voice = audio.createOscillator();
    const volume = audio.createGain();
    voice.type = tone === "stop" ? "sawtooth" : "sine";
    voice.frequency.value = frequency;
    // Eased at both ends, or every note starts and stops with a click.
    volume.gain.setValueAtTime(0, from + start);
    volume.gain.linearRampToValueAtTime(0.35, from + start + 0.015);
    volume.gain.setValueAtTime(0.35, from + start + length - 0.03);
    volume.gain.linearRampToValueAtTime(0, from + start + length);
    voice.connect(volume).connect(audio.destination);
    voice.start(from + start);
    voice.stop(from + start + length);
  }
}
