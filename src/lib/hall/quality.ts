/** Chooses how much the hall draws, from how long frames really take. */

export type Quality = "low" | "medium" | "high";
const levels: Quality[] = ["low", "medium", "high"];
const sample = 36;

export class Governor {
  private times: number[] = [];
  private best = 2;
  /** The screen's own frame time, learned from the quickest frames. */
  private screen = 1000 / 60;
  private smooth = 0;
  constructor(public level: Quality) {
    if (level === "low") this.best = 0;
  }
  /** Takes the time since the last frame of an unbroken movement, and answers
      with a new level when it is time to change. */
  add(milliseconds: number): Quality | null {
    // A longer gap is a pause or another tab, not a slow frame.
    if (milliseconds <= 0 || milliseconds > 250) return null;
    this.times.push(milliseconds);
    if (this.times.length < sample) return null;
    const sorted = this.times.sort((a, b) => a - b);
    const middle = sorted[sample >> 1];
    this.screen = Math.min(this.screen, Math.max(4, sorted[2]));
    this.times = [];
    const now = levels.indexOf(this.level);
    if (middle > Math.max(21, this.screen * 1.6)) {
      this.smooth = 0;
      // A level that was too slow is not tried again.
      this.best = Math.max(0, now - 1);
      return now ? (this.level = levels[now - 1]) : null;
    }
    this.smooth = middle < this.screen * 1.15 ? this.smooth + 1 : 0;
    if (this.smooth < 2 || now >= this.best) return null;
    this.smooth = 0;
    return (this.level = levels[now + 1]);
  }
  /** Forget a movement that has ended. */
  rest() {
    this.times = [];
  }
}
