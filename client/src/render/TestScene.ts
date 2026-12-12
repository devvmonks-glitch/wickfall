import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Scene,
  Vector3,
  type Camera,
  type Vector3Like,
} from 'three';
import { mulberry32 } from '@shared/util/random';

/**
 * Phase 2 benchmark scene: a stylized sunken-city ruin field.
 * It exists to measure rendering cost, not as game content.
 *
 * Techniques exercised: instanced rendering, chunked spatial partitioning with
 * distance culling (plus Three.js frustum culling per chunk), flat-shaded
 * low-poly geometry with per-instance colors (no textures), fog, and a
 * configurable number of dynamic point lights.
 */

export const WORLD_HALF_SIZE = 80;
const CHUNKS_PER_SIDE = 4;
const CHUNK_SIZE = (WORLD_HALF_SIZE * 2) / CHUNKS_PER_SIDE;
const CHUNK_RADIUS = CHUNK_SIZE * Math.SQRT1_2; // half of the chunk diagonal
const MAX_EXTRA_LIGHTS = 5;

export const FOG_COLOR = 0x0a1820;
const LANTERN_COLOR = 0xffb45a;
const WISP_COLOR = 0x7fe0d0;
// Hex values are sRGB; Three.js converts to linear, so these need to be brighter than they look.
const STONE_PALETTE = [0x8aa3ad, 0x7590a0, 0x9bb3b4, 0x6b8594, 0xa3b5aa, 0x82a0a8];
const GROUND_PALETTE = [0x46706f, 0x4e7a76, 0x3f6667, 0x55807a];

/** Ground height in meters. Smooth and deterministic so movement code can query it. */
export function groundHeight(x: number, z: number): number {
  return Math.sin(x * 0.15) * 0.35 + Math.cos(z * 0.12) * 0.35 + Math.sin((x + z) * 0.31) * 0.15;
}

interface Chunk {
  readonly group: Group;
  readonly centerX: number;
  readonly centerZ: number;
}

export class TestScene {
  readonly scene = new Scene();
  readonly objectCount: number;
  private readonly chunks: Chunk[] = [];
  private readonly fog = new Fog(FOG_COLOR, 10, 50);
  private readonly lantern = new PointLight(LANTERN_COLOR, 18, 16, 2);
  private readonly wispLights: PointLight[] = [];
  private readonly wispMesh: InstancedMesh;
  private readonly tmpMatrix = new Matrix4();
  private drawDistance = 50;
  private activeWisps = 0;
  private time = 0;

  constructor(objectCount: number, seed = 1337) {
    this.objectCount = objectCount;
    const rand = mulberry32(seed);

    this.scene.background = new Color(FOG_COLOR);
    this.scene.fog = this.fog;
    this.scene.add(new HemisphereLight(0x3b5f73, 0x0b1418, 1.1));
    this.scene.add(buildGround(rand));
    this.buildRuins(rand);

    const wispMaterial = new MeshBasicMaterial({ color: WISP_COLOR, fog: false });
    this.wispMesh = new InstancedMesh(new OctahedronGeometry(0.15, 0), wispMaterial, MAX_EXTRA_LIGHTS);
    this.wispMesh.frustumCulled = false; // instances move every frame; bounds would go stale
    this.wispMesh.count = 0;
    this.scene.add(this.wispMesh);
    for (let i = 0; i < MAX_EXTRA_LIGHTS; i++) {
      const light = new PointLight(WISP_COLOR, 6, 10, 2);
      light.visible = false;
      this.wispLights.push(light);
      this.scene.add(light);
    }
  }

  /** The lantern rides on the camera, so the camera must be part of the scene graph. */
  attachCamera(camera: Camera): void {
    this.scene.add(camera);
    this.lantern.position.set(0.35, -0.25, -0.3);
    camera.add(this.lantern);
  }

  setDrawDistance(meters: number): void {
    this.drawDistance = meters;
    this.fog.near = meters * 0.35;
    this.fog.far = meters;
  }

  /** Changing the light count makes Three.js recompile shaders once (a brief hitch). */
  setExtraLights(count: number): void {
    this.activeWisps = Math.max(0, Math.min(MAX_EXTRA_LIGHTS, count));
    for (let i = 0; i < MAX_EXTRA_LIGHTS; i++) this.wispLights[i].visible = i < this.activeWisps;
    this.wispMesh.count = this.activeWisps;
  }

  update(dt: number, viewer: Vector3Like): void {
    this.time += dt;

    // Distance culling per chunk. Frustum culling is then done by Three.js per InstancedMesh.
    for (const chunk of this.chunks) {
      const dx = chunk.centerX - viewer.x;
      const dz = chunk.centerZ - viewer.z;
      chunk.group.visible = Math.sqrt(dx * dx + dz * dz) - CHUNK_RADIUS < this.drawDistance;
    }

    // Wisps orbit the viewer so their lights are always on screen (worst case for lighting cost).
    for (let i = 0; i < this.activeWisps; i++) {
      const angle = this.time * (0.4 + 0.13 * i) + i * 2.1;
      const radius = 5 + 2 * Math.sin(this.time * 0.3 + i);
      const x = viewer.x + Math.cos(angle) * radius;
      const z = viewer.z + Math.sin(angle) * radius;
      const y = groundHeight(x, z) + 1.3 + 0.5 * Math.sin(this.time * 1.7 + i);
      this.wispLights[i].position.set(x, y, z);
      this.wispMesh.setMatrixAt(i, this.tmpMatrix.makeTranslation(x, y, z));
    }
    if (this.activeWisps > 0) this.wispMesh.instanceMatrix.needsUpdate = true;
  }

  private buildRuins(rand: () => number): void {
    const material = new MeshLambertMaterial({ color: 0xffffff });
    const variants = [makePillarGeometry(), makeBlockGeometry(), makeFallenColumnGeometry()];
    const weights = [0.45, 0.35, 0.2];

    // Bucket instance transforms by chunk and variant.
    const buckets: Array<Array<Array<{ matrix: Matrix4; color: Color }>>> = [];
    for (let c = 0; c < CHUNKS_PER_SIDE * CHUNKS_PER_SIDE; c++) buckets.push(variants.map(() => []));

    const position = new Vector3();
    const rotation = new Quaternion();
    const scale = new Vector3();
    const up = new Vector3(0, 1, 0);
    const tilt = new Quaternion();
    const tiltAxis = new Vector3();
    const limit = WORLD_HALF_SIZE - 2;

    for (let i = 0; i < this.objectCount; i++) {
      let x = 0;
      let z = 0;
      do {
        x = (rand() * 2 - 1) * limit;
        z = (rand() * 2 - 1) * limit;
      } while (x * x + z * z < 16); // keep the spawn point clear

      const roll = rand();
      const variant = roll < weights[0] ? 0 : roll < weights[0] + weights[1] ? 1 : 2;
      const s = 0.7 + rand() * 0.7;
      scale.set(s, variant === 0 ? s * (0.6 + rand() * 0.8) : s, s);
      position.set(x, groundHeight(x, z) - 0.1, z);
      rotation.setFromAxisAngle(up, rand() * Math.PI * 2);
      if (variant === 0) {
        // Ruined pillars lean a little.
        tiltAxis.set(rand() - 0.5, 0, rand() - 0.5).normalize();
        tilt.setFromAxisAngle(tiltAxis, rand() * 0.15);
        rotation.premultiply(tilt);
      }
      const color = new Color(STONE_PALETTE[Math.floor(rand() * STONE_PALETTE.length)]);
      color.offsetHSL(0, 0, (rand() - 0.5) * 0.06);

      const cx = Math.min(CHUNKS_PER_SIDE - 1, Math.floor((x + WORLD_HALF_SIZE) / CHUNK_SIZE));
      const cz = Math.min(CHUNKS_PER_SIDE - 1, Math.floor((z + WORLD_HALF_SIZE) / CHUNK_SIZE));
      buckets[cz * CHUNKS_PER_SIDE + cx][variant].push({
        matrix: new Matrix4().compose(position, rotation, scale),
        color,
      });
    }

    for (let cz = 0; cz < CHUNKS_PER_SIDE; cz++) {
      for (let cx = 0; cx < CHUNKS_PER_SIDE; cx++) {
        const group = new Group();
        const perVariant = buckets[cz * CHUNKS_PER_SIDE + cx];
        perVariant.forEach((items, v) => {
          if (items.length === 0) return;
          const mesh = new InstancedMesh(variants[v], material, items.length);
          items.forEach((item, idx) => {
            mesh.setMatrixAt(idx, item.matrix);
            mesh.setColorAt(idx, item.color);
          });
          mesh.computeBoundingSphere();
          group.add(mesh);
        });
        this.chunks.push({
          group,
          centerX: -WORLD_HALF_SIZE + (cx + 0.5) * CHUNK_SIZE,
          centerZ: -WORLD_HALF_SIZE + (cz + 0.5) * CHUNK_SIZE,
        });
        this.scene.add(group);
      }
    }
  }
}

/** Non-indexed geometry gives each face its own normals = flat-shaded low-poly look. */
function flat(geometry: BufferGeometry): BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry;
  result.computeVertexNormals();
  return result;
}

function makePillarGeometry(): BufferGeometry {
  const g = flat(new CylinderGeometry(0.42, 0.55, 5, 6, 1));
  g.translate(0, 2.5, 0);
  return g;
}

function makeBlockGeometry(): BufferGeometry {
  const g = flat(new BoxGeometry(2, 1, 1.4));
  g.translate(0, 0.5, 0);
  return g;
}

function makeFallenColumnGeometry(): BufferGeometry {
  const g = flat(new CylinderGeometry(0.45, 0.45, 4, 6, 1));
  g.rotateZ(Math.PI / 2);
  g.translate(0, 0.4, 0);
  return g;
}

function buildGround(rand: () => number): Mesh {
  const size = WORLD_HALF_SIZE * 2;
  const geometry = new PlaneGeometry(size, size, 40, 40).toNonIndexed();
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, groundHeight(positions.getX(i), positions.getZ(i)));
  }
  geometry.computeVertexNormals();

  // One color per triangle for a faceted look.
  const colors = new Float32Array(positions.count * 3);
  const c = new Color();
  for (let tri = 0; tri < positions.count; tri += 3) {
    c.setHex(GROUND_PALETTE[Math.floor(rand() * GROUND_PALETTE.length)]);
    for (let v = 0; v < 3; v++) colors.set([c.r, c.g, c.b], (tri + v) * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));

  return new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true }));
}
