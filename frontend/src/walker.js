// Tiny animation brain for the little reader who lives on the shelves.
//
// A Walker moves one DOM element along horizontal "tracks" (shelf planks, the
// desk under the notebook). With no script running it follows the pointer:
// it walks along its own track and paraglides to another one when the
// pointer stays over a different shelf. Scripted moves (walkTo, glideTo, act)
// return promises so a sequence such as "go to the book, tug it, hand it
// over" reads as plain async code.
//
// The element's position is written straight to style.transform from a
// requestAnimationFrame loop (no React re-render per frame); its pose is
// exposed as data-pose, and the CSS animates arms and legs from that.

export const CHAR_W = 36;
export const CHAR_H = 54;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const easeInOut = (k) => 0.5 - Math.cos(Math.PI * k) / 2;

export class Walker {
  constructor(el, { tracks, speed = 150, z = 0 } = {}) {
    this.z = z; // depth in the 3D shelf scene: the front edge of the plank
    this.el = el;
    this.getTracks = tracks;
    this.speed = speed;
    this.x = 0;
    this.y = 0;
    this.track = 0;
    this.facing = 1;
    this.task = null;
    this.busy = false; // true while a script runs: the pointer is ignored
    this.pointer = null;
    this.pending = null; // { track, since } before an automatic glide
    this.pose = '';
    this.raf = 0;
    this.last = 0;
    el.style.setProperty('--face', '1');
    this.setPose('idle');
  }

  tracks() {
    return this.getTracks() ?? [];
  }

  place(track, x) {
    const t = this.tracks()[track];
    if (!t) return;
    this.track = track;
    this.x = clamp(x, t.x0, t.x1);
    this.y = t.y;
    this.render();
  }

  start() {
    if (this.raf) return;
    const loop = (now) => {
      const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
      this.last = now;
      this.tick(dt, now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.last = 0;
  }

  setPointer(p) {
    this.pointer = p;
  }

  setPose(pose) {
    if (pose === this.pose) return;
    this.pose = pose;
    this.el.dataset.pose = pose;
  }

  face(dir) {
    if (!dir || dir === this.facing) return;
    this.facing = dir;
    this.el.style.setProperty('--face', String(dir));
  }

  render() {
    this.el.style.transform = `translate3d(${this.x - CHAR_W / 2}px, ${this.y - CHAR_H}px, ${this.z}px)`;
  }

  tick(dt, now) {
    const tracks = this.tracks();
    if (!tracks.length) return;

    if (this.task) {
      if (this.task.step(dt)) {
        const done = this.task;
        this.task = null;
        done.resolve();
      }
      this.render();
      return;
    }

    if (this.track >= tracks.length) this.track = tracks.length - 1;
    const t = tracks[this.track];
    this.y = t.y; // stay glued to the plank when the layout changes

    if (this.busy) {
      this.render();
      return;
    }
    if (!this.pointer) {
      this.x = clamp(this.x, t.x0, t.x1);
      this.setPose('idle');
      this.render();
      return;
    }

    // Which shelf is the pointer over? The first plank at or below it.
    let target = tracks.findIndex((tr) => tr.y >= this.pointer.y - 6);
    if (target < 0) target = tracks.length - 1;
    if (target !== this.track) {
      if (this.pending?.track !== target) this.pending = { track: target, since: now };
      else if (now - this.pending.since > 300) {
        this.pending = null;
        this.glideTo(target, this.pointer.x);
        return;
      }
    } else this.pending = null;

    this.stepToward(clamp(this.pointer.x, t.x0, t.x1), dt, false);
    this.render();
  }

  // One frame of walking; true when arrived.
  stepToward(goal, dt, exact, speed = this.speed) {
    const dx = goal - this.x;
    const dead = exact ? 1 : this.pose === 'walk' ? 2 : 10; // no jitter when idle
    if (Math.abs(dx) <= dead) {
      if (exact) this.x = goal;
      this.setPose('idle');
      return true;
    }
    this.face(Math.sign(dx));
    this.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
    this.setPose(speed > this.speed * 1.5 ? 'run' : 'walk');
    return false;
  }

  run(step) {
    return new Promise((resolve) => {
      this.task?.resolve();
      this.task = { step, resolve };
    });
  }

  walkTo(x, speed = this.speed) {
    return this.run((dt) => {
      const t = this.tracks()[this.track];
      this.y = t.y;
      return this.stepToward(clamp(x, t.x0, t.x1), dt, true, speed);
    });
  }

  /**
   * Paraglide onto another track; `from` lets an entrance start mid-air.
   * On the ground the wing is first pulled up overhead while the pilot runs a
   * few steps; in the air the pilot swings under it like a pendulum, lagging
   * when the wing speeds up and swinging ahead as it flares to land.
   */
  glideTo(track, x, from) {
    const t = this.tracks()[track];
    if (!t) return Promise.resolve();
    const x1 = clamp(x, t.x0, t.x1);
    const y1 = t.y;
    const launch = from ? 0 : 0.62;
    const land = 0.42;
    let x0 = from?.x ?? this.x;
    let y0 = from?.y ?? this.y;
    let cx = 0;
    let cy = 0;
    let dur = 0;
    const aim = () => {
      // control point above the higher end: rise a little, then sail down onto the plank
      cx = (x0 + x1) / 2;
      cy = Math.min(y0, y1) - (y1 < y0 ? 110 : 60);
      dur = clamp(Math.hypot(x1 - x0, y1 - y0) / 190, 1.2, 2.6);
    };
    aim();
    const dir = Math.sign(x1 - x0) || this.facing;
    this.face(dir);
    this.setPose(from ? 'glide' : 'launch');
    let e = 0;
    let vx = null;
    let swing = 0;
    let aimed = !!from;
    const setSwing = (deg) => this.el.style.setProperty('--swing', `${deg.toFixed(2)}deg`);
    setSwing(0);
    return this.run((dt) => {
      e += dt;
      if (e < launch) {
        // a few running steps while the wing rises behind
        const k = e / launch;
        this.x += dir * dt * 70 * k;
        return false;
      }
      if (!aimed) {
        aimed = true;
        x0 = this.x;
        y0 = this.y;
        aim();
      }
      const k = Math.min(1, (e - launch) / dur);
      if (k < 1) {
        this.setPose('glide');
        const s = easeInOut(k);
        const u = 1 - s;
        const nx = u * u * x0 + 2 * u * s * cx + s * s * x1;
        const ny = u * u * y0 + 2 * u * s * cy + s * s * y1;
        // pendulum: the pilot lags behind the wing's acceleration (local frame: + is forward)
        const v = (nx - this.x) / Math.max(dt, 1e-3);
        const acc = vx == null ? 0 : (v - vx) / Math.max(dt, 1e-3);
        vx = v;
        const target = clamp(acc * dir * 0.028, -16, 16);
        swing += (target - swing) * Math.min(1, dt * 5);
        setSwing(swing);
        this.x = nx;
        this.y = ny;
        return false;
      }
      this.track = track;
      this.x = x1;
      this.y = y1;
      swing += (0 - swing) * Math.min(1, dt * 8);
      setSwing(swing);
      this.setPose('land');
      return e >= launch + dur + land;
    });
  }

  async goTo(track, x, speed) {
    if (track !== this.track) await this.glideTo(track, x);
    await this.walkTo(x, speed);
  }

  /** Hold a pose for `seconds`. */
  act(pose, seconds) {
    let e = 0;
    this.setPose(pose);
    return this.run((dt) => (e += dt) >= seconds);
  }
}

export const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
