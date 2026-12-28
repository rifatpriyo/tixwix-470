// Adapted from StadiView, https://github.com/thebuggeddev/football-stadium
// Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>
// PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
// The whole text is in LICENSE.md beside this file.

import { dice } from "./paint";
import { field } from "./bowl";

/** A simple passing game: 22 players and a ball. No goals and no score. Plain
    numbers, no three.js. */

export type Player = {
  x: number;
  z: number;
  /** The way they face, as a turn around the vertical axis. */
  turn: number;
  /** How far the legs swing now, from -1 to 1. */
  stride: number;
  team: 0 | 1;
  keeper: boolean;
  home: { x: number; z: number };
  pace: number;
  phase: number;
  effort: number;
};
const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

export class Match {
  readonly players: Player[] = [];
  readonly ball = { x: 0, y: 0.11, z: 0 };
  private random = dice(2026);
  private time = 0;
  private holder = 5;
  private receiver = 6;
  private flying = false;
  private clock = 0;
  private length = 1.2;
  private from = { x: 0, z: 0 };
  private to = { x: 0, z: 0 };
  private arc = 0.4;

  constructor() {
    for (const team of [0, 1] as const)
      for (let i = 0; i < 11; i++) {
        const side = team ? 1 : -1;
        const home = i
          ? {
              x: side * (7 + (1 + Math.floor((i - 1) / 3.4)) * 9.5),
              z: clamp((((i - 1) % 4) - 1.5) * 14, -28, 28),
            }
          : { x: side * 49.5, z: 0 };
        this.players.push({
          ...home,
          home,
          team,
          keeper: !i,
          turn: (-side * Math.PI) / 2,
          stride: 0,
          pace: 0.85 + this.random() * 0.35,
          phase: this.random() * Math.PI * 2,
          effort: 0,
        });
      }
    // A few seconds in, so that a picture that stands still shows a game too.
    for (let i = 0; i < 240; i++) this.step(1 / 30);
  }
  private pass() {
    const { random } = this;
    const { team } = this.players[this.holder];
    const ahead = team ? -1 : 1;
    let best = this.holder;
    let most = -Infinity;
    for (let tries = 0; tries < 5; tries++) {
      const next = team * 11 + 1 + Math.floor(random() * 10);
      if (next === this.holder) continue;
      const { x, z } = this.players[next];
      // Forwards for a while, and back again near the other goal.
      const value =
        -Math.abs(x - ahead * 18) + random() * 34 - Math.abs(z) * 0.1;
      if (value > most) [best, most] = [next, value];
    }
    if (best === this.holder)
      best = team * 11 + 1 + ((this.holder - team * 11) % 10);
    this.receiver = best;
    const { x, z } = this.players[best];
    this.from = { x: this.ball.x, z: this.ball.z };
    this.to = {
      x: clamp(x + ahead * random() * 6, 3 - field.x, field.x - 3),
      z: clamp(z + (random() - 0.5) * 5, 3 - field.z, field.z - 3),
    };
    this.arc = random() < 0.25 ? 2 + random() * 2 : 0.1 + random() * 0.4;
    this.length = clamp(
      Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z) / 16,
      0.4,
      2.6,
    );
    this.clock = 0;
    this.flying = true;
  }
  step(seconds: number) {
    this.time += seconds;
    this.clock += seconds;
    const { players, ball, time } = this;
    if (this.flying) {
      const t = Math.min(1, this.clock / this.length);
      ball.x = this.from.x + (this.to.x - this.from.x) * t;
      ball.z = this.from.z + (this.to.z - this.from.z) * t;
      ball.y = 0.11 + Math.sin(Math.PI * t) * this.arc;
      if (t === 1) {
        this.flying = false;
        this.holder = this.receiver;
        this.clock = 0;
        this.length = 0.5 + this.random() * 1.3;
      }
    } else {
      const { x, z, turn } = players[this.holder];
      const pull = Math.min(1, seconds * 8);
      ball.x += (x + Math.sin(turn) * 0.5 - ball.x) * pull;
      ball.z += (z + Math.cos(turn) * 0.5 - ball.z) * pull;
      ball.y = 0.11;
      if (this.clock >= this.length) this.pass();
    }
    const others = players[this.holder].team ? 0 : 11;
    let presser = -1;
    let least = Infinity;
    for (let i = others + 1; i < others + 11; i++) {
      const far = Math.hypot(players[i].x - ball.x, players[i].z - ball.z);
      if (far < least) [presser, least] = [i, far];
    }
    players.forEach((player, i) => {
      const { home, phase, pace } = player;
      let x: number;
      let z: number;
      let run = 0.85;
      if (i === this.holder && !this.flying) {
        x = clamp(player.x + (player.team ? -3 : 3), -48, 48);
        z = player.z;
        run = 0.7;
      } else if (this.flying && i === this.receiver) {
        ({ x, z } = this.to);
        run = 1.5;
      } else if (player.keeper) {
        x = home.x;
        z = clamp(ball.z * 0.32, -3.4, 3.4);
        run = 0.7;
      } else if (i === presser) {
        // Close, but nobody takes the ball.
        const far = Math.max(1.4, least);
        x = ball.x + ((player.x - ball.x) / far) * 1.4;
        z = ball.z + ((player.z - ball.z) / far) * 1.4;
        run = 1.35;
      } else {
        x =
          clamp(home.x + ball.x * 0.34, -48, 48) +
          Math.sin(time * pace * 0.5 + phase) * 2.4;
        z =
          clamp(home.z + ball.z * 0.24, -31, 31) +
          Math.cos(time * pace * 0.42 + phase) * 2;
      }
      const [dx, dz] = [x - player.x, z - player.z];
      const far = Math.hypot(dx, dz);
      const step = Math.min(far, run * 4.6 * seconds);
      if (far > 0.05) {
        player.x += (dx / far) * step;
        player.z += (dz / far) * step;
        const way = Math.atan2(dx, dz) - player.turn;
        player.turn +=
          Math.atan2(Math.sin(way), Math.cos(way)) * Math.min(1, seconds * 6);
      }
      const effort = clamp(step / Math.max(seconds, 1e-4) / 6, 0.04, 1);
      player.effort += (effort - player.effort) * Math.min(1, seconds * 5);
      player.stride = Math.sin(time * 10.5 * pace + phase) * player.effort;
    });
  }
}
