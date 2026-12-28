// Adapted from StadiView, https://github.com/thebuggeddev/football-stadium
// Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>
// PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
// The whole text is in LICENSE.md beside this file.

import * as THREE from "three";
import type { Bin } from "../kit";
import type { Dims } from "../dims";
import type { HallSeat, Layout, Point } from "../layout";
import type { Quality } from "../quality";
import type { RoomLight } from "../rooms";
import { offsetOf, outline, type Bowl, type BowlBlock } from "./bowl";
import { buildBowl, grassShape, Mass, skyShape } from "./build";
import { dressed, personMaterial, personShape, Scenery } from "./crowd";
import { Match } from "./match";
import {
  boardTexture,
  canvas,
  concourseTexture,
  dice,
  facadeTexture,
  grassTexture,
} from "./paint";
import { Players } from "./players";

/** Puts the stadium together and keeps it alive. The seats that are for sale are
    not here: they are the same SeatField as in every other room. */

/** Somebody in each of our seats that is taken. */
export class Sitters {
  readonly mesh: THREE.InstancedMesh;
  private base: THREE.Matrix4[];
  private shapes: THREE.BufferGeometry[];
  constructor(bin: Bin, layout: Layout, time: { value: number }) {
    this.shapes = [false, true].map((fine) => bin.add(personShape(fine)));
    const { spots } = layout;
    const random = dice(99);
    this.mesh = new THREE.InstancedMesh(
      this.shapes[0],
      bin.add(personMaterial(time)),
      spots.length,
    );
    const color = new THREE.Color();
    this.base = spots.map(({ x, y, z, turn }, i) => {
      this.mesh.setColorAt(i, dressed(color, random));
      return new THREE.Matrix4()
        .makeRotationY(turn + (random() - 0.5) * 0.3)
        .setPosition(x, y, z);
    });
    this.mesh.frustumCulled = false;
    bin.add(this.mesh);
  }
  setLevel(level: Quality) {
    this.mesh.geometry = this.shapes[level === "low" ? 0 : 1];
  }
  /** 0 is nobody, and 1 is a whole person. */
  set(index: number, size: number) {
    this.mesh.setMatrixAt(
      index,
      matrix.copy(this.base[index]).scale(vector.setScalar(size || 1e-6)),
    );
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const matrix = new THREE.Matrix4();
const vector = new THREE.Vector3();

/** A name with a line below it that ends at the stand. */
const cell = [512, 100];
const tall = 64;
/** The names of our stands, as large from everywhere. */
class Names {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private wide: number[];
  /** How far each name is moved up, so that it covers no other. */
  private lift: THREE.InstancedBufferAttribute;
  private pixels = 1;
  private view = [1, 1];
  constructor(
    bin: Bin,
    private list: { name: string; color: string; at: Point }[],
    ink: string,
  ) {
    const rows = Math.max(1, list.length);
    const [surface, draw] = canvas(cell[0], cell[1] * rows);
    draw.textBaseline = "middle";
    this.wide = list.map(({ name, color }, i) => {
      const y = i * cell[1];
      draw.font = `700 34px Geist, "Anek Bangla Variable", Arial, sans-serif`;
      const long = Math.min(cell[0] - 76, draw.measureText(name).width);
      draw.fillStyle = "rgb(7 14 24 / 0.88)";
      draw.beginPath();
      draw.roundRect(1, y + 2, long + 72, 60, 16);
      draw.fill();
      draw.fillStyle = color;
      draw.beginPath();
      draw.roundRect(16, y + 20, 24, 24, 6);
      draw.fill();
      draw.fillStyle = ink;
      draw.fillText(name, 52, y + 34, long);
      draw.fillStyle = color;
      draw.fillRect(long / 2 + 35, y + 62, 4, cell[1] - 62);
      return long + 74;
    });
    const map = bin.add(new THREE.CanvasTexture(surface));
    map.colorSpace = THREE.SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    const shape = bin.add(new THREE.InstancedBufferGeometry());
    const plane = new THREE.PlaneGeometry(1, 1);
    shape.setIndex(plane.index);
    shape.setAttribute("position", plane.getAttribute("position"));
    shape.setAttribute("uv", plane.getAttribute("uv"));
    const put = (name: string, values: number[]) =>
      shape.setAttribute(
        name,
        new THREE.InstancedBufferAttribute(Float32Array.from(values), 4),
      );
    put(
      "place",
      list.flatMap(({ at }, i) => [at.x, at.y, at.z, this.wide[i] / tall]),
    );
    put(
      "cut",
      list.flatMap((_, i) => [
        this.wide[i] / cell[0],
        1 / rows,
        1 - (i + 1) / rows,
        0,
      ]),
    );
    this.lift = new THREE.InstancedBufferAttribute(
      new Float32Array(list.length),
      1,
    );
    shape.setAttribute("lift", this.lift);
    shape.instanceCount = list.length;
    this.mesh = new THREE.Mesh(
      shape as unknown as THREE.PlaneGeometry,
      bin.add(
        new THREE.ShaderMaterial({
          transparent: true,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
          uniforms: { map: { value: map }, size: { value: [0.1, 0.1] } },
          vertexShader: `
            attribute vec4 place;
            attribute vec4 cut;
            attribute float lift;
            uniform vec2 size;
            varying vec2 spot;
            varying float line;
            void main() {
              // A name that was moved up has lost its stand, so it has no line.
              line = lift > 0.1 ? uv.y : 1.0;
              spot = uv * cut.xy + vec2(0.0, cut.z);
              vec4 middle = projectionMatrix * modelViewMatrix * vec4(place.xyz, 1.0);
              vec2 corner = vec2(position.x * place.w, (position.y + 0.5) * ${cell[1] / tall});
              middle.xy += (corner + vec2(0.0, lift)) * size * middle.w;
              gl_Position = middle;
            }`,
          fragmentShader: `
            uniform sampler2D map;
            varying vec2 spot;
            varying float line;
            void main() {
              if (line < ${(1 - 62 / cell[1]).toFixed(2)}) discard;
              gl_FragColor = texture2D(map, spot);
              #include <colorspace_fragment>
            }`,
        }),
      ),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }
  size(width: number, height: number) {
    // 28 pixels tall on a computer and a little less on a phone.
    this.pixels = width < 520 ? 22 : 28;
    this.view = [width, height];
    this.mesh.material.uniforms.size.value = [
      (this.pixels * 2) / width,
      (this.pixels * 2) / height,
    ];
  }
  /** The middle and half the width of each name, in pixels. */
  private boxes(camera: THREE.Camera) {
    const [width, height] = this.view;
    return this.list.map(({ at }, i) => {
      const point = vector.set(at.x, at.y, at.z).project(camera);
      return {
        x: ((point.x + 1) / 2) * width,
        y:
          ((1 - point.y) / 2) * height -
          (this.lift.getX(i) + cell[1] / tall - 0.5) * this.pixels,
        half: (this.wide[i] / tall) * (this.pixels / 2),
        shown: point.z < 1,
      };
    });
  }
  /** Moves names that would cover each other apart. */
  arrange(camera: THREE.Camera) {
    this.lift.array.fill(0);
    const boxes = this.boxes(camera);
    const placed: typeof boxes = [];
    // From the bottom up, because they only move up.
    for (const box of boxes.toSorted((one, other) => other.y - one.y)) {
      if (!box.shown) continue;
      const i = boxes.indexOf(box);
      const covers = (one: typeof box) =>
        Math.abs(one.x - box.x) < one.half + box.half + 2 &&
        Math.abs(one.y - box.y) < this.pixels + 2;
      for (let hit; (hit = placed.find(covers));)
        box.y = hit.y - this.pixels - 2.01;
      this.lift.setX(i, (this.boxes(camera)[i].y - box.y) / this.pixels);
      placed.push(box);
    }
    this.lift.needsUpdate = true;
  }
  /** The name at this place in the picture, in pixels. */
  at(x: number, y: number, camera: THREE.Camera) {
    if (!this.mesh.visible) return null;
    const i = this.boxes(camera).findIndex(
      (box) =>
        box.shown &&
        Math.abs(box.x - x) < box.half &&
        Math.abs(box.y - y) < this.pixels / 2 + 2,
    );
    return this.list[i]?.name ?? null;
  }
}

export type StadiumOptions = {
  accent: string;
  title: string;
  /** Seat colours by category. */
  colors: Map<string, string>;
  ink: string;
};

export class Stadium {
  readonly group = new THREE.Group();
  readonly sitters: Sitters;
  readonly names: Names;
  readonly lights: RoomLight;
  /** Two pictures under the roof. */
  readonly screens: THREE.BufferGeometry;
  readonly bowl: Bowl;
  /** The air under the floodlights, which makes far stands a little paler. */
  readonly fog = new THREE.Fog("#7389ab");
  private time = { value: 0 };
  private match = new Match();
  private players: Players;
  private scenery: Scenery;
  private moving: { map: THREE.Texture; pace: number }[] = [];
  private lit: THREE.MeshBasicMaterial[] = [];
  /** Only for the mouse: our stands, and what hides them. */
  private targets: THREE.Mesh[];
  private shell: THREE.Mesh;
  private curtain: THREE.Mesh;

  constructor(
    bin: Bin,
    layout: Layout,
    dims: Dims,
    seats: HallSeat[],
    { accent, title, colors, ink }: StadiumOptions,
    /** Something new to draw. */
    changed: () => void,
  ) {
    const bowl = (this.bowl = layout.stadium!);
    const priceOf = new Map(
      seats.map((seat) => [
        `${seat.section} ${seat.row_index}`,
        colors.get(seat.category_id) ?? "#a8434a",
      ]),
    );
    const priced = ({ name }: BowlBlock, row: number) =>
      new THREE.Color(priceOf.get(`${name} ${row}`) ?? "#a8434a");
    const built = buildBowl(bowl, dims.screen, accent, priced);
    const none = { from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } };
    this.lights = {
      key: { ...none, color: "#fff", power: 0, angle: 0 },
      more: [],
      beams: built.beams,
      lamps: built.lamps,
      house: { sky: "#e6edfb", ground: "#606b7c", power: 4.8 },
      down: 0.42,
      background: "#0b1220",
      spill: 0,
    };
    this.screens = bin.add(built.screens);
    const put = (
      shape: THREE.BufferGeometry,
      material: THREE.Material,
      order = 0,
    ) => {
      const mesh = new THREE.Mesh(bin.add(shape), bin.add(material));
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
      return mesh;
    };
    const side = THREE.DoubleSide;
    const lit = (options: THREE.MeshBasicMaterialParameters) => {
      const material = new THREE.MeshBasicMaterial({
        side,
        vertexColors: true,
        ...options,
      });
      this.lit.push(material);
      return material;
    };
    put(
      built.solid,
      new THREE.MeshLambertMaterial({ vertexColors: true, side }),
    );
    put(built.glow, new THREE.MeshBasicMaterial({ vertexColors: true, side }));
    put(built.concourse, lit({ map: bin.add(concourseTexture()) }));
    put(built.facade, lit({ map: bin.add(facadeTexture()) }));
    const grass = bin.add(grassTexture());
    put(
      grassShape(),
      new THREE.MeshLambertMaterial({
        map: grass,
        emissive: "#ffffff",
        emissiveMap: grass,
        emissiveIntensity: 0.12,
      }),
    );
    const nets = new THREE.LineSegments(
      bin.add(built.nets),
      bin.add(
        new THREE.LineBasicMaterial({
          color: "#dfe7f2",
          transparent: true,
          opacity: 0.4,
        }),
      ),
    );
    nets.renderOrder = 2;
    this.group.add(nets);

    this.curtain = put(
      built.curtain,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute vec3 color;
          varying vec4 light;
          void main() {
            vec4 seen = modelViewMatrix * vec4(position, 1.0);
            // Only from far away, where the stand itself is small.
            float far = smoothstep(55.0, 120.0, length(seen.xyz));
            light = vec4(color, far * (1.0 - uv.y));
            gl_Position = projectionMatrix * seen;
          }`,
        fragmentShader: `
          varying vec4 light;
          void main() {
            gl_FragColor = vec4(light.rgb * light.a * light.a * 0.75, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
      3,
    );
    const { dome, stars } = skyShape();
    put(
      dome,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
      -2,
    );
    const far = new THREE.Points(
      bin.add(stars),
      bin.add(
        new THREE.PointsMaterial({
          color: "#b9cbea",
          size: 1.6,
          sizeAttenuation: false,
          transparent: true,
          opacity: 0.75,
          fog: false,
          depthWrite: false,
        }),
      ),
    );
    far.renderOrder = -1;
    this.group.add(far);

    // The boards say the event's title. A font that is still on its way is
    // drawn again when it is there.
    const boards = [
      { shape: built.boards, slim: false, pace: 0.02 },
      { shape: built.ribbon, slim: true, pace: -0.012 },
    ].map(({ shape, slim, pace }) => {
      const material = lit({ toneMapped: false });
      put(shape, material);
      const paint = () => {
        const map = bin.add(boardTexture(title, accent, slim));
        const old = material.map;
        if (old) map.offset.copy(old.offset);
        material.map = map;
        material.needsUpdate = !old;
        this.moving = this.moving.filter((one) => one.map !== old);
        this.moving.push({ map, pace });
      };
      paint();
      return paint;
    });
    let gone = false;
    bin.add({ dispose: () => void (gone = true) });
    void document.fonts
      ?.load(`700 40px "Anek Bangla Variable"`, title)
      .then((loaded) => {
        if (gone || !loaded.length) return;
        boards.forEach((paint) => paint());
        changed();
      })
      .catch(() => {});

    this.scenery = new Scenery(bin, bowl, built.strips, this.time);
    this.players = new Players(bin, this.match);
    this.sitters = new Sitters(bin, layout, this.time);
    this.names = new Names(
      bin,
      bowl.blocks.map((block) => {
        const zone = layout.zones.find(({ name }) => name === block.name)!;
        return {
          name: block.name,
          color: `#${priced(block, 0).getHexString()}`,
          at: { x: zone.back.x, y: zone.back.y + 1.7, z: zone.back.z },
        };
      }),
      ink,
    );
    this.group.add(
      this.scenery.group,
      this.players.group,
      this.sitters.mesh,
      this.names.mesh,
    );

    const hidden = bin.add(new THREE.MeshBasicMaterial({ side }));
    this.targets = bowl.blocks.map((block) => {
      const { front, back } = outline(bowl, block, 0.3);
      const mass = new Mass();
      front.slice(1).forEach((to, i) => {
        const from = front[i];
        const t = (at: number) =>
          back[Math.round((at / (front.length - 1)) * (back.length - 1))];
        const [low, high] = [t(i), t(i + 1)];
        mass.quad(
          [from.x, from.y + 0.7, from.z],
          [to.x, to.y + 0.7, to.z],
          [high.x, high.y + 0.7, high.z],
          [low.x, low.y + 0.7, low.z],
          "#fff",
        );
      });
      const mesh = new THREE.Mesh(bin.add(mass.shape()), hidden);
      mesh.name = block.name;
      return mesh;
    });
    this.shell = new THREE.Mesh(bin.add(built.shell), hidden);
  }
  /** For each camera: near and far, so that surfaces close to each other do not
      flicker from outside, and whether the names are shown. */
  ready(camera: THREE.PerspectiveCamera, names: boolean) {
    const { x, y, z } = camera.position;
    const { roof } = this.bowl;
    const away = Math.max(
      y - roof.high,
      offsetOf(this.bowl, x, z) - roof.outer - 4,
    );
    camera.near = Math.max(0.3, away * 0.5);
    camera.far = 1500;
    this.fog.near = 30 + Math.max(0, away);
    this.fog.far = 640 + Math.max(0, away) * 4;
    camera.updateProjectionMatrix();
    // The names are placed before three.js would do this.
    camera.updateMatrixWorld();
    this.names.mesh.visible = this.curtain.visible = names;
    if (names) this.names.arrange(camera);
  }
  /** Fewer people and simpler seats at lower quality. */
  setLevel(level: Quality) {
    this.sitters.setLevel(level);
    if (level === "high") this.scenery.draw(1, true, 15_300);
    else if (level === "medium") this.scenery.draw(0.55, true, 9_000);
    else this.scenery.draw(0.3, false, 3_600);
  }
  /** What the lights of the house do to the lamps in the walls. */
  dim(level: number) {
    this.fog.color.set("#7389ab").multiplyScalar(0.2 + 0.8 * level);
    this.lit.forEach((material, i) => {
      // The rooms and windows go dark, and the boards stay on.
      if (i < 2) material.color.setScalar(0.25 + 0.75 * level);
    });
  }
  tick(seconds: number) {
    this.time.value += seconds;
    this.match.step(seconds);
    this.players.place();
    for (const { map, pace } of this.moving)
      map.offset.x = (map.offset.x + pace * seconds) % 1;
  }
  /** The stand of ours in front of this ray, if the roof does not hide it. */
  blockAt(ray: THREE.Raycaster) {
    const [hit] = ray.intersectObjects(this.targets, false);
    return hit && !this.covered(ray, hit.distance)
      ? { name: hit.object.name, point: hit.point, distance: hit.distance }
      : null;
  }
  covered(ray: THREE.Raycaster, distance: number) {
    const [first] = ray.intersectObject(this.shell, false);
    return !!first && first.distance < distance;
  }
}
