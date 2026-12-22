import * as THREE from "three";
import { accessMark } from "@/lib/access-mark";
import type { Bin } from "./kit";

const columns = 8;
const rows = 8;
const cell = 128;
const most = 480;
export type Label = {
  text: string;
  x: number;
  y: number;
  z: number;
  /** Height in metres. */
  size: number;
  /** A chosen seat's label is a filled tag. */
  tag?: boolean;
};
/** The text of a label that is the mark of an accessible seat instead. */
export const accessLabel = " ";

/** All the writing in the hall: one draw call that always faces the camera. */
export class Labels {
  readonly mesh: THREE.Mesh<
    THREE.InstancedBufferGeometry,
    THREE.ShaderMaterial
  >;
  private surface = document.createElement("canvas");
  private texture: THREE.CanvasTexture;
  private places = new THREE.InstancedBufferAttribute(
    new Float32Array(most * 4),
    4,
  );
  private cells = new THREE.InstancedBufferAttribute(
    new Float32Array(most * 3),
    3,
  );

  constructor(
    bin: Bin,
    private colors: { text: string; tag: string; onTag: string },
  ) {
    this.surface.width = columns * cell;
    this.surface.height = (rows * cell) / 2;
    this.texture = bin.add(new THREE.CanvasTexture(this.surface));
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const plane = new THREE.PlaneGeometry(2, 1);
    const geometry = bin.add(new THREE.InstancedBufferGeometry());
    geometry.setIndex(plane.index);
    geometry.setAttribute("position", plane.getAttribute("position"));
    geometry.setAttribute("uv", plane.getAttribute("uv"));
    geometry.setAttribute("place", this.places);
    geometry.setAttribute("cell", this.cells);
    geometry.instanceCount = 0;
    const material = bin.add(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { map: { value: this.texture }, tags: { value: 1 } },
        vertexShader: `
          attribute vec4 place;
          // Column and row in the drawing, and 1 for a tag.
          attribute vec3 cell;
          uniform float tags;
          varying vec2 spot;
          varying float shown;
          void main() {
            spot = (cell.xy + uv) / vec2(${columns}.0, ${rows}.0);
            vec4 middle = modelViewMatrix * vec4(place.xyz, 1.0);
            // Never smaller than can be read, never larger than it should be.
            float size = place.w * clamp(-middle.z / 11.0, 0.75, 1.6);
            // Rows seen from a low angle are close together, so their letters
            // shrink, and the smallest go.
            vec3 up = normalMatrix * vec3(0.0, 1.0, 0.0);
            float down = abs(dot(up, normalize(middle.xyz)));
            size = mix(min(size, 0.2 + 0.6 * down), size, cell.z);
            float tall = projectionMatrix[1][1] / max(0.1, -middle.z);
            size = min(size, 0.15 / tall);
            shown = mix(smoothstep(0.03, 0.042, size * tall), tags, cell.z);
            middle.xy += position.xy * size;
            gl_Position = projectionMatrix * middle;
          }`,
        fragmentShader: `
          uniform sampler2D map;
          varying vec2 spot;
          varying float shown;
          void main() {
            gl_FragColor = texture2D(map, spot);
            gl_FragColor.a *= shown;
            if (gl_FragColor.a < 0.02) discard;
            #include <colorspace_fragment>
          }`,
      }),
    );
    // Keep the writing as drawn: no tone mapping.
    material.toneMapped = false;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }
  private mark(draw: CanvasRenderingContext2D, x: number, y: number) {
    const { head, lines } = accessMark;
    draw.save();
    draw.translate(x, y);
    draw.fillStyle = this.colors.text;
    draw.beginPath();
    draw.arc(0, 0, cell / 4 - 3, 0, Math.PI * 2);
    draw.fill();
    draw.scale(1.75, 1.75);
    draw.translate(-12.4, -12.4);
    draw.fillStyle = draw.strokeStyle = this.colors.onTag;
    draw.lineWidth = 2.4;
    draw.lineCap = draw.lineJoin = "round";
    draw.beginPath();
    draw.arc(head.x, head.y, head.r, 0, Math.PI * 2);
    draw.fill();
    draw.stroke(new Path2D(lines));
    draw.restore();
  }
  /** Tags would hide part of the stage from someone in a seat. */
  showTags(shown: boolean) {
    this.mesh.material.uniforms.tags.value = shown ? 1 : 0;
  }
  set(labels: Label[]) {
    const draw = this.surface.getContext("2d")!;
    draw.clearRect(0, 0, this.surface.width, this.surface.height);
    draw.textAlign = "center";
    draw.textBaseline = "middle";
    const seen = new Map<string, number>();
    let count = 0;
    for (const label of labels) {
      const key = `${label.tag ? "#" : ""}${label.text}`;
      let index = seen.get(key);
      if (index === undefined) {
        if (seen.size >= columns * rows || count >= most) break;
        index = seen.size;
        seen.set(key, index);
        const x = (index % columns) * cell;
        const y = (Math.floor(index / columns) * cell) / 2;
        if (label.tag) {
          draw.fillStyle = this.colors.tag;
          draw.beginPath();
          draw.roundRect(x + 14, y + 5, cell - 28, cell / 2 - 10, 14);
          draw.fill();
        }
        if (label.text === accessLabel)
          this.mark(draw, x + cell / 2, y + cell / 4);
        else {
          draw.fillStyle = label.tag ? this.colors.onTag : this.colors.text;
          const size = label.text.length > 4 ? 30 : 40;
          draw.font = `700 ${size}px Geist, Arial, sans-serif`;
          draw.fillText(label.text, x + cell / 2, y + cell / 4 + 2, cell - 34);
        }
      }
      this.places.setXYZW(count, label.x, label.y, label.z, label.size);
      this.cells.setXYZ(
        count,
        index % columns,
        rows - 1 - Math.floor(index / columns),
        label.tag ? 1 : 0,
      );
      count++;
    }
    this.mesh.geometry.instanceCount = count;
    this.places.needsUpdate = this.cells.needsUpdate = true;
    this.texture.needsUpdate = true;
  }
}
