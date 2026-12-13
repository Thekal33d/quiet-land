// The buildings and shoreline share a scale and a small set of weathered materials.
// Static geometry is combined by material before it reaches the renderer.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NAMES } from '../rules';

const TAU = 2 * Math.PI;
export const PLOT_LOCATIONS = NAMES.map((_, i) => {
  const angle = ((i - 2) * TAU) / 16;
  return { angle, x: 7.4 * Math.sin(angle), z: 6.9 * Math.cos(angle) };
});
export function streetPoint(plot: number) {
  const a = PLOT_LOCATIONS[plot].angle;
  return new T.Vector3(9.12 * Math.sin(a), 0.12, 8.52 * Math.cos(a));
}

const textureManager = new T.LoadingManager();
const paints = new Map<string, T.MeshStandardMaterial>();
function paint(color: string) {
  if (!paints.has(color)) paints.set(color, new T.MeshStandardMaterial({ color, roughness: 0.79 }));
  return paints.get(color)!;
}
type Material = T.Material;
const cream = paint('#efdbac'),
  wood = paint('#704b34'),
  dark = paint('#253d39'),
  brass = paint('#c49046');
const slate = paint('#425c5c'),
  green = paint('#477970'),
  iron = paint('#384442');
const glass = new T.MeshStandardMaterial({ color: 0x506b67, emissive: 0x3c2813, roughness: 0.25, metalness: 0.1 });
const lamps = new T.MeshStandardMaterial({ color: 0xffc97d, emissive: 0xe2a349, emissiveIntensity: 0.5 });
let stone: Material, tiles: Material, plaster: T.MeshStandardMaterial, paving: Material;
let facades: T.MeshStandardMaterial[];
const cube = new T.BoxGeometry(1, 1, 1);
const sphere = new T.IcosahedronGeometry(1, 1);
function shape(g: T.Object3D, geo: T.BufferGeometry, mat: Material, x: number, y: number, z: number) {
  const mesh = new T.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}
function box(g: T.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, mat: Material) {
  let geometry = cube;
  if (mat === stone || mat === paving) {
    geometry = cube.clone();
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const face = Math.floor(i / 4);
      const width = face < 2 ? d : w,
        height = face === 2 || face === 3 ? d : h;
      uv.setXY(i, (uv.getX(i) * width) / 1.85, (uv.getY(i) * height) / 1.85);
    }
  }
  const m = shape(g, geometry, mat, x, y, z);
  m.scale.set(w, h, d);
  return m;
}
function cylinder(g: T.Object3D, x: number, y: number, z: number, top: number, bottom: number, h: number, mat: Material, n = 16) {
  return shape(g, new T.CylinderGeometry(top, bottom, h, n), mat, x, y, z);
}
function blob(g: T.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, mat: Material) {
  const m = shape(g, sphere, mat, x, y, z);
  m.scale.set(w, h, d);
  return m;
}
function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
function beam(g: T.Object3D, a: T.Vector3, b: T.Vector3, r: number, mat: Material) {
  const dir = b.clone().sub(a);
  const c = cylinder(g, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, r, r, dir.length(), mat, 7);
  c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
  return c;
}
const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z);

function surface(name: string, color: number, repeatX = 1, repeatY = 1) {
  const texture = new T.TextureLoader(textureManager).load('/art/materials/' + name + '.webp');
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return new T.MeshStandardMaterial({ map: texture, color, roughness: 0.87, bumpMap: texture, bumpScale: 0.035 });
}

function batch(source: T.Group) {
  source.updateMatrixWorld(true);
  const batches = new Map<Material, T.BufferGeometry[]>();
  source.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    const list = batches.get(o.material) ?? [];
    list.push(geo);
    batches.set(o.material, list);
  });
  const result = new T.Group();
  for (const [material, geos] of batches) {
    const merged = mergeGeometries(geos);
    if (!merged) throw new Error('Harbor geometry could not be combined.');
    const part = new T.Mesh(merged, material);
    part.castShadow = part.receiveShadow = true;
    result.add(part);
    geos.forEach((g) => g.dispose());
  }
  return result;
}

function label(g: T.Group, text: string, width: number, y: number, z: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#214e48';
  ctx.fillRect(0, 0, 256, 48);
  ctx.strokeStyle = '#cfa45d';
  ctx.lineWidth = 2;
  ctx.strokeRect(3, 3, 250, 42);
  ctx.fillStyle = '#fff1cf';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 27px Georgia';
  ctx.fillText(text.toUpperCase(), 128, 25, 237);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const sign = shape(g, new T.PlaneGeometry(width, 0.33), new T.MeshStandardMaterial({ map, roughness: 0.72 }), 0, y, z);
  return sign;
}
function roof(g: T.Group, w: number, d: number, y: number, pitch = 0.44) {
  const rise = w * 0.5 * Math.tan(pitch);
  // A triangular end wall closes the two tiled pitches.
  for (const side of [-1, 1]) {
    const triangle = new T.Shape();
    triangle.moveTo(-w / 2, 0);
    triangle.lineTo(w / 2, 0);
    triangle.lineTo(0, rise);
    triangle.closePath();
    const end = shape(g, new T.ShapeGeometry(triangle), cream, 0, y, (side * d) / 2);
    end.rotation.y = side === 1 ? 0 : Math.PI;
    const panel = box(g, side * w * 0.25, y + rise / 2, 0, (w / 2 + 0.13) / Math.cos(pitch), 0.12, d + 0.23, tiles);
    panel.rotation.z = -side * pitch;
  }
  const cap = cylinder(g, 0, y + rise + 0.07, 0, 0.092, 0.092, d + 0.28, paint('#ad6141'), 10);
  cap.rotation.x = Math.PI / 2;
  return y + rise + 0.12;
}
function windowBay(g: T.Group, x: number, y: number, z: number, shutter: Material) {
  box(g, x, y, z, 0.4, 0.61, 0.08, cream);
  box(g, x, y, z + 0.048, 0.3, 0.51, 0.035, glass);
  box(g, x, y, z + 0.071, 0.026, 0.52, 0.03, cream);
  box(g, x, y + 0.055, z + 0.071, 0.3, 0.025, 0.03, cream);
  for (const side of [-1, 1]) box(g, x + side * 0.27, y, z + 0.04, 0.115, 0.54, 0.055, shutter);
  box(g, x, y - 0.32, z + 0.06, 0.5, 0.055, 0.16, cream);
}
function awning(g: T.Group, w: number, y: number, z: number, color: Material) {
  const count = 9;
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / count,
      mat = i % 2 ? cream : color;
    const cloth = box(g, x, y, z + 0.22, w / count + 0.003, 0.055, 0.56, mat);
    cloth.rotation.x = 0.24;
    box(g, x, y - 0.12, z + 0.485, w / count + 0.003, 0.12, 0.04, mat);
  }
}
function chimney(g: T.Group, x: number, y: number, z: number) {
  box(g, x, y + 0.4, z, 0.31, 0.8, 0.32, stone);
  box(g, x, y + 0.83, z, 0.4, 0.12, 0.42, cream);
  cylinder(g, x, y + 0.98, z, 0.105, 0.12, 0.25, paint('#ab5a38'), 10);
}
function flowerPot(g: T.Group, x: number, z: number, y = 0, flower = false) {
  cylinder(g, x, y + 0.14, z, 0.18, 0.13, 0.28, paint('#b96b47'), 9);
  blob(g, x, y + 0.34, z, 0.21, 0.21, 0.2, paint('#547951'));
  if (flower)
    for (let i = 0; i < 4; i++)
      blob(
        g,
        x + 0.12 * Math.sin(i * 2),
        y + 0.49,
        z + 0.11 * Math.cos(i * 2),
        0.065,
        0.055,
        0.065,
        paint(i % 2 ? '#d17f58' : '#b74745'),
      );
}
function balcony(g: T.Group, w: number, y: number, z: number) {
  box(g, 0, y, z + 0.16, w, 0.1, 0.38, stone);
  box(g, 0, y + 0.36, z + 0.33, w, 0.045, 0.045, iron);
  for (let i = 0; i < 9; i++) box(g, w * (i / 8 - 0.5), y + 0.17, z + 0.33, 0.035, 0.34, 0.035, iron);
}
function wheel(g: T.Group, x: number, y: number, z: number, r: number) {
  const rim = shape(g, new T.TorusGeometry(r, 0.035, 6, 24), wood, x, y, z);
  for (let i = 0; i < 4; i++) {
    const spoke = box(g, x, y, z, 0.043, r * 2, 0.035, wood);
    spoke.rotation.z = (i * Math.PI) / 4;
  }
  return rim;
}
function fountain(g: T.Group) {
  cylinder(g, 0, 0.08, 0, 1.02, 1.09, 0.16, stone, 28);
  cylinder(g, 0, 0.23, 0, 0.88, 0.78, 0.29, cream, 28);
  cylinder(g, 0, 0.39, 0, 0.8, 0.8, 0.035, paint('#67a8a1'), 32);
  cylinder(g, 0, 0.7, 0, 0.125, 0.23, 0.65, stone);
  cylinder(g, 0, 1.04, 0, 0.46, 0.15, 0.23, cream);
  cylinder(g, 0, 1.27, 0, 0.07, 0.12, 0.36, stone);
  blob(g, 0, 1.47, 0, 0.12, 0.17, 0.12, brass);
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    const curve = new T.QuadraticBezierCurve3(
      vec(0.22 * Math.sin(a), 1.12, 0.22 * Math.cos(a)),
      vec(0.55 * Math.sin(a), 1.42, 0.55 * Math.cos(a)),
      vec(0.67 * Math.sin(a), 0.4, 0.67 * Math.cos(a)),
    );
    shape(g, new T.TubeGeometry(curve, 8, 0.018, 4, false), paint('#c4e5df'), 0, 0, 0);
  }
}
function market(g: T.Group) {
  for (const x of [-0.84, 0.84]) for (const z of [-0.58, 0.58]) box(g, x, 0.82, z, 0.07, 1.64, 0.07, wood);
  for (let i = 0; i < 9; i++)
    for (const side of [-1, 1]) {
      const m = box(g, -0.96 + i * 0.24, 1.71, side * 0.34, 0.244, 0.08, 0.8, i % 2 ? cream : green);
      m.rotation.x = side * 0.31;
    }
  box(g, 0, 0.48, 0.28, 1.8, 0.8, 0.78, wood);
  for (let k = 0; k < 5; k++) {
    box(g, (k - 2) * 0.32, 0.9, 0.28, 0.29, 0.12, 0.48, cream);
    for (let j = 0; j < 6; j++)
      blob(
        g,
        (k - 2) * 0.32 + ((j % 2) - 0.5) * 0.11,
        0.99,
        0.14 + Math.floor(j / 2) * 0.12,
        0.07,
        0.07,
        0.07,
        paint(['#c54e36', '#dfa536', '#72904f'][k % 3]),
      );
  }
  label(g, 'Market', 1.25, 1.54, 0.73);
}
function clockTower(g: T.Group, height: number, clock = true) {
  box(g, 0, height / 2, 0, 0.9, height, 0.9, stone);
  for (const side of [-1, 1]) box(g, side * 0.42, height / 2, 0.47, 0.1, height, 0.1, cream);
  box(g, 0, height - 0.78, 0, 1.05, 0.13, 1.05, cream);
  box(g, 0, height + 0.04, 0, 1.12, 0.15, 1.12, cream);
  for (let i = 0; i < 4; i++) {
    const face = group(g);
    face.rotation.y = (i * Math.PI) / 2;
    if (clock) {
      const dial = cylinder(face, 0, height - 0.38, 0.47, 0.25, 0.25, 0.05, cream, 24);
      dial.rotation.x = Math.PI / 2;
      box(face, 0.05, height - 0.38, 0.52, 0.13, 0.035, 0.025, dark);
      box(face, 0, height - 0.28, 0.52, 0.035, 0.21, 0.025, dark);
    } else {
      box(face, 0, height - 0.35, 0.47, 0.45, 0.48, 0.04, dark);
      const bell = cylinder(face, 0, height - 0.38, 0.51, 0.08, 0.15, 0.22, brass, 12);
      bell.rotation.z = 0.05;
    }
  }
  const topper = shape(g, new T.SphereGeometry(0.64, 20, 12, 0, TAU, 0, Math.PI / 2), tiles, 0, height + 0.14, 0);
  topper.scale.y = 1.35;
  cylinder(g, 0, height + 1.1, 0, 0.025, 0.055, 0.31, brass);
}
function building(g: T.Group, i: number, animated: T.Group[]) {
  if (!i) {
    fountain(g);
    return 1.55;
  }
  if (i === 3) {
    market(g);
    return 2;
  }
  const w = i === 15 ? 2.15 : i === 6 ? 1.45 : 1.82,
    d = i === 2 ? 1.24 : 1.65;
  const h = [0, 1.48, 1.02, 0, 1.83, 1.45, 1.6, 1.42, 2.15, 1.94, 1.88, 1.52, 1.43, 1.58, 1.83, 2.88][i];
  const shutters = [green, slate, paint('#934f3e'), paint('#587154')][i % 4];
  box(g, 0, 0.12, 0, w + 0.15, 0.24, d + 0.12, stone);
  const body = i === 7 || i === 5 ? stone : facades[i % facades.length];
  box(g, 0, h / 2 + 0.12, 0, w, h, d, body);
  box(g, 0, h + 0.13, 0, w + 0.13, 0.12, d + 0.13, cream);
  const flat = [4, 9, 11, 12, 15].includes(i);
  let top = flat ? h + 0.3 : roof(g, w, d, h + 0.19);
  if (flat) {
    box(g, 0, top - 0.1, 0, w + 0.09, 0.12, d + 0.08, paving);
    if (i === 12 || i === 15) {
      const hut = group(g, -w * 0.18, top - 0.02, -d * 0.19);
      box(hut, 0, 0.17, 0, w * 0.47, 0.34, 0.64, body);
      roof(hut, w * 0.47, 0.64, 0.34, 0.28);
    }
    for (const side of [-1, 1]) {
      box(g, (side * w) / 2, top, 0, 0.09, 0.18, d + 0.12, cream);
      box(g, 0, top, (side * d) / 2, w + 0.1, 0.18, 0.09, cream);
    }
  }
  for (const side of [-1, 1]) {
    const wall = group(g, side * (w / 2 + 0.006), 0, 0);
    wall.rotation.y = (side * Math.PI) / 2;
    for (let row = 0; row < (h > 2.4 ? 2 : 1); row++)
      for (const x of [-0.42, 0.42]) windowBay(wall, x, h - 0.34 - row * 0.87, 0.012, shutters);
  }
  const front = d / 2 + 0.025;
  box(g, 0, 0.57, front, 0.51, 0.91, 0.07, wood);
  box(g, -0.02, 0.71, front + 0.06, 0.29, 0.38, 0.04, glass);
  for (const x of [-w * 0.33, w * 0.33]) windowBay(g, x, 0.68, front, shutters);
  if (h >= 1.8) for (const x of [-0.52, 0.52]) windowBay(g, x, h - 0.31, front, shutters);
  if (h > 2.5) for (const x of [-0.55, 0, 0.55]) windowBay(g, x, 1.63, front, shutters);
  const rear = group(g, 0, 0, -d / 2 - 0.01);
  rear.rotation.y = Math.PI;
  for (const x of [-0.48, 0.48]) windowBay(rear, x, h - 0.34, 0, shutters);
  if ([1, 8, 12, 13, 14, 15].includes(i)) awning(g, w * 0.93, 1.15, front, i === 1 || i === 12 ? paint('#ab5141') : shutters);
  if ([1, 7, 12, 15].includes(i)) chimney(g, -0.55, top - 0.25, -0.42);
  if ([8, 15].includes(i)) balcony(g, w * 0.88, h - 0.72, front);
  if (i === 5) {
    const turret = cylinder(g, 0, 1.47, -0.12, 0.51, 0.75, 2.94, plaster);
    turret.rotation.y = 0.3;
    cylinder(g, 0, 3.18, -0.12, 0.06, 0.63, 0.58, tiles);
    const rotor = group(g, 0, 2.58, 0.53);
    for (let k = 0; k < 4; k++) {
      const blade = group(rotor);
      blade.rotation.z = (k * Math.PI) / 2;
      box(blade, 0, 0.6, 0, 0.052, 1.24, 0.06, wood);
      for (const x of [0.08, 0.26]) box(blade, x, 0.82, 0, 0.027, 0.75, 0.035, cream);
      for (let j = 0; j < 5; j++) box(blade, 0.14, 0.48 + j * 0.16, 0, 0.29, 0.04, 0.04, cream);
    }
    animated.push(rotor);
    top = 3.8;
  }
  if (i === 6) {
    const bell = group(g, -0.56, 0, 0.3);
    clockTower(bell, 2.82, false);
    top = 3.9;
  }
  if (i === 7) {
    const kiln = cylinder(g, 0.6, 0.57, front + 0.22, 0.35, 0.5, 1.06, stone);
    kiln.rotation.y = 0.2;
    box(g, 0.6, 0.51, front + 0.64, 0.35, 0.42, 0.08, lamps);
  }
  if (i === 9) {
    for (let k = 0; k < 3; k++) box(g, 0, top + k * 0.16, front - 0.07, 1.75 - k * 0.39, 0.23, 0.23, cream);
    box(g, 0, 1.18, front + 0.25, 1.85, 0.22, 0.7, paint('#a9593a'));
    for (let k = 0; k < 9; k++) blob(g, -0.77 + k * 0.19, 1.2, front + 0.615, 0.041, 0.041, 0.033, lamps);
  }
  if (i === 10 || i === 4) {
    for (const x of [-0.78, -0.27, 0.27, 0.78]) {
      cylinder(g, x, 0.64, front + 0.34, 0.082, 0.1, 1.28, stone);
      box(g, x, 1.3, front + 0.34, 0.24, 0.13, 0.24, cream);
    }
    box(g, 0, 1.46, front + 0.29, 1.96, 0.22, 0.69, cream);
  }
  if (i === 11) {
    box(g, 0, 0.6, front + 0.09, 1.29, 0.94, 0.09, slate);
    for (let k = 0; k < 6; k++) box(g, 0, 0.2 + k * 0.145, front + 0.15, 1.23, 0.028, 0.04, green);
    wheel(g, -0.73, 0.29, front + 0.21, 0.24);
  }
  if (i === 12) {
    for (const x of [-0.8, 0.76]) {
      cylinder(g, x, 0.39, front + 0.65, 0.23, 0.23, 0.065, cream);
      cylinder(g, x, 0.19, front + 0.65, 0.04, 0.09, 0.34, iron);
    }
  }
  if (i === 13) for (let k = 0; k < 5; k++) flowerPot(g, (k - 2) * 0.31, front + 0.29, 0, true);
  if (i === 14)
    for (let k = 0; k < 7; k++)
      cylinder(g, 0.79, 0.77 + k * 0.08, front + 0.18, 0.09, 0.09, 0.08, k % 2 ? cream : paint('#ad4e40'));
  label(g, NAMES[i], i === 15 ? 1.45 : 1.1, i === 9 ? 1.36 : 1.25, front + ([4, 9, 10].includes(i) ? 0.67 : 0.07));
  return top;
}

// Shared uneven crowns catch light in small patches, as individual sprays of leaves do.
const crownGeometry = new T.IcosahedronGeometry(1, 2);
const crowns = new Map<string, T.MeshStandardMaterial>();
{
  const pos = crownGeometry.attributes.position,
    colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const n = Math.sin(33 * x + 9 * z) * Math.sin(19 * y - 25 * z);
    const k = 1 + n * 0.13;
    pos.setXYZ(i, x * k, y * k, z * k);
    const light = 0.75 + 0.17 * y + 0.12 * n;
    colors.push(light, light + 0.045, light - 0.025);
  }
  crownGeometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  crownGeometry.computeVertexNormals();
}
function spray(g: T.Group, x: number, y: number, z: number, w: number, h: number, d: number, color: string) {
  if (!crowns.has(color))
    crowns.set(color, new T.MeshStandardMaterial({ color, roughness: 1, vertexColors: true, flatShading: true }));
  const m = shape(g, crownGeometry, crowns.get(color)!, x, y, z);
  m.scale.set(w, h, d);
  return m;
}
function tree(g: T.Group, x: number, z: number, s: number, cypress = false) {
  const t = group(g, x, 0, z);
  t.scale.setScalar(s);
  cylinder(t, 0, 0.53, 0, 0.1, 0.14, 1.05, wood, 7);
  if (cypress) {
    for (let k = 0; k < 8; k++) {
      const width = 0.38 * (1 - k / 9) + 0.045;
      spray(
        t,
        0.054 * Math.sin(k + x),
        0.77 + k * 0.24,
        0.053 * Math.cos(k),
        width,
        0.5,
        width,
        ['#386043', '#436d4e', '#4b7251'][k % 3],
      );
    }
  } else
    for (let k = 0; k < 11; k++) {
      const a = k * 2.4 + x,
        radius = 0.42 * Math.sqrt(k / 11);
      spray(
        t,
        Math.cos(a) * radius,
        1.62 + 0.23 * Math.sin(k * 2.18) - radius * 0.3,
        Math.sin(a) * radius,
        0.4,
        0.34,
        0.37,
        ['#739059', '#8d9b66', '#628454'][k % 3],
      );
    }
}
function outline(a: number) {
  return 1 + 0.035 * Math.sin(3 * a + 0.4) + 0.032 * Math.sin(5 * a - 0.5) + 0.02 * Math.cos(8 * a);
}
function shore(g: T.Group) {
  const sides = 96,
    positions: number[] = [],
    uv: number[] = [];
  const top = new T.Shape();
  for (let k = 0; k <= sides; k++) {
    const a = (k / sides) * TAU,
      b = ((k + 1) / sides) * TAU;
    const point = (t: number, y: number, out = 1) => [
      Math.sin(t) * 10.76 * outline(t) * out,
      y,
      Math.cos(t) * 10.02 * outline(t) * out,
    ];
    const A = point(a, 0),
      B = point(b, 0),
      C = point(a, -1.35, 1.035),
      D = point(b, -1.35, 1.035);
    if (!k) top.moveTo(A[0], -A[2]);
    else top.lineTo(A[0], -A[2]);
    if (k === sides) break;
    positions.push(...A, ...D, ...C, ...A, ...B, ...D);
    const u = (k / sides) * 17,
      v = ((k + 1) / sides) * 17;
    uv.push(u, 1, v, 0, u, 0, u, 1, v, 1, v, 0);
  }
  const sidesGeo = new T.BufferGeometry();
  sidesGeo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  sidesGeo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  sidesGeo.computeVertexNormals();
  // Winding follows the outer wall, visible also from the waterline.
  (stone as T.MeshStandardMaterial).side = T.DoubleSide;
  shape(g, sidesGeo, stone, 0, 0, 0);
  const geo = new T.ShapeGeometry(top);
  geo.rotateX(-Math.PI / 2);
  const grass = surface('stucco', 0x799663, 0.46, 0.46);
  shape(g, geo, grass, 0, 0.005, 0);
  // One continuous quay road with a stone kerb around the plots.
  const verts: number[] = [],
    tex: number[] = [];
  for (let k = 0; k < 96; k++) {
    const a = (k / 96) * TAU,
      b = ((k + 1) / 96) * TAU;
    const point = (t: number, inset: number) => [Math.sin(t) * (9.12 + inset), 0.075, Math.cos(t) * (8.52 + inset)];
    verts.push(
      ...point(a, -0.72),
      ...point(a, 0.72),
      ...point(b, 0.72),
      ...point(a, -0.72),
      ...point(b, 0.72),
      ...point(b, -0.72),
    );
    const u = k / 4,
      v = (k + 1) / 4;
    tex.push(u, 0, u, 1, v, 1, u, 0, v, 1, v, 0);
  }
  const road = new T.BufferGeometry();
  road.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  road.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
  road.computeVertexNormals();
  (paving as T.MeshStandardMaterial).side = T.DoubleSide;
  shape(g, road, paving, 0, 0, 0);
  for (let i = 0; i < 112; i++) {
    const a = (i / 112) * TAU,
      r = outline(a);
    const curb = box(g, Math.sin(a) * 10.76 * r, 0.09, Math.cos(a) * 10.02 * r, 0.7, 0.2, 0.23, stone);
    curb.rotation.y = a;
  }
}
// Real jibs and mainsails, rigging, cockpit and a tapered hull.
function yacht(parent: T.Object3D, x: number, z: number, s: number, angle: number) {
  const boat = group(parent, x, -1.04, z);
  boat.scale.setScalar(s);
  boat.rotation.y = angle;
  const hull = new T.Shape();
  hull.moveTo(0, 1.12);
  hull.quadraticCurveTo(0.52, 0.51, 0.37, -0.91);
  hull.lineTo(-0.37, -0.91);
  hull.quadraticCurveTo(-0.52, 0.51, 0, 1.12);
  const geo = new T.ExtrudeGeometry(hull, {
    depth: 0.2,
    bevelEnabled: true,
    bevelSize: 0.075,
    bevelThickness: 0.07,
    bevelSegments: 2,
    steps: 1,
  });
  geo.rotateX(-Math.PI / 2);
  shape(boat, geo, cream, 0, 0.06, 0);
  box(boat, 0, 0.29, 0.18, 0.47, 0.15, 0.67, wood);
  cylinder(boat, 0, 1.07, -0.1, 0.025, 0.034, 1.95, wood, 8);
  const sail = (vertices: number[], mat: T.Material) => {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geo.computeVertexNormals();
    shape(boat, geo, mat, 0, 0, 0);
  };
  const linen = paint('#f5dfac'),
    rust = paint('#b95d40');
  linen.side = rust.side = T.DoubleSide;
  sail([0, 1.99, -0.11, 0.015, 0.56, -0.1, 0.19, 0.61, 0.88], linen);
  sail([0, 1.82, -0.14, -0.03, 0.43, -0.96, -0.1, 0.54, -0.28], rust);
  beam(boat, vec(0, 1.97, -0.11), vec(0, 0.32, -1.01), 0.009, iron);
  return boat;
}

function sea(scene: T.Scene) {
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader: `
      uniform float time; varying vec3 wp;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      float wave(vec2 p){return .25*sin(p.x*1.7+p.y*.8+time*.86)+.14*sin(p.y*3.1-p.x*1.2+time*1.12)+.28*noise(p*3.+vec2(time*.28,0))+.13*noise(p*8.-time*.19);}
      void main(){
        vec2 p=wp.xz;
        float a=atan(p.x/10.76,p.y/10.02);
        float shore=1.+.035*sin(3.*a+.4)+.032*sin(5.*a-.5)+.02*cos(8.*a);
        float distanceToShore=(length(p/vec2(10.76,10.02))-shore)*10.;
        float h=wave(p);vec3 n=normalize(vec3((h-wave(p+vec2(.05,0)))*2.,1.,(h-wave(p+vec2(0,.05)))*2.));
        vec3 viewDir=normalize(cameraPosition-wp);
        float glint=pow(max(dot(n,normalize(normalize(vec3(-.65,.8,-.45))+viewDir)),0.),58.);
        float shallow=1.-smoothstep(0.,5.+noise(p*.34)*1.5,distanceToShore);
        vec3 water=mix(vec3(.023,.19,.22),vec3(.10,.47,.40),shallow);
        water+=vec3(.045,.073,.075)*(noise(p*.68)+h);
        water+=vec3(.23,.30,.29)*pow(1.-max(dot(n,viewDir),0.),2.);
        water+=vec3(1.,.84,.58)*glint*.88;
        float foam=(1.-smoothstep(.06,.29,abs(distanceToShore-.25-.11*sin(time*1.3+3.*a)-.21*noise(p*2.))))*(.4+.6*noise(p*8.));
        water=mix(water,vec3(.70,.83,.70),foam*.80);
        gl_FragColor=vec4(water,1.);
        #include <colorspace_fragment>
      }`,
  });
  const water = shape(scene, new T.PlaneGeometry(330, 330), material, 0, -1.1, 0);
  water.rotation.x = -Math.PI / 2;
  return material;
}
function docks(g: T.Group) {
  const pier = group(g, 1.5, -0.56, 10.08);
  for (let k = 0; k < 26; k++) box(pier, 0, 0, k * 0.145, 1.15, 0.15, 0.137, k % 4 ? wood : paint('#967350'));
  for (let k = 0; k < 4; k++)
    for (const x of [-0.55, 0.55]) {
      cylinder(pier, x, -0.23, k * 1.16, 0.089, 0.1, 1.18, wood, 9);
      cylinder(pier, x, 0.19, k * 1.16, 0.1, 0.1, 0.06, cream, 9);
    }
  for (let n = 0; n < 5; n++) box(g, 1.5, -0.1 - n * 0.105, 9.48 + n * 0.17, 1.45, 0.2, 0.3, stone);
  for (let k = 0; k < 4; k++) {
    const x = -1.2 + k * 0.47;
    box(g, x, 0.25, 9.23, 0.4, 0.45, 0.38, wood);
    box(g, x, 0.25, 9.44, 0.06, 0.47, 0.05, brass);
  }
  for (const [x, z] of [
    [-1.42, 9.51],
    [-1.85, 9.47],
    [0.92, 10.44],
    [2.01, 11.62],
  ]) {
    const y = z > 10 ? -0.47 : 0;
    cylinder(g, x, y + 0.23, z, 0.17, 0.19, 0.46, wood, 14);
    for (const h of [0.09, 0.35]) cylinder(g, x, y + h, z, 0.19, 0.19, 0.035, iron, 14);
  }
  for (const a of [-0.47, -0.21, 0.52, 0.75, 2.28]) {
    const x = Math.sin(a) * 10.65 * outline(a),
      z = Math.cos(a) * 9.98 * outline(a);
    cylinder(g, x, 0.32, z, 0.075, 0.115, 0.57, iron, 10);
    blob(g, x, 0.61, z, 0.13, 0.08, 0.13, iron);
  }
}
// Shared, folded wing silhouettes bank as a small flock glides around the outer quay.
function harborGulls(scene: T.Scene) {
  const wing = new T.BufferGeometry();
  wing.setAttribute('position', new T.Float32BufferAttribute([
    0,0,.08, .23,.09,.04, .48,.035,-.12,
    0,0,.08, .48,.035,-.12, .16,.01,-.09,
  ], 3));
  wing.computeVertexNormals();
  const feather = new T.MeshStandardMaterial({color:0xf5ead4, side:T.DoubleSide, roughness:.85});
  const birds = [0,1,2].map(() => {
    const bird = new T.Group();
    const left = new T.Mesh(wing, feather), right = new T.Mesh(wing, feather);
    left.scale.x = -1;
    bird.add(left, right);
    scene.add(bird);
    return {bird, left, right};
  });
  return (time: number) => birds.forEach(({bird,left,right}, i) => {
    const angle = time * .105 + i * .12 + 1.5;
    const radius = 9.8 + i * .42;
    bird.position.set(Math.cos(angle) * radius, 4.3 + i * .35 + .25 * Math.sin(angle * 3), Math.sin(angle) * radius);
    bird.rotation.set(0, -angle, .24 * Math.sin(angle * 2));
    const flap = .14 + .39 * Math.sin(time * 6.7 + i) * Math.max(0, Math.sin(time * .85 + i * .4));
    left.rotation.z = -flap;
    right.rotation.z = flap;
  });
}

export function buildHarbor(scene: T.Scene, onReady: () => void) {
  textureManager.onLoad = onReady;
  stone = surface('stone', 0xffedcc);
  tiles = surface('tiles', 0xffe2c7);
  plaster = surface('stucco', 0xffeed3);
  paving = surface('paving', 0xffe8cb, 1, 0.44);
  facades = [
    '#fff5de',
    '#ffdfb4',
    '#e4ebe1',
    '#f8e7c8',
    '#edc1a1',
    '#eac799',
    '#ffffee',
    '#ffe6c7',
    '#e5c3a7',
    '#b9d4ce',
    '#f5ead3',
    '#bfd4ce',
    '#f9dfad',
    '#c6d1b3',
    '#f9ddc4',
    '#eed5a5',
  ].map((color) => {
    const wall = plaster.clone();
    wall.color.set(color);
    return wall;
  });
  const staticTown = new T.Group(),
    dynamic = new T.Group();
  const rotors: T.Group[] = [],
    heights: number[] = [];
  shore(staticTown);
  docks(staticTown);
  for (const [i, p] of PLOT_LOCATIONS.entries()) {
    const lot = group(staticTown, p.x, 0.07, p.z);
    lot.rotation.y = p.angle;
    box(lot, 0, -0.015, 0, i === 15 ? 2.62 : 2.4, 0.11, 2.38, stone);
    heights.push(building(lot, i, rotors));
    if (i % 3 === 1) flowerPot(lot, -1.02, 0.61, 0, true);
  }
  // A stepped old quarter gives the center a skyline and the streets a destination.
  const terrace = group(staticTown, -0.48, 0, -0.54);
  cylinder(terrace, 0, 0.47, 0, 3.3, 3.34, 0.94, stone, 32);
  cylinder(terrace, 0, 0.96, 0, 3.36, 3.35, 0.1, stone, 48);
  const square = shape(terrace, new T.CircleGeometry(3.3, 48), surface('paving', 0xf8f0e1, 4, 4), 0, 1.018, 0);
  square.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 36; i++) {
    const a = (i * TAU) / 36;
    if (Math.cos(a) > 0.86) continue;
    const coping = box(terrace, Math.sin(a) * 3.25, 1.17, Math.cos(a) * 3.25, 0.6, 0.29, 0.19, stone);
    coping.rotation.y = a;
  }
  const bench = (x: number, z: number, angle: number) => {
    const b = group(terrace, x, 1.03, z);
    b.rotation.y = angle;
    for (const bx of [-0.33, 0.33]) box(b, bx, 0.12, 0, 0.09, 0.24, 0.31, iron);
    for (const bz of [-0.12, 0, 0.12]) box(b, 0, 0.27, bz, 0.92, 0.055, 0.09, wood);
    box(b, 0, 0.48, -0.15, 0.92, 0.16, 0.065, wood);
  };
  bench(-0.9, 2.25, -0.3);
  bench(1.42, 1.88, 0.68);
  for (const [x, z] of [
    [-2.12, 1.47],
    [2.16, 1.5],
    [-1.0, -2.38],
  ])
    flowerPot(terrace, x, z, 1.04, true);
  const pennants = group(terrace, -0.5, 1.03, 1.18);
  for (const x of [-1.32, 1.38]) cylinder(pennants, x, 1.13, 0, 0.025, 0.04, 2.26, wood, 8);
  for (let k = 0; k < 11; k++) {
    const x = -1.32 + k * 0.248,
      y = 2.22 - 0.24 * Math.sin((k / 11) * Math.PI);
    const next = 2.22 - 0.24 * Math.sin(((k + 1) / 11) * Math.PI);
    beam(pennants, vec(x, y, 0), vec(x + 0.248, next, 0), 0.009, iron);
    const flag = new T.Shape();
    flag.moveTo(0, 0);
    flag.lineTo(0.21, 0);
    flag.lineTo(0.1, -0.28);
    flag.closePath();
    const material = paint(['#b3533c', '#eee0b4', '#4f8581'][k % 3]);
    material.side = T.DoubleSide;
    shape(pennants, new T.ShapeGeometry(flag), material, x, y, 0);
  }
  for (let i = 0; i < 8; i++) box(terrace, 0.4, 0.08 + i * 0.12, 4.2 - i * 0.18, 1.38, 0.14, 0.25, stone);
  const tower = group(terrace, -0.44, 1.02, -0.36);
  tower.scale.setScalar(1.2);
  clockTower(tower, 3.72);
  for (const [x, z, w, h, turn] of [
    [-1.75, -0.72, 1.4, 1.7, 0.3],
    [1.28, -0.89, 1.42, 1.84, -0.65],
    [1.86, 0.6, 1.04, 1.32, 0.32],
    [-1.68, 1.0, 1.1, 1.25, 0.42],
  ]) {
    const hse = group(terrace, x, 1.03, z);
    hse.rotation.y = turn;
    box(hse, 0, h / 2, 0, w, h, 1.25, plaster);
    roof(hse, w, 1.25, h);
    windowBay(hse, -0.17, h - 0.39, 0.64, green);
    const other = group(hse, 0, 0, -0.63);
    other.rotation.y = Math.PI;
    windowBay(other, 0.17, h - 0.39, 0.02, green);
  }
  for (let k = 0; k < 21; k++) {
    const a = (k * TAU) / 21 + 0.13,
      r = 4.7 + 0.4 * Math.sin(k * 2.9);
    tree(staticTown, Math.sin(a) * r, Math.cos(a) * r, 0.68 + 0.24 * (0.5 + 0.5 * Math.cos(k * 1.7)), k % 3 !== 1);
  }
  for (const [x, z] of [
    [-8.7, 4.8],
    [-9.4, 2.5],
    [9.4, -3.5],
    [6.4, -7.5],
    [-5, -8],
    [4.5, 8.5],
  ])
    tree(staticTown, x, z, 0.76, true);
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.44) * TAU) / 12;
    const lamp = group(staticTown, Math.sin(a) * 9.8, 0.11, Math.cos(a) * 9.12);
    lamp.rotation.y = a;
    cylinder(lamp, 0, 0.6, 0, 0.035, 0.065, 1.2, iron, 8);
    box(lamp, 0, 1.32, 0, 0.17, 0.24, 0.17, lamps);
    cylinder(lamp, 0, 1.51, 0, 0.036, 0.19, 0.14, iron, 4);
  }
  staticTown.updateMatrixWorld(true);
  for (const rotor of rotors) dynamic.attach(rotor);
  scene.add(batch(staticTown), dynamic);
  const boats = [
    yacht(scene, 2.68, 12.1, 1.08, -0.06),
    yacht(scene, -5.4, 11.25, 0.9, 1.75),
    yacht(scene, -12.68, -2.8, 1.22, 0.7),
  ];
  const water = sea(scene);
  const updateGulls = harborGulls(scene);
  return {
    heights,
    setEvening(fraction: number) {
      lamps.emissiveIntensity = 0.5 + fraction * 1.7;
      glass.emissive.setHex(0x3c2813).lerp(new T.Color(0xf4aa52), fraction * 0.44);
    },
    update(t: number) {
      water.uniforms.time.value = t;
      updateGulls(t);
      rotors.forEach((r) => (r.rotation.z = t * 0.4));
      boats.forEach((b, i) => {
        b.position.y = -1.01 + Math.sin(t * 1.48 + i) * 0.048;
        b.rotation.z = Math.sin(t * 1.23 + i) * 0.035;
      });
    },
  };
}
