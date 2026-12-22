import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { brickTexture, carpetTexture, plankTexture } from "./paint";

/** Everything three.js holds outside the JavaScript heap. One call frees it. */
export class Bin {
  private items = new Set<{ dispose(): void }>();
  add<T extends { dispose(): void }>(item: T) {
    this.items.add(item);
    return item;
  }
  empty() {
    this.items.forEach((item) => item.dispose());
    this.items.clear();
  }
}

type Finish =
  | "matte"
  | "satin"
  | "metal"
  | "carpet"
  | "wood"
  | "brick"
  /** Shines by itself; colours above 1 are brighter than white paint. */
  | "glow"
  /** Light on a wall or floor, added over what is there. */
  | "wash";
type Placing = {
  at?: [x: number, y: number, z: number];
  /** Turns around x, y and z, in that order. */
  turn?: [x: number, y: number, z: number];
  /** Repeats of a texture per metre. */
  grain?: number;
};
export type Color = THREE.ColorRepresentation;

/** Box with small bevels. The normals make them look round: 44 triangles. */
export function softBox(
  width: number,
  height: number,
  depth: number,
  bevel: number,
) {
  const half = [width / 2, height / 2, depth / 2];
  const points: number[] = [];
  const normals: number[] = [];
  const corner = new Map<string, number>();
  // Three points at each corner, one for each side that meets there.
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1])
        for (let axis = 0; axis < 3; axis++) {
          const sign = [sx, sy, sz];
          corner.set(`${sx}${sy}${sz}${axis}`, points.length / 3);
          for (let i = 0; i < 3; i++) {
            points.push(sign[i] * (half[i] - (i === axis ? 0 : bevel)));
            normals.push(i === axis ? sign[i] : 0);
          }
        }
  const index: number[] = [];
  const at = (sign: number[], axis: number) =>
    corner.get(`${sign[0]}${sign[1]}${sign[2]}${axis}`)!;
  const face = (list: number[], out: number[]) => {
    const [a, b, c] = list.map((i) =>
      new THREE.Vector3().fromArray(points, i * 3),
    );
    const flip =
      b
        .sub(a)
        .cross(c.sub(a))
        .dot(new THREE.Vector3(...out)) < 0;
    const order = flip ? [...list].reverse() : list;
    for (let i = 2; i < order.length; i++)
      index.push(order[0], order[i - 1], order[i]);
  };
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const put = (a: number, b: number, c: number) => {
      const sign = [0, 0, 0];
      sign[axis] = a;
      sign[u] = b;
      sign[v] = c;
      return sign;
    };
    for (const a of [-1, 1]) {
      face(
        [put(a, -1, -1), put(a, 1, -1), put(a, 1, 1), put(a, -1, 1)].map(
          (sign) => at(sign, axis),
        ),
        put(a, 0, 0),
      );
      // The bevel between this side and the next one round.
      for (const b of [-1, 1])
        face(
          [
            at(put(a, b, -1), axis),
            at(put(a, b, 1), axis),
            at(put(a, b, 1), u),
            at(put(a, b, -1), u),
          ],
          put(a, b, 0),
        );
    }
  }
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1])
        face(
          [0, 1, 2].map((axis) => at([sx, sy, sz], axis)),
          [sx, sy, sz],
        );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(points, 3),
  );
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute((points.length / 3) * 2, 2),
  );
  geometry.setIndex(index);
  return geometry;
}

/** Collects shapes and joins those with the same finish, so a whole room is a
    handful of draw calls. */
export class Kit {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  constructor(private bin: Bin) {}

  /** `layer` keeps shapes apart that must be hidden or dimmed separately. */
  add(
    finish: Finish,
    geometry: THREE.BufferGeometry,
    color: Color | Color[] | ((point: THREE.Vector3) => THREE.Color),
    { at = [0, 0, 0], turn = [0, 0, 0], grain }: Placing = {},
    layer: "room" | "overhead" = "room",
  ) {
    const shape = geometry.index ? geometry.toNonIndexed() : geometry;
    if (shape !== geometry) geometry.dispose();
    shape.applyMatrix4(
      new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(...turn))
        .setPosition(...at),
    );
    const position = shape.getAttribute("position");
    const normal = shape.getAttribute("normal");
    const colors = new Float32Array(position.count * 3);
    const paint =
      typeof color === "function"
        ? null
        : (Array.isArray(color) ? color : [color]).map(
            (one) => new THREE.Color(one),
          );
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      const one = paint
        ? // Several colours go to the shape's faces in turn.
          paint[Math.floor(i / 6) % paint.length]
        : (color as (point: THREE.Vector3) => THREE.Color)(point);
      one.toArray(colors, i * 3);
    }
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    if (grain) {
      // Project the texture along each face's own direction, in metres.
      const uv = shape.getAttribute("uv") as THREE.BufferAttribute;
      for (let i = 0; i < position.count; i++) {
        const [nx, ny, nz] = [normal.getX(i), normal.getY(i), normal.getZ(i)];
        const [ax, ay, az] = [nx, ny, nz].map(Math.abs);
        const [x, y, z] = [
          position.getX(i),
          position.getY(i),
          position.getZ(i),
        ];
        if (ay >= ax && ay >= az) uv.setXY(i, x * grain, z * grain);
        else if (ax >= az) uv.setXY(i, z * grain, y * grain);
        else uv.setXY(i, x * grain, y * grain);
      }
    }
    for (const name of Object.keys(shape.attributes))
      if (!["position", "normal", "uv", "color"].includes(name))
        shape.deleteAttribute(name);
    const key = `${layer} ${finish}`;
    this.parts.set(key, [...(this.parts.get(key) ?? []), shape]);
  }
  box(
    finish: Finish,
    size: [number, number, number],
    at: [number, number, number],
    color: Color | Color[],
    more: Omit<Placing, "at"> & { layer?: "room" | "overhead" } = {},
  ) {
    this.add(
      finish,
      new THREE.BoxGeometry(...size),
      color,
      { at, ...more },
      more.layer,
    );
  }
  tube(
    finish: Finish,
    from: [number, number, number],
    to: [number, number, number],
    radius: number,
    color: Color,
    sides = 6,
    layer: "room" | "overhead" = "room",
  ) {
    const a = new THREE.Vector3(...from);
    const along = new THREE.Vector3(...to).sub(a);
    const shape = new THREE.CylinderGeometry(
      radius,
      radius,
      along.length(),
      sides,
      1,
    );
    shape.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        along.clone().normalize(),
      ),
    );
    this.add(
      finish,
      shape,
      color,
      { at: a.addScaledVector(along, 0.5).toArray() },
      layer,
    );
  }

  /** `washes` are returned so the house lights can dim them. */
  build() {
    const room = new THREE.Group();
    const overhead = new THREE.Group();
    const washes: THREE.MeshBasicMaterial[] = [];
    const materials = new Map<string, THREE.Material>();
    for (const [key, shapes] of this.parts) {
      const [layer, finish] = key.split(" ") as ["room" | "overhead", Finish];
      let material = materials.get(finish);
      if (!material) {
        material = this.bin.add(this.material(finish));
        materials.set(finish, material);
        if (finish === "wash") washes.push(material as THREE.MeshBasicMaterial);
      }
      const geometry = this.bin.add(mergeGeometries(shapes)!);
      shapes.forEach((shape) => shape.dispose());
      const mesh = new THREE.Mesh(geometry, material);
      const solid = finish !== "glow" && finish !== "wash";
      mesh.castShadow = solid && finish !== "carpet";
      mesh.receiveShadow = solid;
      mesh.matrixAutoUpdate = false;
      if (finish === "wash") mesh.renderOrder = 2;
      (layer === "room" ? room : overhead).add(mesh);
    }
    this.parts.clear();
    return { room, overhead, washes };
  }
  private material(finish: Finish) {
    const vertexColors = true;
    switch (finish) {
      case "matte":
        return new THREE.MeshStandardMaterial({
          vertexColors,
          roughness: 0.92,
        });
      case "satin":
        return new THREE.MeshStandardMaterial({
          vertexColors,
          roughness: 0.42,
        });
      case "metal":
        return new THREE.MeshStandardMaterial({
          vertexColors,
          roughness: 0.38,
          metalness: 0.8,
        });
      case "carpet": {
        const map = this.bin.add(carpetTexture());
        return new THREE.MeshStandardMaterial({
          vertexColors,
          map,
          roughness: 1,
        });
      }
      case "wood": {
        const map = this.bin.add(plankTexture());
        return new THREE.MeshStandardMaterial({
          vertexColors,
          map,
          roughness: 0.46,
        });
      }
      case "brick": {
        const { map, bump } = brickTexture();
        this.bin.add(map);
        this.bin.add(bump);
        return new THREE.MeshStandardMaterial({
          vertexColors,
          map,
          bumpMap: bump,
          bumpScale: 2.2,
          roughness: 0.94,
        });
      }
      case "glow":
        return new THREE.MeshBasicMaterial({ vertexColors });
      case "wash":
        return new THREE.MeshBasicMaterial({
          vertexColors,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
    }
  }
}
