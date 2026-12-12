import { Vector3, type Camera } from 'three';
import type { Input } from '../input/Input';
import { WORLD_HALF_SIZE, groundHeight } from '../render/TestScene';

const EYE_HEIGHT = 1.6;
const WALK_SPEED = 4;
const SPRINT_SPEED = 7;
const JUMP_SPEED = 5.5;
const GRAVITY = 18;
const MOUSE_RADIANS_PER_PIXEL = 0.0022;
const PITCH_LIMIT = 1.45;

export interface LookSettings {
  mouseSensitivity: number;
  invertY: boolean;
  keyboardTurnSpeed: number;
}

/**
 * First-person walking for the Phase 2 test scene. Follows the ground height, no collision with
 * ruins yet: real collision lives in shared/sim in Phase 3 so client and server run the same code.
 */
export class PlayerController {
  readonly position = new Vector3(0, groundHeight(0, 0), 0);
  yaw = 0;
  pitch = 0;
  private verticalSpeed = 0;
  private grounded = true;

  update(dt: number, input: Input, look: LookSettings): void {
    const mouseScale = MOUSE_RADIANS_PER_PIXEL * look.mouseSensitivity;
    this.yaw -= input.mouseDX * mouseScale;
    this.pitch -= input.mouseDY * mouseScale * (look.invertY ? -1 : 1);

    const turn = axis(input.isDown('turnLeft'), input.isDown('turnRight'));
    const tilt = axis(input.isDown('lookUp'), input.isDown('lookDown'));
    this.yaw += turn * look.keyboardTurnSpeed * dt;
    this.pitch += tilt * look.keyboardTurnSpeed * dt;
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch));

    let forward = axis(input.isDown('moveForward'), input.isDown('moveBack'));
    let strafe = axis(input.isDown('moveRight'), input.isDown('moveLeft'));
    if (forward !== 0 && strafe !== 0) {
      forward *= Math.SQRT1_2;
      strafe *= Math.SQRT1_2;
    }
    const speed = (input.isDown('sprint') ? SPRINT_SPEED : WALK_SPEED) * dt;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // Camera looks down -Z at yaw 0.
    this.position.x += (-sin * forward + cos * strafe) * speed;
    this.position.z += (-cos * forward - sin * strafe) * speed;

    const limit = WORLD_HALF_SIZE - 1;
    this.position.x = Math.max(-limit, Math.min(limit, this.position.x));
    this.position.z = Math.max(-limit, Math.min(limit, this.position.z));

    const ground = groundHeight(this.position.x, this.position.z);
    if (this.grounded && input.wasPressed('jump')) {
      this.grounded = false;
      this.verticalSpeed = JUMP_SPEED;
    }
    if (this.grounded) {
      this.position.y = ground;
    } else {
      this.verticalSpeed -= GRAVITY * dt;
      this.position.y += this.verticalSpeed * dt;
      if (this.position.y <= ground) {
        this.position.y = ground;
        this.verticalSpeed = 0;
        this.grounded = true;
      }
    }
  }

  applyToCamera(camera: Camera): void {
    camera.position.set(this.position.x, this.position.y + EYE_HEIGHT, this.position.z);
    camera.rotation.set(this.pitch, this.yaw, 0);
  }
}

function axis(positive: boolean, negative: boolean): number {
  return (positive ? 1 : 0) - (negative ? 1 : 0);
}
