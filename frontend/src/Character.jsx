import { useId } from 'react';

// Everyone in the library is drawn in the same 40×60 frame (feet at y≈58,
// shoulders at 12.7/27.3,32.5, hips at 17/23,44) so the pose CSS in
// styles.css (.walker[data-pose=...]) moves any of them. Soft radial
// gradients, rim shadows and highlights give a little clay-toy 3D feel.

/* ───────── shared bits ───────── */

function Ball({ id, hi, mid, lo, fx = '34%', fy = '28%' }) {
  return (
    <radialGradient id={id} cx="42%" cy="38%" r="68%" fx={fx} fy={fy}>
      <stop offset="0" stopColor={hi} />
      <stop offset=".55" stopColor={mid} />
      <stop offset="1" stopColor={lo} />
    </radialGradient>
  );
}

function Tube({ id, hi, mid, lo }) {
  return (
    <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stopColor={hi} />
      <stop offset=".45" stopColor={mid} />
      <stop offset="1" stopColor={lo} />
    </linearGradient>
  );
}

/* ───────── the paraglider ─────────
   A ram-air wing seen from slightly below and in front: an elliptical arc of
   cells with their mouths open along the leading edge, shaded darker towards
   the tips where it curves away, hung on fans of lines that meet at two risers
   on the harness. Built once, in the same 40×60 frame as the pilot. */

const WING = (() => {
  const cx = 25; // a touch ahead of the pilot, as a flying wing sits
  const cy = -8;
  const RX = 72;
  const RY = 76;
  const MAX = 1.06; // half the arc, in radians (~61°)
  const N = 23;
  const f = (n) => Math.round(n * 100) / 100;
  const thick = (a) => 16 * Math.sqrt(1 - 0.86 * (a / MAX) ** 2);
  const outer = (a) => [cx + RX * Math.sin(a), cy - RY * Math.cos(a)];
  const inner = (a) => [cx + (RX - thick(a)) * Math.sin(a), cy - (RY - thick(a)) * Math.cos(a)];
  const at = (i) => -MAX + (2 * MAX * i) / N;
  // a designed wing, not a rainbow: a teal centre panel, a cream band, coral
  // wings and mustard tips
  const design = (mid) => (mid < 2.5 ? '#6f9ea1' : mid < 4.5 ? '#f3e2bd' : mid < 9.5 ? '#e39272' : '#ddb35c');
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k)).join(',')})`;
  };
  const cells = [];
  for (let i = 0; i < N; i++) {
    const a = at(i);
    const b = at(i + 1);
    const m = (a + b) / 2;
    const [o1, o2, i2, i1] = [outer(a), outer(b), inner(b), inner(a)];
    const mid = Math.abs(i - (N - 1) / 2);
    const base = design(mid);
    // lit from the upper right: the right half a little brighter, tips falling into shade
    const k = 0.72 + 0.28 * Math.cos(m * 1.15) + 0.05 * Math.sin(m);
    const im = inner(m);
    const tangent = (Math.atan2(i2[1] - i1[1], i2[0] - i1[0]) * 180) / Math.PI;
    cells.push({
      d: `M${f(o1[0])} ${f(o1[1])} L${f(o2[0])} ${f(o2[1])} L${f(i2[0])} ${f(i2[1])} L${f(i1[0])} ${f(i1[1])}Z`,
      fill: shade(base, Math.min(1.04, k)),
      mouth: { x: f(im[0] + Math.sin(m) * 0.9), y: f(im[1] - Math.cos(m) * 0.9), rx: f(Math.hypot(i2[0] - i1[0], i2[1] - i1[1]) * 0.44), r: f(tangent) },
    });
  }
  const arc = (fn, from, to, steps = 40) =>
    Array.from({ length: steps + 1 }, (_, j) => fn(from + ((to - from) * j) / steps)).map(([x, y]) => `${f(x)} ${f(y)}`);
  const top = arc(outer, -MAX, MAX);
  const bottom = arc(inner, MAX, -MAX);
  const outline = `M${top.join(' L')} L${bottom.join(' L')}Z`;
  // the nose: a thin, brighter strip of top surface along the leading edge
  const nose = `M${arc(outer, -MAX, MAX).join(' L')}`;
  const lip = `M${arc(inner, -MAX, MAX).join(' L')}`;
  const ribs = Array.from({ length: N - 1 }, (_, j) => {
    const a = at(j + 1);
    const [o, n] = [outer(a), inner(a)];
    return `M${f(o[0])} ${f(o[1])} L${f(n[0])} ${f(n[1])}`;
  }).join(' ');
  // lines: from every other rib on the lower surface down to the near riser
  const riserL = [11.6, 23.5];
  const riserR = [28.4, 23.5];
  const lines = [];
  for (let j = 1; j < N; j += 2) {
    const a = at(j);
    const n = inner(a);
    const r = a < 0 ? riserL : riserR;
    lines.push(`M${f(n[0])} ${f(n[1])} L${r[0]} ${r[1]}`);
    // a second, cascaded set from just behind the leading edge
    const o = outer(a);
    const back = [n[0] + (o[0] - n[0]) * 0.55, n[1] + (o[1] - n[1]) * 0.55];
    lines.push(`M${f(back[0])} ${f(back[1])} L${f((back[0] + r[0]) / 2 + (a < 0 ? -1 : 1))} ${f((back[1] + r[1]) / 2)} L${r[0]} ${r[1]}`);
  }
  const tipL = outer(-MAX * 0.93);
  const tipR = outer(MAX * 0.93);
  const brakes = `M${f(tipL[0])} ${f(tipL[1])} Q${f(tipL[0] + 10)} ${f(tipL[1] + 26)} 6.8 22.4 M${f(tipR[0])} ${f(tipR[1])} Q${f(tipR[0] - 8)} ${f(tipR[1] + 26)} 33.2 22.4`;
  return { cells, outline, nose, lip, ribs, lines: lines.join(' '), brakes };
})();

function Glider({ id }) {
  return (
    <g className="glider">
      <defs>
        <linearGradient id={`${id}-sheen`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fffaf0" stopOpacity=".55" />
          <stop offset=".45" stopColor="#fffaf0" stopOpacity="0" />
          <stop offset=".8" stopColor="#4a2e1c" stopOpacity="0" />
          <stop offset="1" stopColor="#4a2e1c" stopOpacity=".28" />
        </linearGradient>
        <linearGradient id={`${id}-side`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#3e2616" stopOpacity=".3" />
          <stop offset=".3" stopColor="#3e2616" stopOpacity="0" />
          <stop offset=".75" stopColor="#fff6e0" stopOpacity=".08" />
          <stop offset="1" stopColor="#3e2616" stopOpacity=".24" />
        </linearGradient>
        <linearGradient id={`${id}-pod`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#7f98a3" />
          <stop offset=".6" stopColor="#566f7b" />
          <stop offset="1" stopColor="#3a4e58" />
        </linearGradient>
      </defs>
      <g className="canopy">
        {/* the shadow the wing throws on its own lines */}
        <path d={WING.outline} fill="#3e2616" opacity=".14" transform="translate(-2.5 3)" />
        {WING.cells.map((c) => <path key={c.d} d={c.d} fill={c.fill} />)}
        <path d={WING.outline} fill={`url(#${id}-sheen)`} />
        <path d={WING.outline} fill={`url(#${id}-side)`} />
        <path d={WING.ribs} stroke="#5a3a24" strokeWidth=".35" opacity=".28" fill="none" />
        {WING.cells.map((c) => (
          <ellipse key={`m${c.d}`} cx={c.mouth.x} cy={c.mouth.y} rx={c.mouth.rx} ry="1.5" transform={`rotate(${c.mouth.r} ${c.mouth.x} ${c.mouth.y})`} fill="#3a2214" opacity=".5" />
        ))}
        <path d={WING.lip} fill="none" stroke="#4a2c1a" strokeWidth="1.1" opacity=".22" />
        <path d={WING.nose} fill="none" stroke="#fff8ea" strokeWidth="1.3" opacity=".55" />
        <path d={WING.outline} fill="none" stroke="#6b4228" strokeWidth=".5" strokeLinejoin="round" opacity=".55" />
      </g>
      <path className="lines" d={WING.lines} />
      <path className="brakes" d={WING.brakes} />
      <path className="risers" d="M11.6 23.5 L12.6 33 M28.4 23.5 L27.4 33" />
      <path className="harness" d="M10.6 33 Q9.2 44 12.6 50.6 Q20 53.6 30.2 49.4 Q31.6 41 29.4 33 Q20 36 10.6 33Z" fill={`url(#${id}-pod)`} />
      <path d="M11.8 36 Q12 45 14.6 49.4" fill="none" stroke="#fff" strokeWidth=".8" opacity=".22" />
    </g>
  );
}

/* ───────── the hero: brown skin, a cloud of dark curls ───────── */

const curls = [
  [10.2, 17, 4.4], [11.6, 11.2, 4.8], [16.2, 7.4, 5.2], [22.6, 6.8, 5.4], [28, 10, 5],
  [31, 15.4, 4.4], [31.4, 21.2, 3.6], [9.2, 22.6, 3.6], [10.6, 27.4, 3], [30.4, 26.4, 2.8],
  [19.4, 4.6, 3.8], [25.8, 4.8, 3.4], [13.6, 5.8, 3.2],
];
const fringe = [[14.8, 12.4, 3.3], [19.6, 11.2, 3.5], [24.4, 11.6, 3.2], [28, 14, 2.7]];

export default function Character({ ref }) {
  const u = useId().replace(/:/g, '');
  const g = (n) => `${n}-${u}`;
  const url = (n) => `url(#${g(n)})`;
  return (
    <div className="walker reader-hero" ref={ref} aria-hidden="true">
      <div className="walker-flip">
        <svg className="char" viewBox="0 0 40 60" width="36" height="54" overflow="visible">
          <defs>
            <Ball id={g('skin')} hi="#dcae88" mid="#b5815b" lo="#835639" />
            <Ball id={g('hair')} hi="#5a3a2a" mid="#2a1a12" lo="#140b07" fx="30%" fy="20%" />
            <Ball id={g('sweater')} hi="#f7d99a" mid="#ebbd6a" lo="#c08d42" />
            <Tube id={g('arm')} hi="#f6d690" mid="#e8b962" lo="#b98a40" />
            <Tube id={g('leg')} hi="#a4c6c8" mid="#80a9ac" lo="#5b8184" />
            <Ball id={g('shoe')} hi="#7a5440" mid="#4a2e1f" lo="#24150d" />
            <radialGradient id={g('eye')} cx="40%" cy="35%" r="70%">
              <stop offset="0" stopColor="#4a3022" />
              <stop offset="1" stopColor="#0f0806" />
            </radialGradient>
          </defs>
          <ellipse className="shadow" cx="20" cy="58.6" rx="10" ry="2" />
          <g className="rig">
          <Glider id={g('wing')} />

          <g className="char-all">
            <g className="body-wrap">
              <g className="leg leg-l">
                <rect x="14.6" y="43" width="5" height="12" rx="2.5" fill={url('leg')} />
                <ellipse cx="17.6" cy="56" rx="4.2" ry="2.6" fill={url('shoe')} />
                <ellipse cx="16.4" cy="55" rx="1.4" ry=".6" fill="#fff" opacity=".25" />
              </g>
              <g className="leg leg-r">
                <rect x="20.4" y="43" width="5" height="12" rx="2.5" fill={url('leg')} opacity=".88" />
                <ellipse cx="23.4" cy="56" rx="4.2" ry="2.6" fill={url('shoe')} />
              </g>

              <g className="arm arm-b">
                <rect x="10.4" y="31" width="4.8" height="11.5" rx="2.4" fill={url('arm')} opacity=".85" />
                <circle cx="12.8" cy="43" r="2.7" fill={url('skin')} />
              </g>

              <path className="torso" d="M12.6 31.4 Q20 27.6 27.4 31.4 Q29.6 39 28.6 45.4 Q20 48 11.4 45.4 Q10.4 39 12.6 31.4Z" fill={url('sweater')} />
              <path d="M12 40.2 Q20 42.4 28.2 40.2" fill="none" stroke="#c99a52" strokeWidth="1" opacity=".7" />
              <path d="M13.8 30.4 Q20 34 26.2 30.4 L26.4 33.2 Q20 36.6 13.6 33.2Z" fill="#e8a586" />
              <path d="M13.8 30.4 Q20 34 26.2 30.4" fill="none" stroke="#f7a37f" strokeWidth=".6" />
              <path d="M23.4 33.6 L25.8 39.8 L22.6 39.2 Z" fill="#d39478" />
              <ellipse cx="15.4" cy="35.5" rx="1.6" ry="3.4" fill="#fff" opacity=".18" />

              <g className="arm arm-f">
                <rect x="24.9" y="31" width="4.8" height="11.5" rx="2.4" fill={url('arm')} />
                <circle cx="27.3" cy="43" r="2.7" fill={url('skin')} />
              </g>

              <g className="head">
                <ellipse cx="20" cy="29.6" rx="6" ry="1.6" fill="#000" opacity=".18" />
                <rect x="17.6" y="25.6" width="4.8" height="5" rx="2" fill="#96613f" />
                {curls.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={url('hair')} />)}
                <circle cx="20.6" cy="18.8" r="9.8" fill={url('skin')} />
                <circle cx="12.4" cy="20.6" r="2.2" fill="#96613f" />
                {fringe.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={url('hair')} />)}
                <circle cx="17.5" cy="4.8" r="1.1" fill="#fff" opacity=".22" />
                <circle cx="12" cy="10.4" r=".9" fill="#fff" opacity=".18" />
                <circle cx="24" cy="5.6" r=".8" fill="#fff" opacity=".2" />
                <g className="eyes">
                  <ellipse cx="19.4" cy="20.4" rx="1.6" ry="2.1" fill={url('eye')} />
                  <ellipse cx="25.8" cy="20.4" rx="1.6" ry="2.1" fill={url('eye')} />
                  <circle cx="19.9" cy="19.6" r=".65" fill="#fff" />
                  <circle cx="26.3" cy="19.6" r=".65" fill="#fff" />
                  <circle cx="19" cy="21.4" r=".3" fill="#fff" opacity=".7" />
                  <circle cx="25.4" cy="21.4" r=".3" fill="#fff" opacity=".7" />
                </g>
                <ellipse cx="17" cy="23.8" rx="1.8" ry="1.2" fill="#d9705a" opacity=".45" />
                <ellipse cx="28" cy="23.8" rx="1.5" ry="1.1" fill="#d9705a" opacity=".45" />
                <path className="mouth" d="M21.2 24.8 Q23 26.2 24.6 24.8" fill="none" stroke="#3b1d12" strokeWidth=".85" strokeLinecap="round" />
                <ellipse cx="23.6" cy="13.6" rx="2.6" ry="1.4" fill="#fff" opacity=".2" transform="rotate(-18 23.6 13.6)" />
              </g>
            </g>
          </g>
          </g>
        </svg>
      </div>
    </div>
  );
}

/* ───────── the helpers: faceless, smooth, one colour each ───────── */

function shades(hex) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (t) => {
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(t > 0 ? v + (255 - v) * t : v * (1 + t)));
    return `rgb(${c.join(',')})`;
  };
  return { hi: mix(0.45), mid: hex, lo: mix(-0.42) };
}

function Tool({ kind }) {
  if (kind === 'broom') {
    return (
      <g className="tool broom">
        <rect x="26.6" y="30" width="1.5" height="24" rx=".7" fill="#9a6a3e" transform="rotate(-8 27.3 43)" />
        <path d="M24.6 52 L31.4 51.2 L33.6 59 L22.6 59.6Z" fill="#e3bf6a" transform="rotate(-8 27.3 43)" />
        <path d="M25 55 L32.6 54.4" stroke="#b98a3b" strokeWidth=".8" transform="rotate(-8 27.3 43)" />
      </g>
    );
  }
  if (kind === 'can') {
    return (
      <g className="tool can">
        <path d="M25 43 L33 43 L32.4 51 L25.6 51Z" fill="#9dbfa2" />
        <path d="M32.6 45 L38.6 40.6 L39.4 41.6 L33 47Z" fill="#8fb294" />
        <ellipse cx="39" cy="41" rx="1.6" ry="1" fill="#7fa385" />
        <path d="M25.4 43 Q29 38.6 32.6 43" fill="none" stroke="#7fa385" strokeWidth="1.1" />
        <ellipse cx="27" cy="46.5" rx=".8" ry="2.4" fill="#fff" opacity=".3" />
        <g className="drops">
          <circle cx="41" cy="44" r=".9" fill="#7fb8d6" />
          <circle cx="42.4" cy="47" r=".8" fill="#7fb8d6" />
          <circle cx="40.6" cy="49.4" r=".9" fill="#7fb8d6" />
        </g>
      </g>
    );
  }
  if (kind === 'duster') {
    return (
      <g className="tool duster">
        <rect x="26.6" y="40" width="1.4" height="11" rx=".7" fill="#7c4a28" />
        <ellipse cx="27.3" cy="53" rx="3.4" ry="4.4" fill="#efc0c8" />
        <ellipse cx="25.4" cy="54.6" rx="2" ry="3" fill="#f6d6db" />
        <ellipse cx="29.4" cy="54" rx="2" ry="3.2" fill="#e2a7b1" />
      </g>
    );
  }
  if (kind === 'book') {
    return (
      <g className="tool tiny-book">
        <path d="M22 38 L28 36.6 L34 38 L34 45 L28 43.6 L22 45Z" fill="#fdf9f1" stroke="#d39478" strokeWidth=".9" />
        <path d="M28 36.6 L28 43.6" stroke="#d39478" strokeWidth=".6" />
      </g>
    );
  }
  return null;
}

/** A faceless clay helper. `color` is the body colour; `tool` what it carries. */
export function Helper({ ref, color, tool, role }) {
  const u = useId().replace(/:/g, '');
  const g = (n) => `${n}-${u}`;
  const url = (n) => `url(#${g(n)})`;
  const c = shades(color);
  return (
    <div className={`walker helper ${role}`} ref={ref} aria-hidden="true">
      <div className="walker-flip">
        <svg className="char" viewBox="0 0 40 60" width="36" height="54" overflow="visible">
          <defs>
            <Ball id={g('b')} {...c} />
            <Tube id={g('t')} {...c} />
          </defs>
          <ellipse className="shadow" cx="20" cy="58.6" rx="9" ry="1.8" />
          <g className="char-all">
            <g className="body-wrap">
              <g className="leg leg-l">
                <rect x="15" y="42" width="5" height="13" rx="2.5" fill={url('t')} />
                <ellipse cx="17.8" cy="56" rx="4" ry="2.4" fill={url('b')} />
              </g>
              <g className="leg leg-r">
                <rect x="20.2" y="42" width="5" height="13" rx="2.5" fill={url('t')} opacity=".9" />
                <ellipse cx="23" cy="56" rx="4" ry="2.4" fill={url('b')} />
              </g>
              <g className="arm arm-b">
                <rect x="10.6" y="31" width="4.4" height="11.5" rx="2.2" fill={url('t')} opacity=".85" />
                <circle cx="12.8" cy="43" r="2.6" fill={url('b')} />
              </g>
              <path className="torso" d="M13.4 30.6 Q20 27.6 26.6 30.6 Q28.8 38 27.4 45 Q20 47.4 12.6 45 Q11.2 38 13.4 30.6Z" fill={url('b')} />
              {tool === 'book' && <Tool kind="book" />}
              <g className="arm arm-f">
                <rect x="25" y="31" width="4.4" height="11.5" rx="2.2" fill={url('t')} />
                <circle cx="27.2" cy="43" r="2.6" fill={url('b')} />
                {tool !== 'book' && <Tool kind={tool} />}
              </g>
              <g className="head">
                <rect x="18" y="25.4" width="4" height="4" rx="1.6" fill={c.lo} />
                <circle cx="20" cy="15.6" r="11.4" fill={url('b')} />
                <ellipse cx="16.4" cy="10.6" rx="3.6" ry="2.2" fill="#fff" opacity=".28" transform="rotate(-24 16.4 10.6)" />
              </g>
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
