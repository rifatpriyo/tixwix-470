# The stadium

A sports event shows its hall as a football stadium at night. The seats, prices and availability in it are the event's own. Everything else in it is scenery. It is an illustration, not a measured venue. The value in the database is still `sports`, and no migration was needed.

![The whole stadium from above, with four stands for sale](images/stadium.png)

![The stand East A, with the card of the chosen seat](images/stadium-stand.png)

![The view from that seat](images/stadium-seat.png)

To look at it, run `npm run dev` and open `/lab/hall-sports?size=stands`, or `small`, `theatre` and `full`. `/lab/event-stadium` is the whole event page. `npm run demo:local` has it too: the event "Winter Shield" sells seats on two sides.

## How sections get their place

Sections that stand beside each other are one stand. The code calls it a band (`src/lib/arrangement.ts`). In the other rooms the bands stand behind each other. Here each one gets a side of its own:

| Band on the floor | Its place                         |
| ----------------- | --------------------------------- |
| First             | The middle of one long side       |
| Second            | The middle of the other long side |
| Third and fourth  | The two ends                      |
| Fifth to eighth   | The corners                       |

Balcony bands take the same places in the middle tier. So "West A" with "West B" beside it, and then "East A" with "East B" beside it, face each other across the pitch.

- **The shape.** The pitch is 105 by 68 m. Around it is a rectangle with round corners. The first row is 10 m from the lines beside the pitch, and never nearer than 4 m.
- **The size.** The lower tier has 18 rows and the middle one 12. A tier gets more rows if one of our stands is deeper, up to 26 below. If a stand is wider than about an eighth of the bowl, the bowl grows.
- **The view.** The floor of each row is worked out from the row in front of it, so that everybody sees the nearest line of the pitch over the heads there.
- **The flat map and the search for the best seats** use the same places. On the map, every stand has its own line "Pitch" in front of it. The best seats are the ones closest to the middle of a stand, and to its middle rows.
- **Distances** such as "About 21 m from the pitch, near the halfway line" are measured to the nearest line of the pitch.

This is all in `bowl.ts` and `cameras.ts`, which use no three.js and have unit tests.

## What is scenery

We sell at most 600 seats. The other 40,000 or so belong to no event: they are grey-blue, a crowd sits in many of them, and a click on them does nothing. The key says "Other stands: not sold here". The players, the ball, the LED boards and the sound are scenery too. There is no score, no team and no sponsor. The boards show "TixWix" and the event's title, and the big screens show its poster.

Our own blocks have the colour of their price, a lit edge and their name. A person sits in a seat that is taken. This follows the availability without building the stadium again.

Things move only at medium and high quality, while the stadium is on the screen, and at most 30 times a second. With reduced motion, data saver or low quality everything stands still, and nothing is drawn until something changes. The sound is off until somebody presses "Sound on".

## What comes from StadiView

`src/lib/hall/stadium` is adapted from [StadiView](https://github.com/thebuggeddev/football-stadium), Copyright 2026 thebuggeddev. **That folder has the [PolyForm Noncommercial License 1.0.0](../src/lib/hall/stadium/LICENSE.md) and is for noncommercial use only.** A real ticket business needs a commercial licence from its author, or has to replace the folder.

- **Taken from it:** three tiers with a roof ring, trusses, floodlights and light beams, the facade with lit windows, how the seats, crowd, players, boards and goals are built, the flight to a seat, the picture of its view, and how the sound of the crowd is made.
- **Changed:** it is TypeScript for three.js 0.187, and its shapes are merged. The bowl is a rectangle with round corners, because the ellipse puts about 300 seats on the corners of the pitch.
- **Not copied:** its name, logo, support button, flags, teams, prices, scores and cards.

The engine, our seats, the selection, the keyboard, the quality levels and what happens without WebGL are TixWix's own.

## Speed

Measured on 28 December 2026 with `npm run lab:hall -- sports`, on an AMD Radeon(TM) Graphics, the graphics part of a Ryzen 7 5700G, in Chromium on Windows 11. The largest of the four lab sizes counts.

| Quality | Draw calls | Triangles | Time between frames | Work of the graphics card |
| ------- | ---------- | --------- | ------------------- | ------------------------- |
| Low     | 27         | 253,060   | 16.7 ms             | 1.6 ms                    |
| Medium  | 28         | 839,458   | 16.7 ms             | 3.3 ms                    |
| High    | 32         | 990,666   | 16.7 ms             | 6.9 ms                    |

16.7 ms is the 60 pictures a second of the screen, so it is a limit of the screen and not of the stadium. The slowest 5% of the frames took 16.8 ms. The limits are 60 draw calls, 1 million triangles at high quality and 300,000 at low. StadiView made 444 draw calls and 2.6 million triangles on the same computer.

The hall's code grew by 22 KB compressed. The engine is downloaded only when a visitor opens the 3D view. The host's editor and the page where an administrator reviews an event also load the small flat plan of the stadium.

## What was not tested

- **Real phones and tablets.** Phone sizes were tried in Chromium on a computer, not on a phone's own graphics or with real fingers.
- **Other graphics cards, and Safari and Firefox.**
- **The sound by ear.** It was measured that there is sound after "Sound on" and silence after "Sound off", but nobody has judged how it sounds.
- **Screen readers.** The page was checked by keyboard and with automatic accessibility scans.
- **The hosted site with its real events.** The booking was tried with `npm run demo:local`, which has no Supabase.
