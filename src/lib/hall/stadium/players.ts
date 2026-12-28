// Adapted from StadiView, https://github.com/thebuggeddev/football-stadium
// Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>
// PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
// The whole text is in LICENSE.md beside this file.

import * as THREE from "three";
import type { Bin } from "../kit";
import type { Match } from "./match";
import { playerShadow } from "./paint";

/** The players and the ball. One shape for everybody: the legs and arms swing in
    the shader, so the whole game is three draw calls. */

/** What a part is made of: shirt, shorts, skin, or hair and boots. */
const [shirt, shorts, skin, dark] = [0, 1, 2, 3];

function playerShape() {
  const position: number[] = [];
  const normal: number[] = [];
  /** What it is, the height it turns around, and which way it swings. */
  const limb: number[] = [];
  const add = (
    shape: THREE.BufferGeometry,
    [x, y, z]: [number, number, number],
    part: number,
    joint = 0,
    swing = 0,
  ) => {
    const flat = shape.index ? shape.toNonIndexed() : shape;
    flat.translate(x, y, z);
    position.push(...flat.getAttribute("position").array);
    normal.push(...flat.getAttribute("normal").array);
    for (let i = 0; i < flat.getAttribute("position").count; i++)
      limb.push(part, joint, swing);
    flat.dispose();
    if (flat !== shape) shape.dispose();
  };
  const tube = (top: number, low: number, tall: number, sides = 6) =>
    new THREE.CylinderGeometry(top, low, tall, sides, 1);
  for (const side of [-1, 1]) {
    const x = side * 0.11;
    add(tube(0.1, 0.085, 0.34), [x, 0.8, 0], shorts, 0.97, side);
    add(tube(0.075, 0.06, 0.26), [x, 0.51, 0], skin, 0.97, side);
    add(tube(0.065, 0.045, 0.32), [x, 0.23, 0], shirt, 0.97, side);
    add(
      new THREE.BoxGeometry(0.1, 0.08, 0.25),
      [x, 0.04, 0.05],
      dark,
      0.97,
      side,
    );
    const arm = side * 0.27;
    add(tube(0.065, 0.055, 0.28, 5), [arm, 1.38, 0], shirt, 1.5, -side * 0.9);
    add(tube(0.045, 0.036, 0.3, 5), [arm, 1.1, 0], skin, 1.5, -side * 0.9);
  }
  add(tube(0.19, 0.2, 0.18, 8), [0, 0.95, 0], shorts);
  const chest = tube(0.235, 0.175, 0.54, 8);
  chest.scale(1, 1, 0.7);
  add(chest, [0, 1.29, 0], shirt);
  add(tube(0.06, 0.07, 0.1), [0, 1.59, 0], skin);
  add(new THREE.SphereGeometry(0.125, 8, 6), [0, 1.72, 0], skin);
  add(
    new THREE.SphereGeometry(0.133, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2.1),
    [0, 1.735, -0.012],
    dark,
  );
  const shape = new THREE.BufferGeometry();
  const put = (name: string, list: number[]) =>
    shape.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
  put("position", position);
  put("normal", normal);
  put("limb", limb);
  return shape;
}

/** Shirts and shorts of the two sides and their keepers: plain, no real team. */
const kits = [
  ["#ff7a59", "#fff4ea"],
  ["#e8eef7", "#24407c"],
  ["#ffd34d", "#2b2b30"],
  ["#7be0b0", "#1d3b34"],
].map((pair) => pair.map((one) => new THREE.Color(one)));

export class Players {
  readonly group = new THREE.Group();
  private bodies: THREE.InstancedMesh;
  private shades: THREE.InstancedMesh;
  private ball: THREE.Mesh;
  private strides: THREE.InstancedBufferAttribute;

  constructor(
    bin: Bin,
    private match: Match,
  ) {
    const { players } = match;
    const count = players.length;
    const shape = bin.add(playerShape());
    this.strides = new THREE.InstancedBufferAttribute(
      new Float32Array(count),
      1,
    );
    this.strides.setUsage(THREE.DynamicDrawUsage);
    shape.setAttribute("stride", this.strides);
    const kit = players.map(
      ({ team, keeper }) => kits[(keeper ? 2 : 0) + team],
    );
    shape.setAttribute(
      "bottom",
      new THREE.InstancedBufferAttribute(
        Float32Array.from(kit.flatMap(([, low]) => low.toArray())),
        3,
      ),
    );
    const material = bin.add(new THREE.MeshLambertMaterial());
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          attribute vec3 limb;
          attribute vec3 bottom;
          attribute float stride;
          mat2 swung(float angle) {
            return mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
          }`,
        )
        .replace(
          "#include <color_vertex>",
          `#include <color_vertex>
          float luck = fract(float(gl_InstanceID) * 0.618);
          if (limb.x > 2.5) vColor.rgb = vec3(0.014, 0.011, 0.01);
          else if (limb.x > 1.5) vColor.rgb = mix(vec3(0.12, 0.055, 0.03), vec3(0.62, 0.36, 0.24), luck);
          else if (limb.x > 0.5) vColor.rgb = bottom;`,
        )
        .replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>
          mat2 swing = swung(limb.z * stride * 0.85);
          objectNormal.yz = swing * objectNormal.yz;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          if (limb.z != 0.0) {
            transformed.y -= limb.y;
            transformed.yz = swing * transformed.yz;
            transformed.y += limb.y;
          }`,
        );
    };
    this.bodies = new THREE.InstancedMesh(shape, material, count);
    kit.forEach(([top], i) => this.bodies.setColorAt(i, top));
    const flat = bin.add(new THREE.PlaneGeometry(3.4, 3.4));
    flat.rotateX(-Math.PI / 2);
    const shade = bin.add(playerShadow());
    this.shades = new THREE.InstancedMesh(
      flat,
      bin.add(
        new THREE.MeshBasicMaterial({
          color: "#000000",
          alphaMap: shade,
          map: shade,
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
        }),
      ),
      count + 1,
    );
    this.shades.renderOrder = 1;
    this.ball = new THREE.Mesh(
      bin.add(new THREE.SphereGeometry(0.13, 12, 8)),
      bin.add(
        new THREE.MeshLambertMaterial({
          color: "#ffffff",
          emissive: "#8a93a5",
        }),
      ),
    );
    for (const mesh of [this.bodies, this.shades, this.ball]) {
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    bin.add(this.bodies);
    bin.add(this.shades);
    this.place();
  }
  place() {
    const { players, ball } = this.match;
    players.forEach(({ x, z, turn, stride, effort }, i) => {
      matrix
        .makeRotationY(turn)
        .setPosition(x, Math.abs(stride) * 0.05 * effort, z);
      this.bodies.setMatrixAt(i, matrix);
      this.shades.setMatrixAt(i, matrix.makeTranslation(x, 0.03, z));
      this.strides.setX(i, stride);
    });
    this.ball.position.set(ball.x, ball.y + 0.02, ball.z);
    const small = 0.18 / (1 + ball.y);
    matrix.makeScale(small, 1, small).setPosition(ball.x, 0.034, ball.z);
    this.shades.setMatrixAt(players.length, matrix);
    this.strides.needsUpdate = true;
    this.bodies.instanceMatrix.needsUpdate = true;
    this.shades.instanceMatrix.needsUpdate = true;
  }
}
const matrix = new THREE.Matrix4();
