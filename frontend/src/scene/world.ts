import * as T from 'three';
import { NAMES, PLOTS, SEAT_STYLE } from '../rules';
import { buildHarbor, PLOT_LOCATIONS, streetPoint } from './harbor';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tau = Math.PI * 2;
const gold = new T.MeshStandardMaterial({ color: 0xf4bd56, metalness: 0.3, roughness: 0.27 });
const coinGeometry = new T.CylinderGeometry(0.14, 0.14, 0.05, 16);
const markerGeometry = new T.RingGeometry(0.39, 0.47, 36);
const aim = new T.MeshBasicMaterial({ color: 0xffcb67, side: T.DoubleSide });
type Tween = { start: number; duration: number; update: (p: number) => void; complete?: () => void };

function object(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z: number) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
function cloth(color: number) {
  return new T.MeshStandardMaterial({ color, roughness: 0.82 });
}
function person(seat: number) {
  const g = new T.Group(),
    coat = cloth(SEAT_STYLE[seat].color),
    trousers = cloth(0x343b39);
  const skin = cloth([0x9f6242, 0x79452f, 0xb97c50, 0x875636][seat]);
  const torso = object(g, new T.CylinderGeometry(0.17, 0.23, 0.42, 12), coat, 0, 0.55, 0);
  torso.scale.z = 0.83;
  const head = object(g, new T.SphereGeometry(0.145, 14, 10), skin, 0, 0.91, 0);
  head.scale.y = 1.13;
  object(g, new T.CylinderGeometry(0.224, 0.23, 0.042, 18), gold, 0, 1.0, 0);
  object(g, new T.CylinderGeometry(0.13, 0.16, 0.11, 16), coat, 0, 1.065, 0);
  const limbs: T.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new T.Group();
    leg.position.set(side * 0.092, 0.37, 0);
    g.add(leg);
    object(leg, new T.CylinderGeometry(0.075, 0.06, 0.27, 8), trousers, 0, -0.125, 0);
    const boot = object(leg, new T.SphereGeometry(0.084, 10, 6), trousers, 0, -0.26, 0.039);
    boot.scale.set(0.85, 0.78, 1.45);
    const arm = new T.Group();
    arm.position.set(side * 0.175, 0.69, 0);
    g.add(arm);
    object(arm, new T.CylinderGeometry(0.075, 0.056, 0.22, 9), coat, side * 0.034, -0.09, 0);
    object(arm, new T.SphereGeometry(0.057, 8, 6), skin, side * 0.046, -0.215, 0.012);
    limbs.push(leg, arm);
  }
  g.scale.setScalar(1.16);
  return { g, limbs };
}
export class World {
  readonly plots: { i: number; tag: HTMLButtonElement; height: number; flag: T.Group; color: T.MeshStandardMaterial }[] = [];
  private scene = new T.Scene();
  private renderer: T.WebGLRenderer;
  private cam = new T.PerspectiveCamera(36, 1, 0.1, 240);
  private harbor: ReturnType<typeof buildHarbor>;
  private characters = SEAT_STYLE.map((_, i) => person(i));
  private pickables: T.Mesh[] = [];
  private route: T.Mesh[] = [];
  private activeRing = new T.Mesh(markerGeometry, aim);
  private activeSeat = 0;
  private round = 0;
  private sun = new T.DirectionalLight(0xffe8c9, 2.75);
  private focus = new T.Vector3(0, 0, 0.85);
  private target = this.focus.clone();
  private theta = -0.44;
  private phi = 0.92;
  private bearing = this.theta + (reduce ? 0 : 0.32);
  private framing = reduce ? 1 : 1.32;
  private zoom = 1;
  private radius = 32;
  private active = true;
  private frameId = 0;
  private lastFrame = 0;
  private tweens: Tween[] = [];
  private hovering = -1;
  private drag: { x: number; y: number; theta: number; phi: number; moved: boolean } | null = null;
  private projected = new T.Vector3();

  constructor(
    private stage: HTMLElement,
    tagLayer: HTMLElement,
    private onPick: (i: number) => void,
  ) {
    const r = (this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.03;
    r.domElement.setAttribute('aria-label', 'Quiet Land harbor in 3D');
    r.domElement.setAttribute('role', 'img');
    this.scene.background = new T.Color(0x86b6be);
    this.scene.fog = new T.FogExp2(0xa2c9c8, 0.009);
    this.scene.add(new T.HemisphereLight(0xe8f0ff, 0x98a88e, 1.55));
    const sun = this.sun;
    sun.position.set(-13, 20, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.normalBias = 0.026;
    sun.shadow.bias = -0.00022;
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 49 });
    sun.shadow.camera.updateProjectionMatrix();
    this.scene.add(sun);
    this.harbor = buildHarbor(this.scene, () => this.requestFrame());
    this.characters.forEach((p) => this.scene.add(p.g));
    this.activeRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.activeRing);
    const pole = cloth(0x755934),
      invisible = new T.MeshBasicMaterial();
    invisible.visible = false;
    for (const [i, loc] of PLOT_LOCATIONS.entries()) {
      const height = this.harbor.heights[i];
      const flag = new T.Group(),
        color = cloth(SEAT_STYLE[0].color);
      flag.position.set(loc.x - 0.28, height + 0.12, loc.z);
      flag.visible = false;
      object(flag, new T.CylinderGeometry(0.026, 0.035, 0.67, 8), pole, 0, 0.335, 0);
      const fabric = object(flag, new T.BoxGeometry(0.43, 0.21, 0.025), color, 0.215, 0.53, 0);
      fabric.rotation.y = 0.15;
      this.scene.add(flag);
      const proxy = object(this.scene, new T.BoxGeometry(2.22, height + 0.22, 2.06), invisible, loc.x, height / 2, loc.z);
      proxy.rotation.y = loc.angle;
      proxy.userData.plot = i;
      proxy.castShadow = false;
      this.pickables.push(proxy);
      const tag = document.createElement('button');
      tag.className = 'tag';
      tag.type = 'button';
      tag.dataset.plot = String(i);
      tag.setAttribute('aria-label', NAMES[i]);
      tag.onclick = () => onPick(i);
      tagLayer.appendChild(tag);
      this.plots.push({ i, tag, height, flag, color });
    }
    for (let i = 0; i < 3; i++) {
      const disc = new T.Mesh(markerGeometry, aim);
      disc.rotation.x = -Math.PI / 2;
      disc.scale.setScalar(0.81);
      disc.visible = false;
      this.route.push(disc);
      this.scene.add(disc);
    }
    r.domElement.addEventListener('webglcontextrestored', () => {
      r.shadowMap.needsUpdate = true;
      this.requestFrame();
    });
    this.placePawns([0, 0, 0, 0]);
    stage.appendChild(r.domElement);
    this.bindInput();
    const layout = new ResizeObserver(() => this.resize());
    layout.observe(stage);
    layout.observe(document.getElementById('panel')!);
    this.resize();
    this.requestFrame();
  }
  setActive(active: boolean) {
    this.active = active;
    if (active) this.requestFrame();
  }
  private requestFrame() {
    if (!this.frameId) this.frameId = requestAnimationFrame(this.frame);
  }
  private resize() {
    const w = this.stage.clientWidth,
      h = this.stage.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.cam.aspect = w / h;
    const dock = document.getElementById('panel')!;
    const dockHeight = dock.dataset.state === 'plan' ? dock.offsetHeight : Math.min(h * 0.2, 130);
    const shortLandscape = h <= 520 && w > h;
    const topInset = shortLandscape ? 42 : w < 650 ? 102 : 80;
    const usableHeight = Math.max(h * 0.44, h - dockHeight - topInset - 24);
    this.radius = Math.max((25.4 * h) / usableHeight, (w < 650 ? 30.7 : 35.2) / this.cam.aspect);
    this.cam.setViewOffset(w, h, 0, (dockHeight + 24 - topInset) / 2, w, h);
    this.cam.updateProjectionMatrix();
    this.requestFrame();
  }
  resetCamera() {
    this.theta = -0.44;
    this.phi = 0.92;
    this.zoom = 1;
    this.target.set(0, 0, 0.85);
    this.requestFrame();
  }
  inspect(i: number) {
    const p = PLOT_LOCATIONS[i];
    this.target.set(p.x * 0.84, 1.12, p.z * 0.84);
    this.theta = this.bearing + Math.atan2(Math.sin(p.angle + 0.26 - this.bearing), Math.cos(p.angle + 0.26 - this.bearing));
    this.zoom = 0.72;
    this.requestFrame();
  }
  zoomBy(factor: number) {
    this.zoom = T.MathUtils.clamp(this.zoom * factor, 0.54, 1.36);
    this.requestFrame();
  }
  rotateBy(angle: number) {
    this.theta += angle;
    this.requestFrame();
  }
  private pick(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height),
      this.cam,
    );
    return ray.intersectObjects(this.pickables, false)[0]?.object.userData.plot as number | undefined;
  }
  private hover(i: number) {
    if (i === this.hovering) return;
    this.plots[this.hovering]?.tag.removeAttribute('data-hover');
    this.hovering = i;
    this.plots[i]?.tag.setAttribute('data-hover', '');
    this.renderer.domElement.style.cursor = i >= 0 ? 'pointer' : 'grab';
  }
  private bindInput() {
    const canvas = this.renderer.domElement;
    canvas.onpointerdown = (e) => {
      this.drag = { x: e.clientX, y: e.clientY, theta: this.theta, phi: this.phi, moved: false };
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!this.drag) {
        if (e.pointerType === 'mouse') this.hover(this.pick(e) ?? -1);
        return;
      }
      const d = this.drag,
        dx = e.clientX - d.x,
        dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
      if (!d.moved) return;
      this.hover(-1);
      this.theta = d.theta - dx * 0.006;
      this.phi = T.MathUtils.clamp(d.phi - dy * 0.004, 0.5, 1.13);
      this.requestFrame();
    };
    canvas.onpointerup = (e) => {
      if (this.drag && !this.drag.moved) {
        const i = this.pick(e);
        if (i !== undefined) this.onPick(i);
      }
      this.drag = null;
    };
    canvas.onpointercancel = () => {
      this.drag = null;
    };
    canvas.onpointerleave = () => this.hover(-1);
  }
  private spot(plot: number, seat: number) {
    const a = PLOT_LOCATIONS[plot].angle;
    const p = streetPoint(plot);
    const along = ((seat % 2) - 0.5) * 0.54,
      across = (Math.floor(seat / 2) - 0.5) * 0.46;
    p.x += Math.cos(a) * along + Math.sin(a) * across;
    p.z += -Math.sin(a) * along + Math.cos(a) * across;
    return p;
  }
  placePawns(positions: number[]) {
    positions.forEach((plot, k) => {
      this.characters[k].g.position.copy(this.spot(plot, k));
      this.characters[k].g.rotation.y = PLOT_LOCATIONS[plot].angle + Math.PI / 2;
    });
    this.requestFrame();
  }
  setDaylight(round: number) {
    if (this.round === round) return;
    this.round = round;
    const evening = T.MathUtils.clamp((round - 1) / 5, 0, 1);
    this.sun.color.setHex(0xfff1d8).lerp(new T.Color(0xffbe83), evening);
    this.sun.position.set(-13 + evening * 7, 20 - evening * 8, 8 + evening * 8);
    this.renderer.shadowMap.needsUpdate = true;
    this.harbor.setEvening(evening);
    this.requestFrame();
  }
  setTurn(seat: number, from: number, steps: number) {
    this.activeSeat = seat;
    this.route.forEach((disc, i) => {
      disc.visible = i < steps;
      if (disc.visible) {
        disc.position.copy(streetPoint((from + i + 1) % PLOTS));
        disc.position.y = 0.15;
      }
    });
    this.requestFrame();
  }
  async walk(seat: number, from: number, steps: number) {
    const p = this.characters[seat];
    this.route.forEach((m) => (m.visible = false));
    for (let step = 1; step <= steps; step++) {
      const start = p.g.position.clone(),
        end = this.spot((from + step) % PLOTS, seat);
      p.g.rotation.y = Math.atan2(end.x - start.x, end.z - start.z);
      if (!reduce) {
        this.target.set(end.x * 0.32, 0.56, end.z * 0.32);
        this.zoom = Math.max(0.89, this.zoom);
      }
      if (reduce || !this.active) {
        p.g.position.copy(end);
        continue;
      }
      await this.tween(470, (q) => {
        p.g.position.lerpVectors(start, end, q);
        p.g.position.y += 0.034 * Math.abs(Math.sin(q * tau * 2));
        const swing = Math.sin(q * tau * 2) * 0.58;
        p.limbs.forEach((l, k) => (l.rotation.x = (k === 0 || k === 3 ? 1 : -1) * swing));
      });
    }
    this.renderer.shadowMap.needsUpdate = true;
    p.limbs.forEach((l) => (l.rotation.x = 0));
    this.requestFrame();
  }
  setOwnership(mine: number[], reveal?: number[]) {
    for (const p of this.plots) {
      const owner = reveal ? reveal[p.i] : mine.includes(p.i) ? 0 : -1;
      if (owner >= 0 && !p.flag.visible && !reduce && this.active) {
        void this.tween(430, (t) => p.flag.scale.setScalar(1 - .84 * (1 - t) ** 3));
      }
      p.flag.visible = owner >= 0;
      if (owner >= 0) p.color.color.setHex(SEAT_STYLE[owner].color);
    }
    this.requestFrame();
  }
  private async transfer(a: T.Vector3, b: T.Vector3, count: number) {
    if (reduce || !this.active) return;
    const coins = Array.from({ length: count }, () => object(this.scene, coinGeometry, gold, a.x, a.y, a.z));
    await this.tween(780, (t) =>
      coins.forEach((c, i) => {
        const q = T.MathUtils.clamp(t * 1.42 - (i / count) * 0.42, 0, 1);
        c.position.lerpVectors(a, b, q);
        c.position.y += Math.sin(q * Math.PI) * 1.65;
        c.rotation.z = q * tau * 1.5;
        c.visible = q > 0 && q < 1;
      }),
    );
    coins.forEach((c) => this.scene.remove(c));
  }
  private vault(plot: number) {
    const p = PLOT_LOCATIONS[plot];
    return new T.Vector3(p.x, 1.2, p.z);
  }
  coinsToVault(seat: number, plot: number, n: number) {
    void this.transfer(this.characters[seat].g.position.clone(), this.vault(plot), n);
  }
  coinsFromVault(plot: number, seat: number, n: number) {
    void this.transfer(this.vault(plot), this.characters[seat].g.position.clone(), n);
  }
  async raidStart(plot: number) {
    this.plots[plot].tag.setAttribute('data-action', '');
    await this.wait(420);
  }
  raidEnd(plot: number, _hit: boolean) {
    this.plots[plot].tag.removeAttribute('data-action');
  }
  async reveal(owner: number[]) {
    this.resetCamera();
    for (const p of this.plots) {
      if (owner[p.i] < 0) continue;
      p.flag.visible = true;
      p.color.color.setHex(SEAT_STYLE[owner[p.i]].color);
      if (!reduce) {
        p.flag.scale.setScalar(0.15);
        await this.tween(120, (q) => p.flag.scale.setScalar(0.15 + 0.85 * q));
      }
    }
  }
  reset() {
    this.resetCamera();
    this.setOwnership([]);
    this.placePawns([0, 0, 0, 0]);
  }
  private wait(ms: number) {
    return new Promise<void>((r) => setTimeout(r, reduce ? 0 : ms));
  }
  private tween(duration: number, update: (p: number) => void) {
    if (reduce) {
      update(1);
      return Promise.resolve();
    }
    return new Promise<void>((complete) => {
      this.tweens.push({ start: performance.now(), duration, update, complete });
      this.requestFrame();
    });
  }
  private frame = (now: number) => {
    this.frameId = 0;
    if (!this.active && !this.tweens.length) return;
    // Reduced-motion players need redraws only for input, resize and state changes.
    if (!reduce || this.tweens.length) this.requestFrame();
    if (this.active && !reduce && now - this.lastFrame < 30) return;
    const dt = Math.min(100, now - this.lastFrame);
    this.lastFrame = now;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const t = this.tweens[i],
        p = T.MathUtils.clamp((now - t.start) / t.duration, 0, 1);
      t.update(p);
      if (p === 1) {
        this.tweens.splice(i, 1);
        t.complete?.();
      }
    }
    if (!this.active) return;
    this.focus.lerp(this.target, reduce ? 1 : 1 - Math.exp(-dt / 190));
    const blend = reduce || this.drag ? 1 : 1 - Math.exp(-dt / 170);
    this.bearing += Math.atan2(Math.sin(this.theta - this.bearing), Math.cos(this.theta - this.bearing)) * blend;
    this.framing += (this.zoom - this.framing) * blend;
    const dist = this.radius * this.framing;
    this.cam.position
      .set(Math.sin(this.bearing) * Math.sin(this.phi), Math.cos(this.phi), Math.cos(this.bearing) * Math.sin(this.phi))
      .multiplyScalar(dist)
      .add(this.focus);
    this.cam.lookAt(this.focus);
    this.cam.updateMatrixWorld();
    this.harbor.update(reduce ? 0 : now / 1000);
    this.activeRing.position.copy(this.characters[this.activeSeat]?.g.position ?? this.characters[0].g.position);
    this.activeRing.position.y = 0.145;
    if (!reduce) {
      this.route.forEach((disc, i) => {
        if (disc.visible) disc.scale.setScalar(.86 + .18 * Math.sin(now / 200 - i * 1.3));
      });
      this.activeRing.scale.setScalar(1 + .08 * Math.sin(now / 340));
    }
    this.renderer.render(this.scene, this.cam);
    const w = this.stage.clientWidth,
      h = this.stage.clientHeight;
    for (const p of this.plots) {
      const loc = PLOT_LOCATIONS[p.i];
      this.projected.set(loc.x, p.height + 0.42, loc.z).project(this.cam);
      p.tag.style.left = (1 + this.projected.x) * w * 0.5 + 'px';
      p.tag.style.top = (1 - this.projected.y) * h * 0.5 + 'px';
    }
  };
}
