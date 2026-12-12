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
  PlaneGeometry,
  PointLight,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  type Vector3Like,
} from 'three';
import { RULES } from '@shared/sim/rules';
import { WORLD_RADIUS, groundHeight } from '@shared/sim/terrain';
import type { WorldLayout } from '@shared/sim/world';
import { mulberry32 } from '@shared/util/random';

/**
 * The static part of the scene: seabed, ruins, raft, bell and brazier, rebuilt whenever the
 * room's seed changes. Ruins are instanced and split into chunks for distance culling.
 */

export const FOG_COLOR = 0x08151c;
const STONE_PALETTE = [0x8aa3ad, 0x7590a0, 0x9bb3b4, 0x6b8594, 0xa3b5aa, 0x82a0a8];
const GROUND_PALETTE = [0x46706f, 0x4e7a76, 0x3f6667, 0x55807a];
const CHUNK_SIZE = 35;
const CHUNK_RADIUS = CHUNK_SIZE * Math.SQRT1_2;

interface Chunk {
  group: Group;
  centerX: number;
  centerZ: number;
}

export class WorldView {
  readonly scene = new Scene();
  readonly fog = new Fog(FOG_COLOR, 10, 40);
  private readonly ruinMaterial = new MeshLambertMaterial({ color: 0xffffff });
  private readonly ruinGeometries = [makePillarGeometry(), makeBlockGeometry(), makeFallenColumnGeometry()];
  private readonly brazierLight = new PointLight(0xff9a3c, 30, 18, 2);
  private chunks: Chunk[] = [];
  private ground: Mesh | null = null;
  private drawDistance = 50;
  private flameMesh: Mesh;
  private time = 0;
  seed = -1;

  constructor() {
    this.scene.background = new Color(FOG_COLOR);
    this.scene.fog = this.fog;
    this.scene.add(new HemisphereLight(0x35596b, 0x0a1316, 0.9));
    const raft = buildRaft();
    this.scene.add(raft);
    this.brazierLight.position.set(0, 2.2, 0);
    this.scene.add(this.brazierLight);
    this.flameMesh = new Mesh(new SphereGeometry(0.28, 6, 4), new MeshBasicMaterial({ color: 0xffc070, fog: false }));
    this.flameMesh.position.set(0, 1.55, 0);
    this.scene.add(this.flameMesh);
  }

  /** Builds ruins and seabed for a layout. Cheap enough to call on every new run. */
  build(layout: WorldLayout): void {
    if (layout.seed === this.seed) return;
    this.seed = layout.seed;
    for (const chunk of this.chunks) {
      for (const child of chunk.group.children) (child as InstancedMesh).dispose();
      this.scene.remove(chunk.group);
    }
    this.chunks = [];
    if (this.ground) {
      this.ground.geometry.dispose();
      this.scene.remove(this.ground);
    }
    this.ground = buildGround(layout.seed);
    this.scene.add(this.ground);

    const perSide = Math.ceil((WORLD_RADIUS * 2) / CHUNK_SIZE);
    const buckets = new Map<number, Array<Array<{ m: Matrix4; c: Color }>>>();
    const position = new Vector3();
    const rotation = new Quaternion();
    const tilt = new Quaternion();
    const scale = new Vector3();
    const up = new Vector3(0, 1, 0);
    const tiltAxis = new Vector3();

    for (const p of layout.props) {
      const cx = Math.floor((p.x + WORLD_RADIUS) / CHUNK_SIZE);
      const cz = Math.floor((p.z + WORLD_RADIUS) / CHUNK_SIZE);
      const key = cz * perSide + cx;
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, (bucket = [[], [], []]));
      position.set(p.x, p.y, p.z);
      rotation.setFromAxisAngle(up, p.rotY);
      if (p.tiltX !== 0 || p.tiltZ !== 0) {
        tiltAxis.set(p.tiltX, 0, p.tiltZ);
        const angle = tiltAxis.length();
        tilt.setFromAxisAngle(tiltAxis.normalize(), angle);
        rotation.premultiply(tilt);
      }
      scale.set(p.scale, p.scale * p.height, p.scale);
      const color = new Color(STONE_PALETTE[Math.floor(p.shade * STONE_PALETTE.length) % STONE_PALETTE.length]);
      bucket[p.kind].push({ m: new Matrix4().compose(position, rotation, scale), c: color });
    }

    for (const [key, bucket] of buckets) {
      const group = new Group();
      bucket.forEach((items, kind) => {
        if (items.length === 0) return;
        const mesh = new InstancedMesh(this.ruinGeometries[kind], this.ruinMaterial, items.length);
        items.forEach((item, i) => {
          mesh.setMatrixAt(i, item.m);
          mesh.setColorAt(i, item.c);
        });
        mesh.computeBoundingSphere();
        group.add(mesh);
      });
      const cx = key % perSide;
      const cz = Math.floor(key / perSide);
      this.chunks.push({
        group,
        centerX: -WORLD_RADIUS + (cx + 0.5) * CHUNK_SIZE,
        centerZ: -WORLD_RADIUS + (cz + 0.5) * CHUNK_SIZE,
      });
      this.scene.add(group);
    }
  }

  setDrawDistance(meters: number): void {
    this.drawDistance = meters;
  }

  /**
   * Fog closes in with the local lantern: low oil literally means less visible world.
   * That doubles as a free performance win (fewer visible chunks).
   */
  update(dt: number, viewer: Vector3Like, visibleRadius: number): void {
    this.time += dt;
    const far = Math.min(this.drawDistance, Math.max(12, visibleRadius));
    this.fog.far += (far - this.fog.far) * Math.min(1, dt * 3);
    this.fog.near = this.fog.far * 0.3;
    const cull = Math.min(this.drawDistance, this.fog.far + 2);
    for (const chunk of this.chunks) {
      const dx = chunk.centerX - viewer.x;
      const dz = chunk.centerZ - viewer.z;
      chunk.group.visible = Math.sqrt(dx * dx + dz * dz) - CHUNK_RADIUS < cull;
    }
    // Brazier flicker.
    const flicker = 1 + Math.sin(this.time * 11) * 0.06 + Math.sin(this.time * 23.7) * 0.04;
    this.brazierLight.intensity = 30 * flicker;
    this.flameMesh.scale.setScalar(flicker);
  }
}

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

function buildGround(seed: number): Mesh {
  const rand = mulberry32(seed ^ 0x5eabed);
  const size = (WORLD_RADIUS + 25) * 2;
  const geometry = new PlaneGeometry(size, size, 48, 48).toNonIndexed();
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, groundHeight(positions.getX(i), positions.getZ(i)));
  }
  geometry.computeVertexNormals();
  const colors = new Float32Array(positions.count * 3);
  const c = new Color();
  for (let tri = 0; tri < positions.count; tri += 3) {
    c.setHex(GROUND_PALETTE[Math.floor(rand() * GROUND_PALETTE.length)]);
    for (let v = 0; v < 3; v++) {
      colors[(tri + v) * 3] = c.r;
      colors[(tri + v) * 3 + 1] = c.g;
      colors[(tri + v) * 3 + 2] = c.b;
    }
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true }));
}

/** Round plank raft with a brazier in the middle and a bell post. */
function buildRaft(): Group {
  const raft = new Group();
  const wood = new MeshLambertMaterial({ color: 0x8a5a36, flatShading: true });
  const darkWood = new MeshLambertMaterial({ color: 0x5a3a24, flatShading: true });
  const iron = new MeshLambertMaterial({ color: 0x3a3f44, flatShading: true });

  const deck = new Mesh(new CylinderGeometry(RULES.raftRadius, RULES.raftRadius + 0.2, 0.3, 10), wood);
  deck.position.y = 0.05;
  raft.add(deck);
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const post = new Mesh(new BoxGeometry(0.25, 1.1, 0.25), darkWood);
    post.position.set(Math.cos(angle) * (RULES.raftRadius - 0.1), 0.6, Math.sin(angle) * (RULES.raftRadius - 0.1));
    raft.add(post);
  }
  const bowl = new Mesh(new CylinderGeometry(0.55, 0.3, 0.45, 8), iron);
  bowl.position.y = 1.2;
  const stand = new Mesh(new CylinderGeometry(0.12, 0.2, 1, 6), iron);
  stand.position.y = 0.7;
  raft.add(bowl, stand);

  // Bell: ring it (interact) to cast off.
  const bellPost = new Mesh(new BoxGeometry(0.18, 2.6, 0.18), darkWood);
  bellPost.position.set(1.4, 1.4, 0);
  const bellArm = new Mesh(new BoxGeometry(0.9, 0.14, 0.14), darkWood);
  bellArm.position.set(1.75, 2.6, 0);
  const bell = new Mesh(new CylinderGeometry(0.16, 0.32, 0.4, 7), new MeshLambertMaterial({ color: 0xc9a24a, flatShading: true }));
  bell.position.set(2.1, 2.3, 0);
  raft.add(bellPost, bellArm, bell);
  return raft;
}
