import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  OctahedronGeometry,
  PerspectiveCamera,
  PointLight,
  Vector3,
  type Scene,
} from 'three';
import { PLAYER_COLORS } from '@shared/protocol';
import { RULES, lightRadius } from '@shared/sim/rules';
import { groundHeight } from '@shared/sim/terrain';
import type { GameStateView, PlayerView } from '@shared/stateTypes';
import { Interpolator, type Sample } from '../net/Interpolator';
import { el } from '../ui/dom';

const INTERP_DELAY_MS = 110;
const MAX_RELICS = 32;
const MAX_OIL_CANS = 24;
const MAX_GLOOMS = 20;
const MAX_BEAMS = 6;
const MAX_REMOTE_LIGHTS = 5;
const NAME_TAG_RANGE = 28;

const bodyGeometry = new CylinderGeometry(0.3, 0.38, 1.1, 6);
bodyGeometry.translate(0, 0.65, 0);
const headGeometry = new BoxGeometry(0.42, 0.38, 0.42);
headGeometry.translate(0, 1.42, 0);
const lanternGeometry = new BoxGeometry(0.16, 0.22, 0.16);

interface Avatar {
  group: Group;
  lantern: Mesh;
  lanternMaterial: MeshBasicMaterial;
  tag: HTMLElement;
  interp: Interpolator;
  sample: Sample;
  colorIndex: number;
}

/** Lantern intensity/distance for a given light radius (physically based falloff, decay 2). */
export function lanternLight(light: PointLight, radius: number): void {
  light.distance = radius * 1.7;
  light.intensity = 4 + radius * radius * 0.55;
}

export class EntityView {
  private readonly avatars = new Map<string, Avatar>();
  private readonly gloomInterp = new Map<string, { interp: Interpolator; sample: Sample; phase: number }>();
  private readonly relicMesh: InstancedMesh;
  private readonly oilMesh: InstancedMesh;
  private readonly gloomBody: InstancedMesh;
  private readonly gloomEyes: InstancedMesh;
  private readonly beams: LineSegments;
  private readonly beamPositions = new Float32Array(MAX_BEAMS * 2 * 3);
  private readonly remoteLights: PointLight[] = [];
  readonly localLantern = new PointLight(0xffb45a, 20, 16, 2);
  private readonly tagLayer: HTMLElement;
  private readonly dummy = new Object3D();
  private readonly hidden = new Matrix4().makeScale(0, 0, 0);
  private readonly tmp = new Vector3();
  private readonly lightOrder: Array<{ id: string; d: number }> = [];
  private activeRemoteLights = 0;
  private time = 0;

  constructor(
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
  ) {
    this.relicMesh = new InstancedMesh(
      new OctahedronGeometry(0.32, 0),
      new MeshBasicMaterial({ color: 0xffd36b, fog: false }),
      MAX_RELICS,
    );
    this.relicMesh.frustumCulled = false;
    const canGeometry = new CylinderGeometry(0.22, 0.22, 0.5, 6);
    canGeometry.translate(0, 0.25, 0);
    this.oilMesh = new InstancedMesh(canGeometry, new MeshLambertMaterial({ color: 0xb8432f, flatShading: true }), MAX_OIL_CANS);
    this.oilMesh.frustumCulled = false;
    this.gloomBody = new InstancedMesh(new IcosahedronGeometry(0.45, 0), new MeshBasicMaterial({ color: 0x03080a }), MAX_GLOOMS);
    this.gloomBody.frustumCulled = false;
    const eyes = new BoxGeometry(0.09, 0.09, 0.05);
    const eyeL = eyes.clone().translate(-0.14, 0.08, -0.42);
    const eyeR = eyes.clone().translate(0.14, 0.08, -0.42);
    this.gloomEyes = new InstancedMesh(mergeTwo(eyeL, eyeR), new MeshBasicMaterial({ color: 0xbff8ff, fog: false }), MAX_GLOOMS);
    this.gloomEyes.frustumCulled = false;
    for (const mesh of [this.relicMesh, this.oilMesh, this.gloomBody, this.gloomEyes]) {
      mesh.count = 0;
      scene.add(mesh);
    }

    const beamGeometry = new BufferGeometry();
    beamGeometry.setAttribute('position', new BufferAttribute(this.beamPositions, 3));
    this.beams = new LineSegments(beamGeometry, new LineBasicMaterial({ color: 0xffc070, fog: false }));
    this.beams.frustumCulled = false;
    scene.add(this.beams);

    for (let i = 0; i < MAX_REMOTE_LIGHTS; i++) {
      const light = new PointLight(0xffb45a, 0, 10, 2);
      light.visible = false;
      this.remoteLights.push(light);
      scene.add(light);
    }
    this.localLantern.position.set(0.35, -0.3, -0.35);
    camera.add(this.localLantern);
    scene.add(camera);

    this.tagLayer = el('div', { id: 'name-tags' });
    document.body.append(this.tagLayer);
  }

  /** Changing the light count recompiles shaders once, so it's only done on preset changes. */
  setRemoteLightCount(count: number): void {
    this.activeRemoteLights = Math.max(0, Math.min(MAX_REMOTE_LIGHTS, count));
    this.remoteLights.forEach((light, i) => {
      light.visible = i < this.activeRemoteLights;
      light.intensity = 0;
    });
  }

  /** Record a snapshot of everything that moves; called once per state patch. */
  onPatch(state: GameStateView, localId: string, now: number): void {
    state.players.forEach((p, id) => {
      if (id === localId) return;
      let avatar = this.avatars.get(id);
      if (!avatar) {
        avatar = this.createAvatar(p);
        this.avatars.set(id, avatar);
        avatar.interp.reset(now, p.x, p.y, p.z, p.yaw);
        return;
      }
      avatar.interp.push(now, p.x, p.y, p.z, p.yaw);
    });
    for (const [id, avatar] of this.avatars) {
      if (!state.players.get(id)) {
        this.scene.remove(avatar.group);
        avatar.lanternMaterial.dispose();
        avatar.tag.remove();
        this.avatars.delete(id);
      }
    }
    state.glooms.forEach((g, id) => {
      let entry = this.gloomInterp.get(id);
      if (!entry) {
        entry = { interp: new Interpolator(), sample: { x: 0, y: 0, z: 0, yaw: 0 }, phase: Math.random() * 10 };
        entry.interp.reset(now, g.x, 0, g.z, 0);
        this.gloomInterp.set(id, entry);
        return;
      }
      entry.interp.push(now, g.x, 0, g.z, 0);
    });
    for (const id of this.gloomInterp.keys()) if (!state.glooms.get(id)) this.gloomInterp.delete(id);
  }

  update(state: GameStateView, localId: string, now: number, dt: number, local: Vector3): void {
    this.time += dt;
    const renderTime = now - INTERP_DELAY_MS;
    const self = state.players.get(localId);

    // Local lantern follows the camera; its reach is the player's oil.
    lanternLight(this.localLantern, self ? lightRadius(self.oil, self.downed) : 6);

    // Remote players.
    for (const [id, avatar] of this.avatars) {
      const p = state.players.get(id);
      if (!p) continue;
      avatar.interp.sample(renderTime, avatar.sample);
      const s = avatar.sample;
      avatar.group.position.set(s.x, s.y, s.z);
      avatar.group.rotation.set(p.downed ? -Math.PI / 2 : 0, s.yaw, 0, 'YXZ');
      if (p.downed) avatar.group.position.y += 0.35;
      const lit = p.downed ? 0.15 : 0.35 + (p.oil / RULES.oilMax) * 0.65;
      avatar.lanternMaterial.color.setRGB(1 * lit + 0.1, 0.72 * lit + 0.05, 0.38 * lit);
      avatar.group.visible = p.connected || this.time % 1 < 0.5; // blink while reconnecting
      this.updateTag(avatar, p, local);
    }
    this.assignRemoteLights(state, local);

    // Relics: on the ground (bobbing), carried overhead, or stacked on the raft once delivered.
    let relicCount = 0;
    let deliveredIndex = 0;
    state.relics.forEach((r) => {
      if (relicCount >= MAX_RELICS) return;
      const d = this.dummy;
      if (r.delivered) {
        const angle = deliveredIndex * 2.399; // golden angle spiral around the brazier
        const radius = 1.1 + (deliveredIndex % 5) * 0.32;
        d.position.set(Math.cos(angle) * radius, 0.45 + Math.floor(deliveredIndex / 12) * 0.3, Math.sin(angle) * radius);
        deliveredIndex++;
      } else if (r.carriedBy) {
        const carrier = r.carriedBy === localId ? local : this.avatars.get(r.carriedBy)?.group.position;
        if (r.carriedBy === localId) {
          // Held in front of the camera, low in view.
          this.tmp.set(0, -0.55, -1.1).applyQuaternion(this.camera.quaternion).add(this.camera.position);
          d.position.copy(this.tmp);
        } else if (carrier) {
          d.position.set(carrier.x, carrier.y + 2.1, carrier.z);
        } else {
          d.position.set(r.x, groundHeight(r.x, r.z) + 2.1, r.z);
        }
      } else {
        d.position.set(r.x, groundHeight(r.x, r.z) + 0.6 + Math.sin(this.time * 2 + r.x) * 0.12, r.z);
      }
      d.rotation.set(0, this.time * 1.5 + r.z, 0);
      d.scale.setScalar(r.carriedBy === localId ? 0.6 : 1);
      d.updateMatrix();
      this.relicMesh.setMatrixAt(relicCount++, d.matrix);
    });
    this.relicMesh.count = relicCount;
    this.relicMesh.instanceMatrix.needsUpdate = true;

    let canCount = 0;
    state.oilCans.forEach((c) => {
      if (c.taken || canCount >= MAX_OIL_CANS) return;
      this.dummy.position.set(c.x, groundHeight(c.x, c.z), c.z);
      this.dummy.rotation.set(0, c.x, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.oilMesh.setMatrixAt(canCount++, this.dummy.matrix);
    });
    this.oilMesh.count = canCount;
    this.oilMesh.instanceMatrix.needsUpdate = true;

    // Glooms: hovering shadows with glowing eyes, always facing their prey (the camera is close enough).
    let gloomCount = 0;
    for (const [id, entry] of this.gloomInterp) {
      const g = state.glooms.get(id);
      if (!g || gloomCount >= MAX_GLOOMS) continue;
      entry.interp.sample(renderTime, entry.sample);
      const s = entry.sample;
      const bob = Math.sin(this.time * 3 + entry.phase) * 0.15;
      this.dummy.position.set(s.x, groundHeight(s.x, s.z) + 1.0 + bob, s.z);
      this.dummy.rotation.set(0, Math.atan2(s.x - local.x, s.z - local.z), 0);
      const squash = g.fleeing ? 0.75 : 1 + Math.sin(this.time * 6 + entry.phase) * 0.08;
      this.dummy.scale.set(1 / squash, squash, 1 / squash);
      this.dummy.updateMatrix();
      this.gloomBody.setMatrixAt(gloomCount, this.dummy.matrix);
      this.gloomEyes.setMatrixAt(gloomCount, g.fleeing ? this.hidden : this.dummy.matrix);
      gloomCount++;
    }
    this.gloomBody.count = gloomCount;
    this.gloomEyes.count = gloomCount;
    this.gloomBody.instanceMatrix.needsUpdate = true;
    this.gloomEyes.instanceMatrix.needsUpdate = true;

    // Flame-sharing beams.
    let beam = 0;
    state.players.forEach((p, id) => {
      if (!p.sharingWith || beam >= MAX_BEAMS) return;
      const from = this.positionOf(id, localId, local);
      const to = this.positionOf(p.sharingWith, localId, local);
      if (!from || !to) return;
      const o = beam * 6;
      const wobble = Math.sin(this.time * 20) * 0.05;
      this.beamPositions[o] = from.x;
      this.beamPositions[o + 1] = from.y + 1.0 + wobble;
      this.beamPositions[o + 2] = from.z;
      this.beamPositions[o + 3] = to.x;
      this.beamPositions[o + 4] = to.y + 1.0 - wobble;
      this.beamPositions[o + 5] = to.z;
      beam++;
    });
    this.beams.geometry.setDrawRange(0, beam * 2);
    (this.beams.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }

  /** Removes everything when leaving a room. */
  clear(): void {
    for (const avatar of this.avatars.values()) {
      this.scene.remove(avatar.group);
      avatar.lanternMaterial.dispose();
      avatar.tag.remove();
    }
    this.avatars.clear();
    this.gloomInterp.clear();
    this.relicMesh.count = 0;
    this.oilMesh.count = 0;
    this.gloomBody.count = 0;
    this.gloomEyes.count = 0;
    this.beams.geometry.setDrawRange(0, 0);
    for (const light of this.remoteLights) light.intensity = 0;
  }

  private positionOf(id: string, localId: string, local: Vector3): Vector3 | null {
    if (id === localId) return local;
    return this.avatars.get(id)?.group.position ?? null;
  }

  private createAvatar(p: PlayerView): Avatar {
    const color = new Color(PLAYER_COLORS[p.colorIndex] ?? PLAYER_COLORS[0]);
    const group = new Group();
    const body = new Mesh(bodyGeometry, new MeshLambertMaterial({ color, flatShading: true }));
    const head = new Mesh(headGeometry, new MeshLambertMaterial({ color: color.clone().multiplyScalar(0.55), flatShading: true }));
    const lanternMaterial = new MeshBasicMaterial({ color: 0xffb45a });
    const lantern = new Mesh(lanternGeometry, lanternMaterial);
    lantern.position.set(0.38, 0.85, -0.25);
    group.add(body, head, lantern);
    this.scene.add(group);
    const tag = el('div', { className: 'name-tag', textContent: p.name });
    tag.style.setProperty('--player-color', `#${color.getHexString()}`);
    this.tagLayer.append(tag);
    return { group, lantern, lanternMaterial, tag, interp: new Interpolator(), sample: { x: 0, y: 0, z: 0, yaw: 0 }, colorIndex: p.colorIndex };
  }

  private updateTag(avatar: Avatar, p: PlayerView, local: Vector3): void {
    const pos = avatar.group.position;
    const distance = Math.hypot(pos.x - local.x, pos.z - local.z);
    this.tmp.set(pos.x, pos.y + (p.downed ? 1.0 : 2.0), pos.z).project(this.camera);
    const visible = distance < NAME_TAG_RANGE && this.tmp.z < 1 && Math.abs(this.tmp.x) < 1.1 && Math.abs(this.tmp.y) < 1.1;
    avatar.tag.hidden = !visible;
    if (!visible) return;
    const x = (this.tmp.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-this.tmp.y * 0.5 + 0.5) * window.innerHeight;
    avatar.tag.style.transform = `translate(-50%, -100%) translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    const label = p.downed ? `${p.name} — needs your flame!` : p.name;
    if (avatar.tag.textContent !== label) avatar.tag.textContent = label;
    avatar.tag.classList.toggle('downed', p.downed);
  }

  /** Give the limited pool of real lights to the nearest remote lanterns. */
  private assignRemoteLights(state: GameStateView, local: Vector3): void {
    if (this.activeRemoteLights === 0) return;
    this.lightOrder.length = 0;
    for (const [id, avatar] of this.avatars) {
      const p = state.players.get(id);
      if (!p || !p.connected) continue;
      const pos = avatar.group.position;
      this.lightOrder.push({ id, d: Math.hypot(pos.x - local.x, pos.z - local.z) });
    }
    this.lightOrder.sort((a, b) => a.d - b.d);
    for (let i = 0; i < this.activeRemoteLights; i++) {
      const light = this.remoteLights[i];
      const entry = this.lightOrder[i];
      const p = entry ? state.players.get(entry.id) : undefined;
      if (!entry || !p) {
        light.intensity = 0;
        continue;
      }
      const pos = this.avatars.get(entry.id)!.group.position;
      light.position.set(pos.x, pos.y + 1.2, pos.z);
      lanternLight(light, lightRadius(p.oil, p.downed));
    }
  }
}

function mergeTwo(a: BufferGeometry, b: BufferGeometry): BufferGeometry {
  const ga = a.index ? a.toNonIndexed() : a;
  const gb = b.index ? b.toNonIndexed() : b;
  const pa = ga.getAttribute('position').array as Float32Array;
  const pb = gb.getAttribute('position').array as Float32Array;
  const merged = new Float32Array(pa.length + pb.length);
  merged.set(pa, 0);
  merged.set(pb, pa.length);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(merged, 3));
  return geometry;
}
