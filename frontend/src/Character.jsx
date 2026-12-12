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

function Glider({ clip }) {
  return (
    <g className="glider">
      <clipPath id={clip}>
        <path d="M-14 -8 Q20 -46 54 -8 Q20 -28 -14 -8Z" />
      </clipPath>
      <path className="lines" d="M-11 -9 L10.5 23 M5 -21 L10.5 23 M35 -21 L29.5 23 M51 -9 L29.5 23" />
      <g clipPath={`url(#${clip})`}>
        <rect x="-16" y="-50" width="72" height="44" fill="#e8a586" />
        <rect x="1" y="-50" width="12" height="44" fill="#e5c27e" />
        <rect x="27" y="-50" width="12" height="44" fill="#e5c27e" />
        <rect x="14" y="-50" width="12" height="44" fill="#86aeb0" />
        <path d="M-14 -8 Q20 -46 54 -8 L54 -30 L-14 -30Z" fill="url(#gl-shine)" opacity=".35" />
      </g>
      <path d="M-14 -8 Q20 -46 54 -8" fill="none" stroke="#7c4a28" strokeWidth="1" opacity=".5" />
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
            <linearGradient id="gl-shine" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#fff" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <ellipse className="shadow" cx="20" cy="58.6" rx="10" ry="2" />
          <Glider clip={g('clip')} />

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
