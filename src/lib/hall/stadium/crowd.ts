// Adapted from StadiView, https://github.com/thebuggeddev/football-stadium
// Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>
// PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
// The whole text is in LICENSE.md beside this file.

import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { pitch, rowDepth } from "@/lib/arrangement";
import type { Bin } from "../kit";
import { ringAt, sceneryRuns, type Bowl } from "./bowl";
import { quiet } from "./build";
import { dice, seatRowTexture } from "./paint";

/** Thousands of seats and people: one simple shape for each, drawn many times. */

type Part = { points: number[][]; faces: number[][]; part: number };
/** Shapes with flat faces. `part` says what a face is made of. */
function flat(parts: Part[]) {
  const position: number[] = [];
  const normal: number[] = [];
  const kind: number[] = [];
  const index: number[] = [];
  for (const { points, faces, part } of parts)
    for (const face of faces) {
      const [a, b, c] = face.map((i) => new THREE.Vector3(...points[i]));
      const out = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const from = position.length / 3;
      for (const i of face) {
        position.push(...points[i]);
        normal.push(...out.toArray());
        kind.push(part);
      }
      index.push(from, from + 1, from + 2, from, from + 2, from + 3);
    }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  shape.setAttribute("part", new THREE.Float32BufferAttribute(kind, 1));
  shape.setIndex(index);
  return shape;
}
/** A back and a cushion: 10 triangles. People look towards -z. */
function seatShape() {
  const [w, low, high] = [0.23, 0.42, 0.88];
  return flat([
    {
      part: 0,
      points: [
        [-w, low, 0.18],
        [w, low, 0.18],
        [w, high, 0.28],
        [-w, high, 0.28],
        [w, 0.12, 0.32],
        [-w, 0.12, 0.32],
        [w, high, 0.34],
        [-w, high, 0.34],
        [-w, low, -0.24],
        [w, low, -0.24],
        [w, 0.3, -0.22],
        [-w, 0.3, -0.22],
      ],
      faces: [
        [1, 0, 3, 2],
        [5, 4, 6, 7],
        [2, 3, 7, 6],
        [9, 8, 0, 1],
        [10, 11, 8, 9],
      ],
    },
  ]);
}
/** Somebody who sits there: 34 triangles, of which the head has 20. Close to
    the camera they get a rounder head, arms and knees. */
export function personShape(fine = false) {
  const [hip, chest, low, high] = [0.17, 0.225, 0.42, 1.0];
  const block = (
    [x0, y0, z0]: number[],
    [x1, y1, z1]: number[],
    part: number,
  ): Part => ({
    part,
    points: [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    faces: [
      [1, 0, 3, 2],
      [4, 5, 6, 7],
      [5, 1, 2, 6],
      [0, 4, 7, 3],
      [3, 7, 6, 2],
    ],
  });
  const more = [-1, 1].flatMap((side) => {
    const [a, b] = side < 0 ? [-0.17, -0.02] : [0.02, 0.17];
    const [c, d] = side < 0 ? [-0.29, -0.2] : [0.2, 0.29];
    return [
      block([a, 0.4, -0.4], [b, 0.56, 0.1], 3),
      block([a + 0.02, 0.02, -0.38], [b - 0.02, 0.42, -0.26], 3),
      block([c, 0.62, 0.06], [d, 0.93, 0.19], 0),
      block([c, 0.56, -0.2], [d, 0.65, 0.16], 1),
    ];
  });
  const body = flat([
    ...(fine ? more : []),
    {
      part: 0,
      points: [
        [-hip, low, 0],
        [hip, low, 0],
        [chest, high, 0.05],
        [-chest, high, 0.05],
        [-hip, low, 0.24],
        [hip, low, 0.24],
        [chest * 0.9, high - 0.02, 0.24],
        [-chest * 0.9, high - 0.02, 0.24],
      ],
      faces: [
        [1, 0, 3, 2],
        [4, 5, 6, 7],
        [5, 1, 2, 6],
        [0, 4, 7, 3],
        [2, 3, 7, 6],
      ],
    },
    ...(fine
      ? []
      : [
          {
            part: 3,
            points: [
              [-0.18, 0.56, -0.4],
              [0.18, 0.56, -0.4],
              [0.18, 0.56, 0.06],
              [-0.18, 0.56, 0.06],
              [0.17, 0.06, -0.38],
              [-0.17, 0.06, -0.38],
            ],
            faces: [
              [1, 0, 3, 2],
              [4, 5, 0, 1],
            ],
          },
        ]),
  ]);
  const ball = fine
    ? new THREE.SphereGeometry(0.125, 10, 7)
    : new THREE.IcosahedronGeometry(0.125, 0);
  ball.deleteAttribute("uv");
  ball.deleteAttribute("normal");
  const head = mergeVertices(ball);
  ball.dispose();
  const points = head.getAttribute("position");
  const all = {
    position: [...body.getAttribute("position").array],
    normal: [...body.getAttribute("normal").array],
    part: [...body.getAttribute("part").array],
    index: [...body.index!.array],
  };
  const from = all.position.length / 3;
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
    all.position.push(x, y * 1.15 + 1.15, z + 0.12);
    all.normal.push(x / 0.125, y / 0.125, z / 0.125);
    // Hair on top and behind.
    all.part.push(y > 0.05 || (z > 0.02 && y > -0.08) ? 2 : 1);
  }
  all.index.push(...[...head.index!.array].map((i) => i + from));
  head.dispose();
  body.dispose();
  const shape = new THREE.BufferGeometry();
  const put = (name: string, list: number[], size: number) =>
    shape.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  put("position", all.position, 3);
  put("normal", all.normal, 3);
  put("part", all.part, 1);
  shape.setIndex(all.index);
  return shape;
}

/** Cloth is the colour of each one, and skin, hair and trousers differ a little.
    `time` moves them. */
export function personMaterial(time: { value: number }) {
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float part;\nuniform float time;",
      )
      .replace(
        "#include <color_vertex>",
        `#include <color_vertex>
        vec2 where = instanceMatrix[3].xz;
        float luck = fract(sin(dot(where, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 skin = mix(vec3(0.17, 0.08, 0.045), vec3(0.74, 0.45, 0.31), luck);
        vec3 hair = mix(vec3(0.02, 0.016, 0.014), vec3(0.16, 0.09, 0.05), fract(luck * 7.0));
        vec3 legs = mix(vec3(0.012, 0.016, 0.035), vec3(0.07, 0.075, 0.09), fract(luck * 13.0));
        if (part > 2.5) vColor.rgb = legs;
        else if (part > 1.5) vColor.rgb = hair;
        else if (part > 0.5) vColor.rgb = skin;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float beat = where.x * 1.7 + where.y * 2.3;
        float loose = smoothstep(0.45, 1.2, position.y);
        transformed.x += sin(time * 1.7 + beat) * 0.035 * loose;
        transformed.z += cos(time * 1.25 + beat) * 0.022 * loose;`,
      );
  };
  return material;
}
const clothes = [
  "#2d3b63",
  "#30343f",
  "#a8a69e",
  "#5d6780",
  "#7d2f33",
  "#40678a",
  "#8f7436",
  "#2d4a2a",
  "#4a3164",
  "#33405f",
].map((one) => new THREE.Color(one));
/** What somebody wears. */
export function dressed(color: THREE.Color, random: () => number) {
  return color
    .copy(clothes[Math.floor(random() * clothes.length)])
    .offsetHSL(0, 0, (random() - 0.5) * 0.06);
}

const seatCost = 10;
const personCost = 34;
/** The most that the other stands may cost, whatever the size of the bowl. */
const most = 800_000;

/** The seats and people in the stands that are not sold here. */
export class Scenery {
  readonly group = new THREE.Group();
  private seats: THREE.InstancedMesh;
  private people: THREE.InstancedMesh;
  private ribbons: THREE.Mesh;
  private places = 0;
  private crowd = 0;

  constructor(
    bin: Bin,
    bowl: Bowl,
    strips: THREE.BufferGeometry,
    time: { value: number },
  ) {
    const random = dice(20260717);
    const [taken, empty]: [number[][], number[][]] = [[], []];
    const color = new THREE.Color();
    bowl.tiers.forEach((tier, index) =>
      tier.heights.forEach((y, row) => {
        const offset = tier.start + row * rowDepth;
        for (const run of sceneryRuns(bowl, index as 0 | 1 | 2, row)) {
          const base = quiet(index, run.block);
          for (let seat = 0; seat < run.n; seat++) {
            const place = ringAt(bowl, offset, run.from + (seat + 0.5) * pitch);
            color.copy(base).offsetHSL(0, 0, (random() - 0.5) * 0.035);
            const list = random() < 0.42 ? taken : empty;
            list.push([
              ...[place.x, y, place.z, place.turn],
              ...[color.r, color.g, color.b],
            ]);
          }
        }
      }),
    );
    // Any first part of the list is spread over the whole stadium.
    for (let i = taken.length - 1; i > 0; i--) {
      const other = Math.floor(random() * (i + 1));
      [taken[i], taken[other]] = [taken[other], taken[i]];
    }
    this.places = taken.length + empty.length;
    this.crowd = taken.length;
    // Somebody who is not drawn leaves a seat, so their seats come last here,
    // the last person first.
    const all = [...empty, ...taken.toReversed()];
    this.seats = new THREE.InstancedMesh(
      bin.add(seatShape()),
      bin.add(new THREE.MeshLambertMaterial()),
      all.length,
    );
    const colors = new Float32Array(all.length * 3);
    const put = (
      matrices: ArrayLike<number> & { set(list: number[], at: number): void },
      at: number,
      [x, y, z, turn]: number[],
      size = 1,
    ) => {
      const [sin, cos] = [Math.sin(turn) * size, Math.cos(turn) * size];
      matrices.set(
        [cos, 0, -sin, 0, 0, size, 0, 0, sin, 0, cos, 0, x, y, z, 1],
        at * 16,
      );
    };
    const seated = this.seats.instanceMatrix.array as Float32Array;
    all.forEach((place, i) => {
      put(seated, i, place);
      colors.set([place[4], place[5], place[6]], i * 3);
    });
    this.seats.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);

    this.people = new THREE.InstancedMesh(
      bin.add(personShape()),
      bin.add(personMaterial(time)),
      taken.length,
    );
    const dress = new Float32Array(taken.length * 3);
    const there = this.people.instanceMatrix.array as Float32Array;
    taken.forEach((place, i) => {
      put(
        there,
        i,
        [place[0], place[1], place[2], place[3] + (random() - 0.5) * 0.5],
        0.93 + random() * 0.12,
      );
      dressed(color, random).toArray(dress, i * 3);
    });
    this.people.instanceColor = new THREE.InstancedBufferAttribute(dress, 3);

    this.ribbons = new THREE.Mesh(
      bin.add(strips),
      bin.add(
        new THREE.MeshLambertMaterial({
          vertexColors: true,
          map: bin.add(seatRowTexture()),
          side: THREE.DoubleSide,
        }),
      ),
    );
    for (const mesh of [this.seats, this.people, this.ribbons]) {
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }
    bin.add(this.seats);
    bin.add(this.people);
  }
  /** `share` of the crowd, and whether every seat has a shape of its own. */
  draw(share: number, shaped: boolean, limit = Infinity) {
    const people = Math.min(limit, Math.floor(this.crowd * share));
    const seats = this.places - people;
    const own = shaped && people * personCost + seats * seatCost <= most;
    this.people.count = people;
    this.seats.count = seats;
    this.seats.visible = own;
    this.ribbons.visible = !own;
  }
}
