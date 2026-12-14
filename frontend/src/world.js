// The library's little crew and its pests.
//
// Faceless clay helpers live on the shelves, each with a job:
//   guard    – strolls along its shelf and sweeps bookworms off it
//   gardener – waters the potted plant, which perks up
//   duster   – dusts the spines, little puffs of dust fly off
//   reader   – sits on a stack of books and reads
// Bookworms crawl out of spines on guarded shelves and nibble the books
// until a guard (or you, with a click) flicks them away.
//
// Everything here is imperative DOM + Walker scripts so React never
// re-renders for an animation frame.

import { Walker, wait } from './walker.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const GUARD_COLORS = ['#e8a586', '#86aeb0', '#c98c72', '#8aa2ae'];

/** Who lives on which shelf. */
export function crewFor(shelfCount) {
  const crew = [];
  for (let s = 0; s < shelfCount; s++) {
    const kind = s % 3;
    if (kind === 0) crew.push({ shelf: s, role: 'guard', color: GUARD_COLORS[Math.floor(s / 3) % GUARD_COLORS.length], tool: 'broom' });
    if (kind === 1) {
      crew.push({ shelf: s, role: 'gardener', color: '#9dbfa2', tool: 'can' });
      crew.push({ shelf: s, role: 'reader', color: '#e5c27e', tool: 'book' });
    }
    if (kind === 2) {
      crew.push({ shelf: s, role: 'guard', color: GUARD_COLORS[(s + 1) % GUARD_COLORS.length], tool: 'broom' });
      crew.push({ shelf: s, role: 'duster', color: '#dcaab4', tool: 'duster' });
    }
  }
  return crew.map((c) => ({ ...c, key: `${c.role}-${c.shelf}` }));
}

/** Which decor a shelf needs for its crew to have something to do. */
export const shelfNeeds = (s) => ({ plant: s % 3 === 1, stack: s % 3 === 1 });

let wormCount = 0;
const wormSvg = () => {
  const id = `wg${wormCount++}`;
  const segs = [3, 8, 13, 18]
    .map((x, i) => `<circle class="seg s${i}" cx="${x}" cy="9.6" r="${3.2 + i * 0.25}" fill="url(#${id})"/>`)
    .join('');
  return `<svg viewBox="0 0 30 14" width="30" height="14" overflow="visible">
    <defs><radialGradient id="${id}" cx="40%" cy="30%" r="70%">
      <stop offset="0" stop-color="#c6e07a"/><stop offset=".6" stop-color="#8fb64a"/><stop offset="1" stop-color="#5d7f2c"/>
    </radialGradient></defs>
    ${segs}
    <g class="seg s4">
      <circle cx="24" cy="8" r="4.6" fill="url(#${id})"/>
      <circle cx="25.4" cy="7" r="1.25" fill="#fff"/><circle cx="25.8" cy="7" r=".65" fill="#1b1b1b"/>
      <path d="M25.6 10.2 Q27 11 28 10" fill="none" stroke="#3d5520" stroke-width=".6" stroke-linecap="round"/>
      <path d="M23 3.8 Q22.4 1.4 21 1 M25.4 3.6 Q26.4 1.2 27.8 1" fill="none" stroke="#5d7f2c" stroke-width=".6" stroke-linecap="round"/>
    </g></svg>`;
};

export class World {
  /**
   * @param root     the .library element (positioned)
   * @param tracks   () => plank tracks, as for Walker
   * @param members  [{ spec, el }] from crewFor + their rendered elements
   */
  constructor({ root, tracks, members, z = 0 }) {
    this.root = root;
    this.z = z; // depth of the plank's front edge, where the crew walks
    this.tracks = tracks;
    this.members = members;
    this.walkers = [];
    this.worms = [];
    this.alive = true;
    this.paused = false;
    this.raf = 0;
    this.timer = 0;
  }

  /* ── geometry, read from the DOM so it follows the responsive layout ── */
  box(el) {
    const r = el.getBoundingClientRect();
    const o = this.root.getBoundingClientRect();
    return { x: r.left - o.left + r.width / 2, left: r.left - o.left, top: r.top - o.top, w: r.width, h: r.height };
  }
  shelfEl(s) { return this.root.querySelectorAll('.shelf')[s]; }
  spines(s) { return [...(this.shelfEl(s)?.querySelectorAll('.spine.book, .deco-spine') ?? [])]; }
  plant(s) { return this.shelfEl(s)?.querySelector('.deco.plant'); }
  stack(s) { return this.shelfEl(s)?.querySelector('.deco.stack'); }

  start() {
    for (const { spec, el } of this.members) {
      const reader = spec.role === 'reader' && this.stack(spec.shelf);
      const w = new Walker(el, {
        speed: 62,
        z: reader ? 1 : this.z,
        tracks: reader ? () => this.seat(spec.shelf) : this.tracks,
      });
      w.busy = true; // never follows the pointer
      const t = (reader ? this.seat(spec.shelf) : this.tracks())[reader ? 0 : spec.shelf];
      if (!t) continue;
      w.place(reader ? 0 : spec.shelf, rand(t.x0, t.x1));
      if (!reader) w.track = spec.shelf;
      w.start();
      this.walkers.push(w);
      const role = spec.role === 'reader' && !reader ? 'duster' : spec.role;
      this[role](w, spec.shelf).catch(() => {});
    }
    this.timer = setTimeout(() => this.spawnLoop(), 3500);
    this.loop();
  }

  pause() {
    this.paused = true;
    this.walkers.forEach((w) => w.stop());
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.walkers.forEach((w) => w.start());
    this.loop();
  }

  destroy() {
    this.alive = false;
    this.pause();
    clearTimeout(this.timer);
    this.worms.forEach((k) => this.removeWorm(k));
  }

  /* ── crew scripts ── */

  // walk in short hops so a script can react between them
  async stroll(w, x, speed) {
    while (this.alive && Math.abs(w.x - x) > 2) {
      await w.walkTo(w.x + clamp(x - w.x, -70, 70), speed);
    }
  }

  async guard(w, s) {
    while (this.alive) {
      const worm = this.worms.find((k) => k.shelf === s && !k.claimed && k.state !== 'gone');
      if (!worm) {
        const t = this.tracks()[s];
        if (!t) return;
        if (Math.random() < 0.35) await w.act('idle', rand(1, 2.5));
        else await w.walkTo(w.x + clamp(rand(t.x0, t.x1) - w.x, -90, 90));
        continue;
      }
      worm.claimed = true;
      // Run at it; the worm keeps crawling, so re-aim every hop.
      while (this.alive && worm.state !== 'gone') {
        const goal = worm.x + (w.x < worm.x ? -17 : 17);
        if (Math.abs(w.x - goal) < 3) break;
        await w.walkTo(w.x + clamp(goal - w.x, -60, 60), 270);
      }
      if (worm.state === 'gone') continue;
      w.face(w.x < worm.x ? 1 : -1);
      await w.act('swat', 0.42);
      this.fling(worm, w.facing);
      await w.act('cheer', 0.8);
    }
  }

  async gardener(w, s) {
    while (this.alive) {
      const plant = this.plant(s);
      if (plant) {
        const p = this.box(plant);
        await this.stroll(w, p.left - 14);
        w.face(1);
        await w.act('water', 2.4);
        plant.classList.remove('watered');
        void plant.offsetWidth; // restart the perk-up animation
        plant.classList.add('watered');
        await w.act('cheer', 0.6);
      }
      await w.act('idle', rand(2, 4));
      const t = this.tracks()[s];
      if (t) await this.stroll(w, rand(t.x0, t.x1));
      await w.act('idle', rand(3, 6));
    }
  }

  async duster(w, s) {
    while (this.alive) {
      const spine = pick(this.spines(s));
      if (spine) {
        const b = this.box(spine);
        await this.stroll(w, b.left - 10);
        w.face(1);
        w.setPose('dust');
        for (let i = 0; i < 3 && this.alive; i++) {
          this.puff(b.left + rand(0, b.w), b.top + b.h - rand(30, 50));
          await wait(420);
        }
        await w.act('idle', rand(1.5, 3));
      } else await w.act('idle', 3);
    }
  }

  // the seat on top of the stack, as a one-point "track"
  seat(s) {
    const now = performance.now();
    if (!this._seat?.[s] || now - this._seat[s].at > 1000) {
      const st = this.stack(s);
      if (!st) return [];
      const b = this.box(st);
      (this._seat ??= {})[s] = { at: now, t: [{ y: b.top + 12, x0: b.x - 6, x1: b.x - 6 }] };
    }
    return this._seat[s].t;
  }

  async reader(w) {
    w.face(1);
    while (this.alive) {
      await w.act('read', rand(4, 7));
      await w.act('page', 0.5);
    }
  }

  /* ── bookworms ── */

  spawnLoop() {
    if (!this.alive) return;
    if (!this.paused && this.worms.length < 2) this.spawn();
    this.timer = setTimeout(() => this.spawnLoop(), rand(7000, 13000));
  }

  spawn() {
    const guarded = [...new Set(this.members.filter((m) => m.spec.role === 'guard').map((m) => m.spec.shelf))]
      .filter((s) => !this.worms.some((k) => k.shelf === s));
    const s = pick(guarded);
    const spine = s !== undefined && pick(this.spines(s));
    const t = s !== undefined && this.tracks()[s];
    if (!spine || !t) return;
    const b = this.box(spine);
    const el = document.createElement('button');
    el.className = 'worm';
    el.setAttribute('aria-label', 'A bookworm! Click to shoo it');
    el.innerHTML = wormSvg();
    this.root.appendChild(el);
    const worm = {
      el, shelf: s, spine, x: b.x, dir: pick([-1, 1]), state: 'nibble', until: performance.now() + 2600,
    };
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      this.fling(worm, worm.x > (this.tracks()[s].x0 + this.tracks()[s].x1) / 2 ? 1 : -1);
    });
    this.bite(spine);
    this.worms.push(worm);
    this.place(worm);
  }

  bite(spine) {
    if (spine.querySelector('.bite')) return;
    const mark = document.createElement('span');
    mark.className = 'bite';
    spine.appendChild(mark);
  }

  place(worm) {
    const t = this.tracks()[worm.shelf];
    if (!t) return;
    worm.el.style.transform = `translate(${worm.x - 15}px, ${t.y - 6 - 14}px) scaleX(${worm.dir})`;
  }

  loop() {
    let last = 0;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      for (const worm of this.worms) {
        if (worm.state === 'gone') continue;
        const t = this.tracks()[worm.shelf];
        if (!t) continue;
        if (worm.state === 'nibble' && now > worm.until) {
          worm.state = 'crawl';
          worm.until = now + rand(2500, 4000);
          worm.el.dataset.state = 'crawl';
        } else if (worm.state === 'crawl') {
          worm.x += worm.dir * 16 * dt;
          if (worm.x < t.x0 || worm.x > t.x1) worm.dir *= -1;
          worm.x = clamp(worm.x, t.x0, t.x1);
          if (now > worm.until) {
            // stop at the nearest spine and nibble it
            const spine = this.spines(worm.shelf).find((sp) => Math.abs(this.box(sp).x - worm.x) < 16);
            if (spine) {
              worm.state = 'nibble';
              worm.until = now + rand(2000, 3200);
              worm.el.dataset.state = 'nibble';
              worm.spine = spine;
              this.bite(spine);
            } else worm.until = now + 800;
          }
        }
        this.place(worm);
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  fling(worm, dir) {
    if (worm.state === 'gone') return;
    worm.state = 'gone';
    const from = worm.el.style.transform;
    worm.el.classList.add('flung');
    worm.el.animate(
      [
        { transform: from, opacity: 1 },
        { transform: `${from} translate(${dir * 26 * worm.dir}px, -34px) rotate(${dir * 200}deg)`, opacity: 1, offset: 0.35 },
        { transform: `${from} translate(${dir * 60 * worm.dir}px, 160px) rotate(${dir * 560}deg)`, opacity: 0 },
      ],
      { duration: 950, easing: 'cubic-bezier(.3,.6,.6,1)', fill: 'forwards' },
    ).finished.then(() => this.removeWorm(worm));
    // the nibbled books heal
    setTimeout(() => {
      this.root.querySelectorAll('.bite').forEach((b) => {
        if (!this.worms.some((k) => k.state !== 'gone' && k.spine === b.parentElement)) b.remove();
      });
    }, 700);
  }

  removeWorm(worm) {
    worm.el.remove();
    this.worms = this.worms.filter((k) => k !== worm);
  }

  puff(x, y) {
    const p = document.createElement('span');
    p.className = 'puff';
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    this.root.appendChild(p);
    p.animate(
      [{ transform: 'scale(.3)', opacity: 0.9 }, { transform: `translate(${rand(-10, 14)}px, -18px) scale(1.5)`, opacity: 0 }],
      { duration: 900, easing: 'ease-out' },
    ).finished.then(() => p.remove());
  }
}
