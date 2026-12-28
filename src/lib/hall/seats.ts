import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Layout } from "./layout";
import { Bin, softBox } from "./kit";
import { softSpot } from "./paint";
import type { Sitters } from "./stadium/stadium";

/** The seats: one model drawn many times. A taken seat is dark and its cushion
    is folded up. A chosen seat shines and has an outline. */

const hinge = new THREE.Vector3(0, 0.4, 0.2);
const folded = 1.32;
const lean = 0.2;

/** A plastic seat without arms, for a stadium. */
function plastic() {
  const back = softBox(0.46, 0.5, 0.07, 0.03);
  back.applyMatrix4(
    new THREE.Matrix4().makeRotationX(0.16).setPosition(0, 0.7, 0.26),
  );
  const cushion = softBox(0.46, 0.08, 0.44, 0.03);
  cushion.translate(0, 0.02, -0.23);
  const foot = new THREE.BoxGeometry(0.4, 0.4, 0.08);
  foot.translate(0, 0.2, 0.26);
  return { back, cushion, frame: foot };
}
function model() {
  const back = softBox(0.48, 0.62, 0.1, 0.035);
  back.applyMatrix4(
    new THREE.Matrix4().makeRotationX(lean).setPosition(0, 0.72, 0.245),
  );
  const shell = softBox(0.5, 0.56, 0.035, 0.012);
  shell.applyMatrix4(
    new THREE.Matrix4().makeRotationX(lean).setPosition(0, 0.69, 0.31),
  );
  // Around the hinge, so that an instance can fold it.
  const cushion = softBox(0.46, 0.13, 0.46, 0.045);
  cushion.translate(0, 0.02, -0.24);
  const frame = [shell];
  for (const side of [-1, 1]) {
    const arm = softBox(0.055, 0.045, 0.42, 0.016);
    arm.translate(side * 0.266, 0.63, 0.02);
    const post = softBox(0.04, 0.62, 0.3, 0.01);
    post.translate(side * 0.266, 0.31, 0.06);
    frame.push(arm, post);
  }
  return { back, cushion, frame: mergeGeometries(frame)! };
}
export const seatTriangles = () => {
  const { back, cushion, frame } = model();
  return [back, cushion, frame].reduce(
    (sum, part) => sum + part.index!.count / 3,
    0,
  );
};

/** A blocked seat is not for sale, so nobody ever sits in it. */
export type SeatState = { taken: boolean; chosen: boolean; blocked: boolean };
type Paint = { fabric: THREE.Color; chosen: THREE.Color };

export class SeatField {
  readonly group = new THREE.Group();
  /** Plain boxes that only the mouse can find. */
  readonly target: THREE.InstancedMesh;
  /** Contact shadows. */
  readonly shade: THREE.InstancedMesh;
  private back: THREE.InstancedMesh;
  private cushion: THREE.InstancedMesh;
  private outline: THREE.InstancedMesh;
  private pool: THREE.InstancedMesh;
  private glow: THREE.InstancedBufferAttribute;
  private base: THREE.Matrix4[];
  private states: SeatState[];
  private fold: Float32Array;
  private lit: Float32Array;
  private moving = new Set<number>();
  private hover = -1;

  constructor(
    bin: Bin,
    layout: Layout,
    private paints: Paint[],
    states: SeatState[],
    /** In a stadium a person sits in a taken seat, instead of folding it up. */
    private sitters?: Sitters,
  ) {
    const count = layout.spots.length;
    this.states = states;
    this.base = layout.spots.map(({ x, y, z, turn }) =>
      new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z),
    );
    const { back, cushion, frame } = sitters ? plastic() : model();
    const outline = mergeGeometries([
      back.clone(),
      cushion.clone().translate(...hinge.toArray()),
      frame.clone(),
    ])!;
    [back, cushion, frame, outline].forEach((part) => bin.add(part));
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    for (const part of [back, cushion]) part.setAttribute("shine", this.glow);
    const fabric = bin.add(new THREE.MeshStandardMaterial({ roughness: 0.82 }));
    fabric.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute float shine;\nvarying float vShine;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvShine = shine;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying float vShine;",
        )
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vShine;",
        );
    };
    const metal = bin.add(
      new THREE.MeshStandardMaterial({
        roughness: 0.5,
        metalness: 0.35,
      }),
    );
    this.back = new THREE.InstancedMesh(back, fabric, count);
    this.cushion = new THREE.InstancedMesh(cushion, fabric, count);
    const frames = new THREE.InstancedMesh(frame, metal, count);
    this.base.forEach((matrix, index) => {
      this.back.setMatrixAt(index, matrix);
      frames.setMatrixAt(index, matrix);
      // The hard shell takes a little of the cloth's colour, so a price
      // category can also be told from behind.
      frames.setColorAt(
        index,
        color.set("#161d1b").lerp(paints[index].fabric, 0.2),
      );
    });
    for (const mesh of [this.back, this.cushion, frames]) {
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    this.fold = Float32Array.from(states, ({ taken }) => (taken ? 1 : 0));
    this.lit = Float32Array.from(states, ({ chosen }) => (chosen ? 1 : 0));

    // A soft dark spot under each seat stands in for contact shadow.
    const spot = bin.add(softSpot());
    const flat = bin.add(new THREE.PlaneGeometry(0.95, 0.95));
    flat.rotateX(-Math.PI / 2);
    this.shade = new THREE.InstancedMesh(
      flat,
      bin.add(
        new THREE.MeshBasicMaterial({
          color: "#000000",
          alphaMap: spot,
          map: spot,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        }),
      ),
      count,
    );
    const lifted = new THREE.Matrix4();
    this.base.forEach((matrix, index) => {
      lifted.copy(matrix);
      lifted.elements[13] += 0.012;
      this.shade.setMatrixAt(index, lifted);
    });
    this.shade.renderOrder = 1;
    this.group.add(this.shade);

    const most = Math.min(count, 24);
    this.pool = new THREE.InstancedMesh(
      flat,
      bin.add(
        new THREE.MeshBasicMaterial({
          map: spot,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
      most,
    );
    this.pool.renderOrder = 2;
    const rim = bin.add(
      new THREE.MeshBasicMaterial({ side: THREE.BackSide, toneMapped: false }),
    );
    // Pushed out along the normals, so only its edge shows.
    rim.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        `vec3 transformed = position + normal * 0.022;`,
      );
    };
    this.outline = new THREE.InstancedMesh(outline, rim, most);
    this.group.add(this.pool, this.outline);
    this.pool.frustumCulled = this.outline.frustumCulled = false;

    const body = bin.add(new THREE.BoxGeometry(0.56, 1.05, 0.7));
    body.translate(0, 0.53, 0.02);
    this.target = new THREE.InstancedMesh(
      body,
      bin.add(new THREE.MeshBasicMaterial()),
      count,
    );
    this.base.forEach((matrix, index) =>
      this.target.setMatrixAt(index, matrix),
    );
    [
      this.back,
      this.cushion,
      frames,
      this.shade,
      this.pool,
      this.outline,
      this.target,
    ].forEach((mesh) => bin.add(mesh));
    states.forEach((_, index) => this.draw(index));
    this.mark();
  }

  /** Changes seats in place. Answers true when something has to move. */
  update(states: SeatState[]) {
    let changed = false;
    states.forEach((state, index) => {
      const old = this.states[index];
      if (
        old.taken === state.taken &&
        old.chosen === state.chosen &&
        old.blocked === state.blocked
      )
        return;
      this.states[index] = state;
      this.moving.add(index);
      changed = true;
    });
    if (changed) this.mark();
    return changed;
  }
  /** Outlines the seat under the mouse or the keyboard focus. */
  point(index: number) {
    if (index === this.hover) return false;
    this.hover = index;
    this.mark();
    return true;
  }
  /** One step of folding and lighting up. True while there is more to do. */
  tick(seconds: number) {
    const step = Math.min(1, seconds / 0.28);
    for (const index of this.moving) {
      const { taken, chosen } = this.states[index];
      const towards = (value: number, goal: number) =>
        value + Math.max(-step, Math.min(step, goal - value));
      this.fold[index] = towards(this.fold[index], taken ? 1 : 0);
      this.lit[index] = towards(this.lit[index], chosen ? 1 : 0);
      if (
        this.fold[index] === (taken ? 1 : 0) &&
        this.lit[index] === (chosen ? 1 : 0)
      )
        this.moving.delete(index);
      this.draw(index);
    }
    return this.moving.size > 0;
  }
  private draw(index: number) {
    const fold = this.fold[index];
    const { blocked } = this.states[index];
    const sits = !!this.sitters && !blocked;
    if (sits) this.sitters!.set(index, fold);
    const turned = matrix
      .makeRotationX(sits ? 0 : fold * folded)
      .setPosition(hinge.x, hinge.y, hinge.z);
    this.cushion.setMatrixAt(index, turned.premultiply(this.base[index]));
    const { fabric, chosen } = this.paints[index];
    color
      .copy(fabric)
      .lerp(dark, fold * (sits ? 0.6 : 0.86))
      .lerp(deep.copy(chosen).multiplyScalar(0.5), this.lit[index]);
    this.back.setColorAt(index, color);
    this.cushion.setColorAt(index, color);
    // Under floodlights the colour of a price has to be seen from far away.
    const free = this.sitters ? 0.3 * (1 - fold) : 0;
    this.glow.setX(index, Math.max(free, this.lit[index] * 0.55));
    this.glow.needsUpdate = true;
    this.cushion.instanceMatrix.needsUpdate = true;
    this.back.instanceColor!.needsUpdate = true;
    this.cushion.instanceColor!.needsUpdate = true;
  }
  private mark() {
    const most = this.outline.instanceMatrix.count;
    let count = 0;
    const put = (index: number, line: THREE.Color, light: THREE.Color) => {
      if (count >= most) return;
      this.outline.setMatrixAt(count, this.base[index]);
      this.outline.setColorAt(count, line);
      matrix.copy(this.base[index]);
      matrix.elements[13] += 0.02;
      this.pool.setMatrixAt(count, matrix.scale(wide));
      this.pool.setColorAt(count, light);
      count++;
    };
    this.states.forEach(({ chosen }, index) => {
      if (chosen && index !== this.hover)
        put(index, this.paints[index].chosen, this.paints[index].chosen);
    });
    if (this.hover >= 0)
      put(
        this.hover,
        white,
        this.states[this.hover].chosen ? this.paints[this.hover].chosen : faint,
      );
    this.outline.count = this.pool.count = count;
    this.outline.visible = this.pool.visible = count > 0;
    for (const mesh of [this.outline, this.pool]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
const matrix = new THREE.Matrix4();
const color = new THREE.Color();
const deep = new THREE.Color();
const dark = new THREE.Color("#141b1a");
const white = new THREE.Color("#ffffff");
const faint = new THREE.Color("#3a4a45");
const wide = new THREE.Vector3(1.7, 1, 1.7);
