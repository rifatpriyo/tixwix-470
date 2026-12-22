import type { RoomKind } from "./layout";

/** Colours the 3D hall needs as plain values. The hall is dark in both themes,
    so `ink` and `accents` repeat the dark tokens of globals.css, and
    tests/unit/hall.test.ts checks that they still agree. */

export const ink = { chosen: "#35d0ac", onChosen: "#04211a", text: "#f0f5f1" };
export const accents: Record<RoomKind, string> = {
  concert: "#b79bff",
  cinema: "#f2b441",
  comedy: "#ff8e72",
  sports: "#74c5f5",
  auditorium: "#a8d672",
};
/** Seat cloth, one colour for each price category in turn. None is close to the
    green of a chosen seat. */
const cloth = [
  "#a33a46",
  "#4468ad",
  "#b98536",
  "#7b57b3",
  "#b05a89",
  "#c9c3b1",
  "#5f7a2c",
  "#7a4a2b",
];
export const clothFor = (categories: string[]) =>
  new Map(categories.map((id, index) => [id, cloth[index % cloth.length]]));
