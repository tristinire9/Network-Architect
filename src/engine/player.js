// First-person body: movement, collision and look.
import * as THREE from 'three';

export const EYE = 1.65, CROUCH = 0.9, RADIUS = 0.3;
const WALK = 3.6, SPRINT = 6.5, MAX_PITCH = 1.5;

export class Player {
  constructor(camera) {
    this.camera = camera;
    camera.rotation.order = 'YXZ';
    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.eye = EYE;
    this.keys = new Set();
    this.bounds = null; this.colliders = [];
    this.crouchLock = false;
    this.walked = 0; this.bob = 0;
    this.onStep = () => {};
  }

  setWorld(world, bounds) { this.colliders = world.colliders; this.bounds = bounds; }

  place(x, z, yaw, pitch = 0) {
    this.pos.set(x, 0, z);
    if (yaw != null) this.yaw = yaw;
    this.pitch = pitch;
    this.vel.set(0, 0, 0);
    this.crouchLock = false;
    this.resolve(this.pos);
    this.eye = EYE;
    this.sync();
  }

  look(dx, dy, sens, invert, zoomed) {
    const k = 0.0022 * sens * (zoomed ? 0.4 : 1);
    this.yaw -= dx * k;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch - dy * k * (invert ? -1 : 1)));
  }

  /** Push a circle out of everything solid. Returns true if it had to move. */
  resolve(p) {
    let moved = false;
    for (let pass = 0; pass < 4; pass++) {
      let hit = false;
      for (const c of this.colliders) {
        if (c.y0 > 1.75 || c.y1 < 0.25) continue;
        const dx = p.x - c.x, dz = p.z - c.z;
        const reach = Math.hypot(c.hw, c.hd) + RADIUS;
        if (dx * dx + dz * dz > reach * reach) continue;
        const x = dx * c.cos - dz * c.sin, z = dx * c.sin + dz * c.cos;
        const qx = Math.max(-c.hw, Math.min(c.hw, x)), qz = Math.max(-c.hd, Math.min(c.hd, z));
        let ox = x - qx, oz = z - qz;
        const d = Math.hypot(ox, oz);
        if (d >= RADIUS) continue;
        if (d > 1e-6) { const k = (RADIUS - d) / d; ox *= k; oz *= k; } else {
          const ex = c.hw - Math.abs(x), ez = c.hd - Math.abs(z);
          if (ex < ez) { ox = (x < 0 ? -1 : 1) * (ex + RADIUS); oz = 0; } else { ox = 0; oz = (z < 0 ? -1 : 1) * (ez + RADIUS); }
        }
        p.x += ox * c.cos + oz * c.sin;
        p.z += -ox * c.sin + oz * c.cos;
        hit = moved = true;
      }
      if (this.bounds) {
        const x = Math.max(this.bounds.min[0] + RADIUS, Math.min(this.bounds.max[0] - RADIUS, p.x));
        const z = Math.max(this.bounds.min[1] + RADIUS, Math.min(this.bounds.max[1] - RADIUS, p.z));
        if (x !== p.x || z !== p.z) { p.x = x; p.z = z; moved = true; }
      }
      if (!hit) break;
    }
    return moved;
  }

  /** Is this floor point free to stand on? */
  free(x, z) {
    const q = this._q ??= new THREE.Vector3();
    q.set(x, 0, z);
    this.resolve(q);
    return Math.hypot(q.x - x, q.z - z) < 0.02;
  }

  update(dt, active) {
    const k = this.keys, on = (...c) => active && c.some((x) => k.has(x));
    let fx = (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0);
    let fz = (on('KeyS', 'ArrowDown') ? 1 : 0) - (on('KeyW', 'ArrowUp') ? 1 : 0);
    const crouch = on('KeyC');
    if (fx || fz || crouch) this.crouchLock = false;
    const low = crouch || this.crouchLock;
    const speed = low ? WALK * 0.5 : on('ShiftLeft', 'ShiftRight') ? SPRINT : WALK;
    const len = Math.hypot(fx, fz) || 1;
    fx /= len; fz /= len;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const wx = (fx * c + fz * s) * speed, wz = (-fx * s + fz * c) * speed;
    const a = 1 - Math.exp(-dt * 14);
    this.vel.x += (wx - this.vel.x) * a; this.vel.z += (wz - this.vel.z) * a;
    const dist = Math.hypot(this.vel.x, this.vel.z) * dt;
    if (dist > 1e-5) {
      const x0 = this.pos.x, z0 = this.pos.z;
      const n = Math.max(1, Math.ceil(dist / 0.12));
      for (let i = 0; i < n; i++) { this.pos.x += (this.vel.x * dt) / n; this.pos.z += (this.vel.z * dt) / n; this.resolve(this.pos); }
      const went = Math.hypot(this.pos.x - x0, this.pos.z - z0);
      this.walked += went; this.bob += went;
      if (this.walked > (speed > WALK ? 1.15 : 0.82)) { this.walked = 0; this.onStep(); }
    }
    this.eye += ((low ? CROUCH : EYE) - this.eye) * (1 - Math.exp(-dt * 12));
    this.sync();
  }

  sync() {
    this.camera.position.set(this.pos.x, this.pos.y + this.eye, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    this.camera.updateMatrixWorld();
  }
}
