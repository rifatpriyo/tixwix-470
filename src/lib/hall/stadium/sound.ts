// Adapted from StadiView, https://github.com/thebuggeddev/football-stadium
// Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>
// PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
// The whole text is in LICENSE.md beside this file.

/** The murmur of a crowd, made in code. It begins with a click, because browsers
    allow no sound before one. */
export class CrowdSound {
  private context = new AudioContext();
  private volume = this.context.createGain();
  constructor() {
    const { context, volume } = this;
    const noise = context.createBuffer(
      1,
      context.sampleRate * 4,
      context.sampleRate,
    );
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    // Three bands of voices, each swelling at its own pace.
    for (const [pitch, share, pace] of [
      [380, 0.5, 0.11],
      [760, 0.4, 0.17],
      [1500, 0.12, 0.23],
    ]) {
      const source = context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      source.playbackRate.value = 0.8 + pace;
      const band = context.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = pitch;
      band.Q.value = 0.8;
      const level = context.createGain();
      level.gain.value = share;
      const swell = context.createOscillator();
      swell.frequency.value = pace;
      const depth = context.createGain();
      depth.gain.value = share * 0.35;
      swell.connect(depth).connect(level.gain);
      source.connect(band).connect(level).connect(volume);
      source.start();
      swell.start();
    }
    volume.gain.value = 0;
    volume.connect(context.destination);
  }
  /** Fades in or out. */
  play(on: boolean) {
    const { gain } = this.volume;
    const now = this.context.currentTime;
    if (on) void this.context.resume();
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(on ? 0.22 : 0, now, on ? 0.6 : 0.15);
  }
  dispose() {
    void this.context.close();
  }
}
