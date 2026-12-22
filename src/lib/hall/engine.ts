import * as THREE from "three";
import { Bloom } from "./bloom";
import {
  ease,
  flight,
  flightTime,
  keepInside,
  presetPose,
  seatPose,
  sectionPose,
  tourStops,
  type Path,
  type Pose,
  type Preset,
} from "./camera";
import type { Section } from "@/lib/reservations";
import { measure, type Dims } from "./dims";
import { Bin, Kit } from "./kit";
import { accessLabel, Labels, type Label } from "./labels";
import {
  chosenRuns,
  layoutHall,
  type HallSeat,
  type Layout,
  type Point,
  type RoomKind,
} from "./layout";
import { pitchTexture, screenPicture, screenTexture } from "./paint";
import { Governor, type Quality } from "./quality";
import {
  furnish,
  rowSigns,
  type Beam,
  type Lamp,
  type RoomLight,
} from "./rooms";
import { SeatField } from "./seats";

export type HallView =
  | { kind: Preset }
  | { kind: "seat"; id: string }
  | { kind: "section"; name: string }
  | { kind: "tour" };
export type HallOptions = {
  room: RoomKind;
  seats: HallSeat[];
  /** How the sections stand to each other. Without them, behind each other. */
  sections?: Section[];
  /** Seat colour by category id. */
  colors: Map<string, string>;
  chosen: ReadonlySet<string>;
  /** The event's own colour, for light on the walls and the stage. */
  accent: string;
  /** Colours of a chosen seat, its label and the row letters. */
  ink: { chosen: string; onChosen: string; text: string };
  poster: string | null;
  view: HallView;
  /** Cuts instead of flights, and nothing moves by itself. */
  still: boolean;
  /** Skip straight to the cheapest drawing, for slow or metered devices. */
  light?: boolean;
  onHover?: (hover: { id: string; x: number; y: number } | null) => void;
  /** Answers whether that changed what is chosen. */
  onPick?: (id: string) => boolean;
  /** A double click: show me the view from there. */
  onSit?: (id: string) => void;
  onView?: (view: HallView) => void;
  /** The first picture is on the canvas. */
  onDrawn?: () => void;
  onLost?: () => void;
};
type Look = { eye: Point; yaw: number; pitch: number; fov: number };
type Travel = {
  path: Path;
  from: THREE.Quaternion;
  to: THREE.Quaternion;
  fov: [number, number];
  start: number;
  length: number;
  then?: () => void;
};

const vector = ({ x, y, z }: Point) => new THREE.Vector3(x, y, z);
const facing = (pose: Pose) =>
  new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(
      vector(pose.eye),
      vector(pose.at),
      vector(pose.up),
    ),
  );
const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** One hall in one canvas. It draws only when something changes. Throws when
    the browser has no WebGL. */
export class Hall {
  readonly canvas: HTMLCanvasElement;
  readonly layout: Layout;
  private bin = new Bin();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(56, 1, 0.08, 140);
  private pinned: THREE.PerspectiveCamera | null = null;
  private dims: Dims;
  private seats: HallSeat[];
  private index = new Map<string, number>();
  private field: SeatField;
  private labels: Labels;
  private signs: Label[];
  private overhead: THREE.Group;
  private bloom: Bloom | null = null;
  private governor: Governor;
  private observers: { disconnect(): void }[] = [];
  private stop = new AbortController();

  private view: HallView;
  private look: Look;
  private aim: Look;
  /** Orbit around this point in the overview. */
  private pivot = new THREE.Vector3();
  private travel: Travel | null = null;
  private house = { now: 1, goal: 1 };
  private lights: RoomLight;
  private rig!: {
    sky: THREE.HemisphereLight;
    lamps: THREE.DirectionalLight;
    key: THREE.SpotLight;
    spill: THREE.PointLight;
    washes: THREE.MeshBasicMaterial[];
  };
  private ready = false;
  /** The last click, to tell a double click by. */
  private clicked = { index: -1, time: 0, changed: false };
  private frame = 0;
  private last = 0;
  private moving = false;
  private shown = true;
  private dead = false;
  private counted = {
    frames: 0,
    calls: 0,
    triangles: 0,
    times: [] as number[],
  };

  constructor(
    private host: HTMLElement,
    private options: HallOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.canvas = this.renderer.domElement;
    this.canvas.setAttribute("role", "img");
    this.canvas.tabIndex = 0;
    this.canvas.style.cssText =
      "display:block;width:100%;height:100%;outline-offset:-3px;visibility:hidden";
    const gl = this.renderer.getContext();
    const names = gl.getExtension("WEBGL_debug_renderer_info");
    const software =
      !!names &&
      /swiftshader|llvmpipe|software|basic render/i.test(
        String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)),
      );
    this.governor = new Governor(software || options.light ? "low" : "medium");
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false;

    this.seats = options.seats;
    this.seats.forEach((seat, index) => this.index.set(seat.id, index));
    this.layout = layoutHall(this.seats, options.room, options.sections);
    this.dims = measure(this.layout, options.room);

    const kit = new Kit(this.bin);
    this.lights = furnish(kit, this.layout, this.dims, options.accent);
    const { room, overhead, washes } = kit.build();
    this.overhead = overhead;
    this.scene.add(room, overhead);
    this.scene.background = new THREE.Color(this.lights.background);
    if (options.room === "sports") {
      // Seen from behind a deep stand, the pitch is further away.
      const deep = Math.max(0, this.layout.back - 20);
      this.scene.fog = new THREE.Fog(
        this.lights.background,
        34 + deep,
        78 + deep,
      );
    }
    if (options.room === "sports") this.addSky();
    this.addScreen();
    if (options.room === "sports") this.addPitch();
    this.addBeams(this.lights.beams);
    this.addLamps(this.lights.lamps);
    this.addLights(washes);

    const chosenColor = new THREE.Color(options.ink.chosen);
    this.field = new SeatField(
      this.bin,
      this.layout,
      this.seats.map((seat) => ({
        fabric: new THREE.Color(
          options.colors.get(seat.category_id) ?? "#a8434a",
        ),
        chosen: chosenColor,
      })),
      this.states(this.seats, options.chosen),
    );
    this.scene.add(this.field.group);
    this.labels = new Labels(this.bin, {
      text: options.ink.text,
      tag: options.ink.chosen,
      onTag: options.ink.onChosen,
    });
    this.scene.add(this.labels.mesh);
    this.signs = rowSigns(this.layout);
    this.write();

    this.view = options.view;
    this.look = this.aim = this.lookOf(this.poseOf(options.view));
    this.resize();
    host.appendChild(this.canvas);
    this.setQuality(this.governor.level);
    this.settle(options.view);
    this.listen();
    this.prepare();
  }

  // ---- what others may ask for ----

  /** New availability. Seats change in place; nothing is rebuilt. */
  update(seats: HallSeat[], chosen: ReadonlySet<string>) {
    this.seats = seats;
    this.options.chosen = chosen;
    if (this.field.update(this.states(seats, chosen))) {
      this.write();
      if (this.options.still) this.field.tick(1);
      this.renderer.shadowMap.needsUpdate = true;
      this.wake();
    }
  }
  point(id: string | null) {
    if (this.field.point(id === null ? -1 : (this.index.get(id) ?? -1)))
      this.wake();
  }
  show(view: HallView) {
    if (view.kind === "tour") return this.tour();
    if (view.kind === "seat" && !this.index.has(view.id)) return;
    this.view = view;
    // A click before this and one after it are not a double click.
    this.clicked.index = -1;
    if (view.kind !== "seat") this.labels.showTags(true);
    this.go(this.poseOf(view), () => this.settle(view));
    this.options.onView?.(view);
  }
  setHouse(up: boolean) {
    this.house.goal = up ? 1 : 0;
    if (this.options.still) this.house.now = this.house.goal;
    this.dim();
    this.wake();
  }
  /** Shows this seat's view beside the live one. */
  pin(id: string | null) {
    const spot =
      id === null ? undefined : this.layout.spots[this.index.get(id) ?? -1];
    this.pinned = spot ? new THREE.PerspectiveCamera(50, 1, 0.08, 140) : null;
    if (spot && this.pinned) {
      const pose = seatPose(spot, this.dims, 1);
      this.pinned.position.copy(vector(pose.eye));
      this.pinned.quaternion.copy(facing(pose));
    }
    this.resize();
    if (!this.travel) {
      const pose = this.poseOf(this.view);
      this.look = { ...this.look, fov: pose.fov };
      this.aim = { ...this.aim, fov: pose.fov };
      this.place();
    }
    this.wake();
  }
  /** Turns or moves the camera as if it had been dragged this far. */
  turn(dx: number, dy: number) {
    this.interrupt();
    this.drag(dx, dy);
    this.wake();
  }
  zoom(factor: number) {
    this.interrupt();
    const least = this.view.kind === "top" ? 14 : 26;
    this.aim = {
      ...this.aim,
      fov: clamp(this.aim.fov * factor, least, 88),
    };
    this.wake();
  }
  /** Where the camera is. */
  eye() {
    return this.camera.position.toArray();
  }
  fov() {
    return this.camera.fov;
  }
  idOf(name: string) {
    return this.seats.find(
      ({ section, label }) => name === label || name === `${section} ${label}`,
    )?.id;
  }
  stats() {
    return {
      ...this.counted,
      quality: this.governor.level,
      memory: { ...this.renderer.info.memory },
      busy: this.moving || !this.counted.frames,
    };
  }
  /** For measuring: hold one quality level. */
  hold(level: Quality) {
    this.governor.add = () => null;
    this.governor.level = level;
    this.setQuality(level);
  }
  dispose() {
    if (this.dead) return this.renderer.info.memory;
    this.dead = true;
    cancelAnimationFrame(this.frame);
    this.stop.abort();
    this.observers.forEach((observer) => observer.disconnect());
    this.bloom?.dispose();
    this.rig.key.dispose();
    this.scene.environment?.dispose();
    this.bin.empty();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    const left = { ...this.renderer.info.memory };
    this.renderer.forceContextLoss();
    this.canvas.remove();
    return left;
  }

  // ---- building ----

  /** Lets the browser compile the shaders beside the page. The first draw would
      otherwise stop everything for up to a second. */
  private prepare() {
    const waiting = this.renderer.compile(this.scene, this.camera);
    const check = () => {
      if (this.dead) return;
      for (const material of waiting) {
        const { currentProgram } = this.renderer.properties.get(material) as {
          currentProgram?: { isReady(): boolean };
        };
        if (currentProgram?.isReady() ?? true) waiting.delete(material);
      }
      if (waiting.size) {
        setTimeout(check, 16);
        return;
      }
      this.ready = true;
      this.wake();
    };
    check();
  }

  private states(seats: HallSeat[], chosen: ReadonlySet<string>) {
    return seats.map((seat) => ({
      taken: !seat.available && !chosen.has(seat.id),
      chosen: chosen.has(seat.id),
    }));
  }
  private write() {
    const tags = chosenRuns(this.seats, this.options.chosen).map(
      ({ text, first, last }): Label => {
        const [a, b] = [this.layout.spots[first], this.layout.spots[last]];
        return {
          text,
          x: (a.x + b.x) / 2,
          y: a.y + 1.42,
          z: (a.z + b.z) / 2,
          size: 0.38,
          tag: true,
        };
      },
    );
    // Free ones only: the mark says where somebody can still sit.
    const marks = this.seats.flatMap((seat, index): Label[] => {
      if (!seat.accessible || !seat.available) return [];
      if (this.options.chosen.has(seat.id)) return [];
      const { x, y, z } = this.layout.spots[index];
      return [{ text: accessLabel, x, y: y + 1.32, z, size: 0.36 }];
    });
    // The chosen seats first: if there were ever too many labels, a letter or a
    // mark should go missing.
    this.labels.set([...tags, ...this.signs, ...marks]);
  }
  private addScreen() {
    const { screen, room } = this.dims;
    const material = this.bin.add(
      new THREE.MeshBasicMaterial({ toneMapped: false }),
    );
    const paint = (poster: HTMLImageElement | null) => {
      const { surface, average } = screenPicture(poster, this.options.accent);
      material.map = this.bin.add(screenTexture(surface));
      // Bright enough to lead the room, not so bright that faces wash out.
      material.color.setScalar(room === "comedy" ? 0.8 : 0.94);
      material.needsUpdate = true;
      if (average && this.rig)
        // Half white, so that seats keep the colour of their price.
        this.rig.spill.color
          .set("#ffffff")
          .multiplyScalar(0.3)
          .lerp(average.multiplyScalar(1.6), 0.5);
    };
    paint(null);
    const plane = new THREE.Mesh(
      this.bin.add(new THREE.PlaneGeometry(screen.width, screen.height)),
      material,
    );
    plane.position.set(
      0,
      screen.y,
      screen.z + (room === "auditorium" ? 0.2 : 0.02),
    );
    this.scene.add(plane);
    if (!this.options.poster) return;
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      if (this.dead) return;
      paint(image);
      this.wake();
    };
    image.src = this.options.poster;
  }
  /** Dusk: a last band of light behind the trees. */
  private addSky() {
    const dome = this.bin.add(new THREE.SphereGeometry(90, 24, 16));
    const position = dome.getAttribute("position");
    const colors = new Float32Array(position.count * 3);
    const [low, high] = [
      new THREE.Color("#3b5673"),
      new THREE.Color("#060c18"),
    ];
    const color = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const up = clamp(position.getY(i) / 45, 0, 1);
      color
        .copy(low)
        .lerp(high, up ** 0.55)
        .toArray(colors, i * 3);
    }
    dome.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const sky = new THREE.Mesh(
      dome,
      this.bin.add(
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.BackSide,
          fog: false,
          depthWrite: false,
        }),
      ),
    );
    sky.renderOrder = -1;
    this.scene.add(sky);
  }
  private addPitch() {
    const { half, front, back } = this.dims.stage;
    const [wide, deep] = [half * 2, front - back];
    const pitch = new THREE.Mesh(
      this.bin.add(new THREE.PlaneGeometry(wide, deep)),
      this.bin.add(
        new THREE.MeshStandardMaterial({
          map: this.bin.add(pitchTexture(wide / deep)),
          roughness: 0.95,
        }),
      ),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(0, 0.005, (front + back) / 2);
    pitch.receiveShadow = true;
    this.scene.add(pitch);
  }
  /** Cones of lit air: bright at the lamp, gone at the floor, soft at the rim. */
  private addBeams(beams: Beam[]) {
    if (!beams.length) return;
    const points: number[] = [];
    const normals: number[] = [];
    const paint: number[] = [];
    const sides = 20;
    for (const beam of beams) {
      const from = vector(beam.from);
      const along = vector(beam.to).sub(from);
      const turn = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        along.clone().normalize(),
      );
      const length = along.length();
      const color = new THREE.Color(beam.color);
      const at = (side: number, end: number) => {
        const angle = (side / sides) * Math.PI * 2;
        const radius = end ? beam.radius : 0.06;
        const out = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
        const point = out
          .clone()
          .multiplyScalar(radius)
          .setZ(end * length);
        points.push(...point.applyQuaternion(turn).add(from).toArray());
        normals.push(...out.applyQuaternion(turn).toArray());
        paint.push(color.r, color.g, color.b, beam.strength * (1 - end));
      };
      for (let side = 0; side < sides; side++) {
        at(side, 0);
        at(side, 1);
        at(side + 1, 1);
        at(side, 0);
        at(side + 1, 1);
        at(side + 1, 0);
      }
    }
    const shape = this.bin.add(new THREE.BufferGeometry());
    shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    shape.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    shape.setAttribute("paint", new THREE.Float32BufferAttribute(paint, 4));
    const material = this.bin.add(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute vec4 paint;
          varying vec4 vPaint;
          varying vec3 vNormal;
          varying vec3 vToEye;
          void main() {
            vPaint = paint;
            vec4 seen = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalMatrix * normal;
            vToEye = -seen.xyz;
            gl_Position = projectionMatrix * seen;
          }`,
        fragmentShader: `
          varying vec4 vPaint;
          varying vec3 vNormal;
          varying vec3 vToEye;
          void main() {
            float rim = abs(dot(normalize(vNormal), normalize(vToEye)));
            float near = smoothstep(0.6, 2.4, length(vToEye));
            gl_FragColor = vec4(vPaint.rgb, 1.0) * vPaint.a * rim * rim * near;
            #include <colorspace_fragment>
          }`,
      }),
    );
    const mesh = new THREE.Mesh(shape, material);
    mesh.renderOrder = 4;
    this.overhead.add(mesh);
  }
  /** Glare around each lamp: flat discs that face the camera. */
  private addLamps(lamps: Lamp[]) {
    if (!lamps.length) return;
    const points = this.bin.add(new THREE.InstancedBufferGeometry());
    const plane = new THREE.PlaneGeometry(1, 1);
    points.setIndex(plane.index);
    points.setAttribute("position", plane.getAttribute("position"));
    points.setAttribute("uv", plane.getAttribute("uv"));
    const color = new THREE.Color();
    points.setAttribute(
      "place",
      new THREE.InstancedBufferAttribute(
        Float32Array.from(
          lamps.flatMap(({ at, size }) => [at.x, at.y, at.z, size]),
        ),
        4,
      ),
    );
    points.setAttribute(
      "tint",
      new THREE.InstancedBufferAttribute(
        Float32Array.from(
          lamps.flatMap((lamp) => color.set(lamp.color).toArray()),
        ),
        3,
      ),
    );
    points.instanceCount = lamps.length;
    const material = this.bin.add(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute vec4 place;
          attribute vec3 tint;
          varying vec2 vUv;
          varying vec3 vTint;
          void main() {
            vUv = uv;
            vTint = tint;
            vec4 middle = modelViewMatrix * vec4(place.xyz, 1.0);
            middle.xy += position.xy * place.w;
            // Slightly forward, so the lamp itself does not cut it in half.
            middle.xyz *= 1.0 - 0.14 / length(middle.xyz);
            gl_Position = projectionMatrix * middle;
          }`,
        fragmentShader: `
          varying vec2 vUv;
          varying vec3 vTint;
          void main() {
            float soft = max(0.0, 1.0 - length(vUv - 0.5) * 2.0);
            gl_FragColor = vec4(vTint * soft * soft * soft * 0.75, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    const mesh = new THREE.Mesh(points, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    this.overhead.add(mesh);
  }
  private addLights(washes: THREE.MeshBasicMaterial[]) {
    const { key, more, house, spill } = this.lights;
    const spot = (from: typeof key) => {
      const light = new THREE.SpotLight(
        from.color,
        from.power,
        0,
        from.angle,
        0.55,
        2,
      );
      light.position.copy(vector(from.from));
      light.target.position.copy(vector(from.to));
      this.scene.add(light, light.target);
      return light;
    };
    const main = spot(key);
    main.castShadow = true;
    main.shadow.mapSize.set(2048, 2048);
    main.shadow.camera.near = 0.5;
    main.shadow.camera.far = 60;
    main.shadow.bias = -0.0004;
    main.shadow.normalBias = 0.025;
    main.shadow.radius = 4;
    more.forEach(spot);
    const sky = new THREE.HemisphereLight(house.sky, house.ground, house.power);
    const { screen } = this.dims;
    const glow = new THREE.PointLight(
      new THREE.Color("#ffffff").lerp(
        new THREE.Color(this.options.accent),
        0.3,
      ),
      spill,
      0,
      2,
    );
    // In front of the picture, so that the first rows are not burnt out.
    glow.position.set(0, screen.y, screen.z + Math.min(3, screen.height * 0.5));
    // Lamps over the seats. They come from behind, so the backs of the seats are
    // lit and the stage keeps its own light.
    const lamps = new THREE.DirectionalLight(house.sky, 0);
    lamps.position.set(-2, 7, 9);
    this.scene.add(sky, glow, lamps);
    this.rig = { sky, lamps, key: main, spill: glow, washes };

    // What metal and polished wood reflect: a dark room with a few bright panels.
    const small = new THREE.Scene();
    const panel = (
      color: THREE.ColorRepresentation,
      power: number,
      size: [number, number, number],
      at: [number, number, number],
    ) => {
      const mesh = new THREE.Mesh(
        this.bin.add(new THREE.BoxGeometry(...size)),
        this.bin.add(
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(color).multiplyScalar(power),
          }),
        ),
      );
      mesh.position.set(...at);
      small.add(mesh);
    };
    small.background = new THREE.Color(house.ground).multiplyScalar(0.25);
    panel(house.sky, 5, [6, 0.1, 3], [0, 5, 2]);
    panel(key.color, 9, [5, 1.6, 0.1], [0, 3, -6]);
    panel(this.options.accent, 3, [0.1, 3, 5], [-6, 1, 0]);
    panel(house.sky, 2, [0.1, 3, 5], [6, 1, 1]);
    const generator = new THREE.PMREMGenerator(this.renderer);
    const target = generator.fromScene(small, 0.05, 0.1, 40);
    this.bin.add(target);
    generator.dispose();
    this.scene.environment = target.texture;
    this.dim();
  }
  private dim() {
    if (!this.rig) return;
    const level = this.lights.down + (1 - this.lights.down) * this.house.now;
    this.rig.sky.intensity = this.lights.house.power * 0.72 * level;
    this.rig.lamps.intensity = this.lights.house.power * 0.42 * level;
    this.scene.environmentIntensity = 0.5 * level + 0.06;
    for (const wash of this.rig.washes)
      wash.color.setScalar(0.45 + 0.55 * this.house.now);
  }

  // ---- quality ----

  private setQuality(level: Quality) {
    this.renderer.setPixelRatio(
      level === "low"
        ? 1
        : Math.min(devicePixelRatio, level === "high" ? 2 : 1.5),
    );
    const shadows = level !== "low";
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows;
      this.scene.traverse((item) => {
        const { material } = item as THREE.Mesh;
        if (material && !Array.isArray(material)) material.needsUpdate = true;
      });
    }
    this.field.shade.visible = shadows;
    this.renderer.shadowMap.needsUpdate = true;
    if (level === "high") this.bloom ??= new Bloom();
    else {
      this.bloom?.dispose();
      this.bloom = null;
    }
    this.resize();
    this.wake();
  }

  // ---- the camera ----

  /** Two views stand side by side, or above each other in a narrow hall. The
      labels in seat-preview.tsx change over at the same width. */
  private get beside() {
    return this.host.clientWidth >= 560;
  }
  private get aspect() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return 1.6;
    if (!this.pinned) return width / height;
    return this.beside ? width / 2 / height : width / (height / 2);
  }
  private poseOf(view: HallView): Pose {
    if (view.kind === "seat") {
      const spot = this.layout.spots[this.index.get(view.id) ?? 0];
      return seatPose(spot, this.dims, this.aspect);
    }
    if (view.kind === "section") {
      const zone =
        this.layout.zones.find(({ name }) => name === view.name) ??
        this.layout.zones[0];
      return sectionPose(zone, this.dims, this.layout, this.aspect);
    }
    return presetPose(
      view.kind === "tour" ? "overview" : view.kind,
      this.dims,
      this.layout,
      this.aspect,
    );
  }
  private lookOf({ eye, at, up, fov }: Pose): Look {
    const [dx, dy, dz] = [at.x - eye.x, at.y - eye.y, at.z - eye.z];
    return up.z
      ? { eye, yaw: 0, pitch: -Math.PI / 2, fov }
      : {
          eye,
          yaw: Math.atan2(-dx, -dz),
          pitch: Math.atan2(dy, Math.hypot(dx, dz)),
          fov,
        };
  }
  /** The camera has arrived; free movement starts from here. */
  private settle(view: HallView) {
    const pose = this.poseOf(view);
    this.labels.showTags(view.kind !== "seat");
    this.look = this.lookOf(pose);
    this.aim = { ...this.look };
    if (view.kind === "overview" || view.kind === "tour") {
      const { back, top } = this.layout;
      this.pivot.set(0, top * 0.45 + 0.5, (back + 3.5) / 2);
    }
    this.place();
  }
  private go(pose: Pose, then?: () => void) {
    const from = this.camera.position;
    if (this.options.still) {
      this.travel = null;
      then?.();
      this.wake();
      return;
    }
    this.travel = {
      path: flight(
        { x: from.x, y: from.y, z: from.z },
        pose.eye,
        this.dims,
        this.layout,
      ),
      from: this.camera.quaternion.clone(),
      to: facing(pose),
      fov: [this.camera.fov, pose.fov],
      start: 0,
      length: flightTime(from, pose.eye),
      then,
    };
    this.wake();
  }
  private tour() {
    if (this.options.still) return;
    this.view = { kind: "tour" };
    this.labels.showTags(true);
    this.options.onView?.(this.view);
    const stops = tourStops(this.dims, this.layout, this.aspect);
    const leg = (index: number) => {
      if (this.view.kind !== "tour") return;
      if (index === stops.length) {
        this.settle({ kind: "overview" });
        this.view = { kind: "overview" };
        this.options.onView?.(this.view);
        return;
      }
      this.go(stops[index], () => leg(index + 1));
      this.travel!.length = 20_000 / (stops.length - 1);
    };
    // The first stop is where most tours begin anyway, so go straight on.
    leg(1);
  }
  /** Any input takes the camera back from a tour. A flight to a seat goes on:
      stopped halfway, the picture would not be the view it says it is. */
  private interrupt() {
    if (this.view.kind !== "tour") return;
    this.travel = null;
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(
      this.camera.quaternion,
    );
    const { x, y, z } = this.camera.position;
    this.look = {
      eye: { x, y, z },
      yaw: Math.atan2(-ahead.x, -ahead.z),
      pitch: Math.asin(clamp(ahead.y, -1, 1)),
      fov: this.camera.fov,
    };
    this.aim = { ...this.look };
    // Keep turning around whatever was in the middle of the picture.
    this.pivot
      .copy(this.camera.position)
      .addScaledVector(ahead, Math.max(4, this.dims.halfWidth));
    this.pivot.y = Math.max(0.5, this.pivot.y);
    this.view = { kind: "overview" };
    this.options.onView?.(this.view);
  }
  /** Two fingers move the overview over the floor. */
  private slide(dx: number, dy: number) {
    if (this.view.kind !== "overview") return this.drag(dx, dy);
    const { eye, yaw, fov } = this.aim;
    const step =
      (((fov * Math.PI) / 180) * this.pivot.distanceTo(vector(eye))) /
      Math.max(1, this.host.clientHeight);
    const move = new THREE.Vector3(-dx * step, 0, -dy * step).applyEuler(
      new THREE.Euler(0, yaw, 0),
    );
    const { halfWidth, back } = this.layout;
    const x = clamp(this.pivot.x + move.x, -halfWidth, halfWidth);
    const z = clamp(this.pivot.z + move.z, this.dims.stage.front - 2, back);
    const moved = {
      x: eye.x + x - this.pivot.x,
      y: eye.y,
      z: eye.z + z - this.pivot.z,
    };
    this.pivot.setX(x).setZ(z);
    this.aim = { ...this.aim, eye: keepInside(moved, this.dims, this.layout) };
  }
  private drag(dx: number, dy: number) {
    const scale =
      (this.aim.fov * Math.PI) / 180 / Math.max(1, this.host.clientHeight);
    const { kind } = this.view;
    if (kind === "top") {
      const { eye } = this.aim;
      const step = scale * (eye.y - 1);
      const { halfWidth, back } = this.layout;
      this.aim = {
        ...this.aim,
        eye: {
          x: clamp(eye.x - dx * step, -halfWidth, halfWidth),
          y: eye.y,
          z: clamp(eye.z - dy * step, this.dims.stage.front - 2, back),
        },
      };
      return;
    }
    if (kind === "overview") {
      const next = {
        yaw: this.aim.yaw - dx * 0.0052,
        pitch: clamp(this.aim.pitch - dy * 0.004, -1.25, 0.05),
      };
      const distance = this.pivot.distanceTo(vector(this.aim.eye));
      const back = new THREE.Vector3(0, 0, clamp(distance, 4, 40)).applyEuler(
        new THREE.Euler(next.pitch, next.yaw, 0, "YXZ"),
      );
      const eye = keepInside(
        this.pivot.clone().add(back),
        this.dims,
        this.layout,
      );
      // Where a wall or a head stops the camera, it keeps looking at the pivot.
      const { x, y, z } = this.pivot;
      this.aim = {
        ...this.aim,
        ...this.lookOf({
          eye,
          at: { x, y, z },
          up: { x: 0, y: 1, z: 0 },
          fov: this.aim.fov,
        }),
      };
      return;
    }
    // Sitting or standing: a head turns so far and no further.
    const rest = this.lookOf(this.poseOf(this.view));
    let yaw = this.aim.yaw + dx * scale;
    const off = Math.atan2(Math.sin(yaw - rest.yaw), Math.cos(yaw - rest.yaw));
    yaw = rest.yaw + clamp(off, -1.45, 1.45);
    this.aim = {
      ...this.aim,
      yaw,
      pitch: clamp(this.aim.pitch + dy * scale, -0.75, 0.75),
    };
  }
  private place() {
    const { eye, yaw, pitch, fov } = this.look;
    this.camera.position.set(eye.x, eye.y, eye.z);
    this.camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  // ---- drawing ----

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.bloom?.setSize(this.canvas.width, this.canvas.height);
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    if (this.pinned) {
      this.pinned.aspect = this.aspect;
      this.pinned.fov = seatPose(
        this.layout.spots[0],
        this.dims,
        this.aspect,
      ).fov;
      this.pinned.updateProjectionMatrix();
    }
  }
  private wake() {
    if (this.dead || !this.ready || !this.shown || this.frame) return;
    this.frame = requestAnimationFrame(this.step);
  }
  private step = (now: number) => {
    this.frame = 0;
    const gap = this.moving ? now - this.last : 0;
    this.last = now;
    const seconds = Math.min(0.05, (gap || 16) / 1000);
    let more = this.fly(now);
    if (!this.travel) {
      const pull = this.options.still ? 1 : 1 - Math.exp(-seconds * 13);
      const { look, aim } = this;
      const near = (a: number, b: number) =>
        Math.abs(b - a) < 0.0004 ? b : a + (b - a) * pull;
      this.look = {
        eye: {
          x: near(look.eye.x, aim.eye.x),
          y: near(look.eye.y, aim.eye.y),
          z: near(look.eye.z, aim.eye.z),
        },
        yaw:
          look.yaw +
          near(
            0,
            Math.atan2(
              Math.sin(aim.yaw - look.yaw),
              Math.cos(aim.yaw - look.yaw),
            ),
          ),
        pitch: near(look.pitch, aim.pitch),
        fov: near(look.fov, aim.fov),
      };
      const { eye, yaw, pitch, fov } = this.look;
      if (
        eye.x !== aim.eye.x ||
        eye.y !== aim.eye.y ||
        eye.z !== aim.eye.z ||
        Math.abs(Math.sin((yaw - aim.yaw) / 2)) > 0.0003 ||
        pitch !== aim.pitch ||
        fov !== aim.fov
      )
        more = true;
      this.place();
    }
    if (this.house.now !== this.house.goal) {
      const change = seconds / 0.95;
      this.house.now += clamp(
        this.house.goal - this.house.now,
        -change,
        change,
      );
      this.dim();
      more = true;
    }
    if (this.field.tick(seconds)) {
      this.renderer.shadowMap.needsUpdate = true;
      more = true;
    }
    this.draw();
    if (gap) {
      this.counted.times.push(gap);
      if (this.counted.times.length > 900) this.counted.times.shift();
      const level = this.governor.add(gap);
      if (level) this.setQuality(level);
    }
    this.moving = more;
    if (more) this.wake();
    else this.governor.rest();
  };
  private fly(now: number) {
    const travel = this.travel;
    if (!travel) return false;
    travel.start ||= now;
    const t = Math.min(1, (now - travel.start) / travel.length);
    const eased = ease(t);
    const { x, y, z } = travel.path(eased);
    this.camera.position.set(x, y, z);
    this.camera.quaternion.slerpQuaternions(travel.from, travel.to, eased);
    this.camera.fov = travel.fov[0] + (travel.fov[1] - travel.fov[0]) * eased;
    this.camera.updateProjectionMatrix();
    if (t === 1) {
      this.travel = null;
      travel.then?.();
    }
    return true;
  }
  private draw() {
    const { renderer, info } = {
      renderer: this.renderer,
      info: this.renderer.info,
    };
    info.reset();
    const hide = (camera: THREE.Camera) => {
      this.overhead.visible = camera.position.y < this.dims.rig - 0.15;
    };
    if (this.pinned) {
      const { clientWidth: width, clientHeight: height } = this.host;
      const { beside } = this;
      renderer.setScissorTest(true);
      const part = (camera: THREE.Camera, second: boolean) => {
        const [w, h] = beside ? [width / 2, height] : [width, height / 2];
        const x = beside && second ? w : 0;
        const y = !beside && !second ? h : 0;
        renderer.setViewport(x, y, w, h);
        renderer.setScissor(x, y, w, h);
        hide(camera);
        renderer.render(this.scene, camera);
      };
      part(this.pinned, false);
      part(this.camera, true);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
    } else {
      hide(this.camera);
      renderer.render(this.scene, this.camera);
    }
    this.bloom?.render(renderer);
    if (!this.counted.frames++) {
      this.canvas.style.visibility = "";
      this.options.onDrawn?.();
    }
    this.counted.calls = info.render.calls;
    this.counted.triangles = info.render.triangles;
  }

  // ---- input ----

  private seatAt(clientX: number, clientY: number) {
    const box = this.canvas.getBoundingClientRect();
    let [x, y, w, h] = [
      clientX - box.left,
      clientY - box.top,
      box.width,
      box.height,
    ];
    if (this.pinned) {
      if (this.beside) {
        w /= 2;
        x -= w;
      } else {
        h /= 2;
        y -= h;
      }
      if (x < 0 || y < 0) return -1;
    }
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2),
      this.camera,
    );
    ray.near = 0.7;
    return ray.intersectObject(this.field.target)[0]?.instanceId ?? -1;
  }
  /** Where the middle of a seat is, in pixels from the corner of the canvas. */
  where(id: string) {
    const { x, y, z } = this.layout.spots[this.index.get(id) ?? 0];
    const point = new THREE.Vector3(x, y + 0.75, z).project(this.camera);
    const { clientWidth: width, clientHeight: height } = this.host;
    const beside = !!this.pinned && this.beside;
    const below = !!this.pinned && !beside;
    const [w, h] = [beside ? width / 2 : width, below ? height / 2 : height];
    return {
      x: (beside ? w : 0) + ((point.x + 1) / 2) * w,
      y: (below ? h : 0) + ((1 - point.y) / 2) * h,
    };
  }
  private listen() {
    const { canvas } = this;
    const options = { signal: this.stop.signal };
    // Swiping up and down still scrolls the page past the hall.
    canvas.style.touchAction = "pan-y";
    const fingers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let turning = false;
    let hovered = -1;
    const hover = (index: number) => {
      canvas.style.cursor = index >= 0 ? "pointer" : "grab";
      if (index === hovered) return;
      hovered = index;
      if (this.field.point(index)) this.wake();
      this.options.onHover?.(
        index < 0
          ? null
          : { id: this.seats[index].id, ...this.where(this.seats[index].id) },
      );
    };
    canvas.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button) return;
        fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (fingers.size === 1) {
          moved = 0;
          turning = false;
        }
        this.interrupt();
        canvas.setPointerCapture(event.pointerId);
      },
      options,
    );
    canvas.addEventListener(
      "pointermove",
      (event) => {
        const finger = fingers.get(event.pointerId);
        if (!finger) {
          if (event.pointerType === "mouse")
            hover(this.travel ? -1 : this.seatAt(event.clientX, event.clientY));
          return;
        }
        const [dx, dy] = [event.clientX - finger.x, event.clientY - finger.y];
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved < 6 && fingers.size === 1) return;
        // A finger that starts up or down is about to scroll the page.
        if (event.pointerType === "touch" && fingers.size === 1 && !turning) {
          if (Math.abs(dx) <= Math.abs(dy)) return;
          turning = true;
        }
        hover(-1);
        const others = [...fingers].filter(([id]) => id !== event.pointerId);
        if (others.length) {
          const other = others[0][1];
          const was = Math.hypot(finger.x - other.x, finger.y - other.y);
          const now = Math.hypot(
            event.clientX - other.x,
            event.clientY - other.y,
          );
          if (now > 10) this.zoom(clamp(was / now, 0.8, 1.25));
          this.slide(dx / 2, dy / 2);
        } else this.drag(dx, dy);
        finger.x = event.clientX;
        finger.y = event.clientY;
        this.wake();
      },
      options,
    );
    // `pan-y` would also let two fingers scroll the page.
    canvas.addEventListener(
      "touchmove",
      (event) => {
        if (event.touches.length > 1 && event.cancelable)
          event.preventDefault();
      },
      { ...options, passive: false },
    );
    const end = (event: PointerEvent) => {
      const alone = fingers.size === 1;
      if (!fingers.delete(event.pointerId)) return;
      if (event.type === "pointercancel" || !alone || moved >= 6) return;
      const index = this.seatAt(event.clientX, event.clientY);
      if (index < 0) return;
      const { id } = this.seats[index];
      const again =
        this.clicked.index === index &&
        event.timeStamp - this.clicked.time < 350;
      if (again) {
        // The first click has already picked or let go. Sitting down in a seat
        // should leave it as it was before both.
        if (this.clicked.changed) this.options.onPick?.(id);
        this.clicked.index = -1;
        this.options.onSit?.(id);
        return;
      }
      this.clicked = {
        index,
        time: event.timeStamp,
        changed: this.options.onPick?.(id) ?? false,
      };
    };
    canvas.addEventListener("pointerup", end, options);
    canvas.addEventListener("pointercancel", end, options);
    canvas.addEventListener(
      "pointerleave",
      () => fingers.size || hover(-1),
      options,
    );
    canvas.addEventListener(
      "wheel",
      (event) => {
        // A plain wheel scrolls the page. Pinching a trackpad sends this one.
        if (!event.ctrlKey) return;
        event.preventDefault();
        this.zoom(clamp(1 + event.deltaY * 0.01, 0.85, 1.18));
      },
      { ...options, passive: false },
    );
    canvas.addEventListener(
      "webglcontextlost",
      (event) => {
        event.preventDefault();
        if (!this.dead) this.options.onLost?.();
      },
      options,
    );
    const visible = { page: !document.hidden, view: true };
    const show = () => {
      this.shown = visible.page && visible.view;
      this.moving = false;
      if (this.shown) this.wake();
      else {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
      }
    };
    document.addEventListener(
      "visibilitychange",
      () => {
        visible.page = !document.hidden;
        show();
      },
      options,
    );
    const seen = new IntersectionObserver((entries) => {
      // A slow page can deliver leaving and coming back together.
      visible.view = entries.at(-1)!.isIntersecting;
      show();
    });
    seen.observe(this.host);
    const sized = new ResizeObserver(() => {
      this.resize();
      if (!this.travel) {
        const fov = this.poseOf(this.view).fov;
        this.look = { ...this.look, fov };
        this.aim = { ...this.aim, fov };
        this.place();
      }
      this.wake();
    });
    sized.observe(this.host);
    this.observers.push(seen, sized);
  }
}
