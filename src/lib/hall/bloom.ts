import * as THREE from "three";

const vertexShader = `
  varying vec2 spot;
  void main() {
    spot = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;
/** Light spilling from lamps and the screen. It is added to the finished
    picture, so every other colour stays as it is at the lower levels. */
export class Bloom {
  private copy: THREE.FramebufferTexture | null = null;
  private small = [0, 1].map(
    () => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }),
  );
  private pick = new THREE.ShaderMaterial({
    vertexShader,
    depthTest: false,
    depthWrite: false,
    uniforms: { map: { value: null }, size: { value: new THREE.Vector2() } },
    fragmentShader: `
      uniform sampler2D map;
      uniform vec2 size;
      varying vec2 spot;
      void main() {
        vec3 sum = vec3(0.0);
        for (int x = 0; x < 2; x++)
          for (int y = 0; y < 2; y++)
            sum += texture2D(map, spot + (vec2(x, y) * 2.0 - 1.0) * size).rgb;
        sum *= 0.25;
        float light = max(sum.r, max(sum.g, sum.b));
        gl_FragColor = vec4(sum * smoothstep(0.72, 1.0, light), 1.0);
      }`,
  });
  private blur = new THREE.ShaderMaterial({
    vertexShader,
    depthTest: false,
    depthWrite: false,
    uniforms: { map: { value: null }, step: { value: new THREE.Vector2() } },
    fragmentShader: `
      uniform sampler2D map;
      uniform vec2 step;
      varying vec2 spot;
      void main() {
        vec3 sum = vec3(0.0);
        float all = 0.0;
        for (int i = -7; i <= 7; i++) {
          float far = float(i) / 3.4;
          float weight = exp(-0.5 * far * far);
          sum += texture2D(map, spot + step * float(i)).rgb * weight;
          all += weight;
        }
        gl_FragColor = vec4(sum / all, 1.0);
      }`,
  });
  private add = new THREE.ShaderMaterial({
    vertexShader,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    uniforms: { map: { value: this.small[0].texture } },
    fragmentShader: `
      uniform sampler2D map;
      varying vec2 spot;
      void main() {
        gl_FragColor = vec4(texture2D(map, spot).rgb * 0.34, 1.0);
      }`,
  });
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.add);
  private eye = new THREE.Camera();

  constructor() {
    this.quad.frustumCulled = false;
  }
  setSize(width: number, height: number) {
    this.copy?.dispose();
    this.copy = new THREE.FramebufferTexture(width, height);
    this.copy.minFilter = this.copy.magFilter = THREE.LinearFilter;
    for (const target of this.small)
      target.setSize(Math.ceil(width / 4), Math.ceil(height / 4));
  }
  /** Call after the picture has been drawn on the canvas. */
  render(renderer: THREE.WebGLRenderer) {
    if (!this.copy) return;
    renderer.copyFramebufferToTexture(this.copy);
    const [a, b] = this.small;
    const pass = (
      material: THREE.ShaderMaterial,
      target: THREE.WebGLRenderTarget | null,
    ) => {
      this.quad.material = material;
      renderer.setRenderTarget(target);
      renderer.render(this.quad, this.eye);
    };
    this.pick.uniforms.map.value = this.copy;
    this.pick.uniforms.size.value.set(
      1 / this.copy.image.width,
      1 / this.copy.image.height,
    );
    pass(this.pick, a);
    this.blur.uniforms.map.value = a.texture;
    this.blur.uniforms.step.value.set(1.4 / a.width, 0);
    pass(this.blur, b);
    this.blur.uniforms.map.value = b.texture;
    this.blur.uniforms.step.value.set(0, 1.4 / a.height);
    pass(this.blur, a);
    renderer.autoClear = false;
    pass(this.add, null);
    renderer.autoClear = true;
  }
  dispose() {
    this.copy?.dispose();
    this.small.forEach((target) => target.dispose());
    [this.pick, this.blur, this.add].forEach((item) => item.dispose());
    this.quad.geometry.dispose();
  }
}
