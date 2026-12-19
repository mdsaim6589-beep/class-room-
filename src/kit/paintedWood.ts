// Cartoon Shorts Kit · Painted Wood Material (procedural 2D canvas planks, zero external textures)
import * as THREE from "three";

export type WoodOpts = {
  base: string;
  width?: number;
  len?: number;
  metres?: number;
  grain?: number;
  variation?: number;
  seam?: string;
  seamWidth?: number;
  edge?: number;
  nails?: boolean;
  knots?: number;
  vertical?: boolean;
  box?: boolean;
  rough?: number;
  relief?: number;
  seed?: number;
  px?: number;
};

const rnd = (s: number) => () => {
  s = (s * 16807) % 2147483647;
  return (s - 1) / 2147483646;
};
const hex = (c: THREE.Color) => `#${c.getHexString()}`;
const cache = new Map<
  string,
  { col: THREE.CanvasTexture; bump: THREE.CanvasTexture; rough: THREE.CanvasTexture; metres: number }
>();

const gray = (v: number) => {
  const n = Math.max(0, Math.min(255, Math.round(v * 255)));
  return `rgb(${n},${n},${n})`;
};

export const woodTex = (o: WoodOpts) => {
  const key = JSON.stringify({ ...o, box: 0, rough: 0, relief: 0 });
  const hit = cache.get(key);
  if (hit) return hit;

  const W = o.px ?? 1024;
  const M0 = o.metres ?? 2;
  const n = Math.max(1, Math.round(M0 / (o.width ?? 0.2)));
  const a = W / n;
  const ppm = W / M0;
  const R = rnd(((o.seed ?? 7) * 7919) % 2147483646 || 1);

  const c = document.createElement("canvas");
  c.width = c.height = W;
  const g = c.getContext("2d")!;

  const b = document.createElement("canvas");
  b.width = b.height = W;
  const gb = b.getContext("2d")!;
  gb.fillStyle = "#f2f2f2";
  gb.fillRect(0, 0, W, W);

  // Matching roughness canvas: smoother ~0.64 on plank centers, matte 0.90 in seams/knots
  const rc = document.createElement("canvas");
  rc.width = rc.height = W;
  const gr = rc.getContext("2d")!;
  gr.fillStyle = gray(0.64);
  gr.fillRect(0, 0, W, W);

  const base = new THREE.Color(o.base);
  const sea = o.seam ? new THREE.Color(o.seam) : base.clone().multiplyScalar(0.28);
  const variation = o.variation ?? 0.07;
  const jA = Math.max(2, (o.seamWidth ?? 0.012) * ppm);
  const edge = o.edge ?? 0.16;
  const grain = o.grain ?? 0.9;
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);

  const plankLen = (o.len ?? 2.4) * ppm;
  const span = (x0: number, x1: number, fn: (u0: number, u1: number) => void) => {
    fn(x0, x1);
    fn(x0 - W, x1 - W);
    fn(x0 + W, x1 + W);
  };

  for (let i = 0; i < n; i++) {
    const y0 = i * a;
    const cuts: number[] = [];
    const m = plankLen > 0 ? Math.max(1, Math.round(W / plankLen)) : 0;
    const off = R() * (W / Math.max(1, m));
    if (m) {
      for (let j = 0; j < m; j++) cuts.push(off + (j + (R() - 0.5) * 0.3) * (W / m));
      cuts.push(cuts[0] + W);
    } else {
      cuts.push(0, W);
    }
    for (let k = 0; k < cuts.length - 1; k++) {
      const x0 = cuts[k];
      const x1 = cuts[k + 1];
      const cl = base.clone().setHSL(
        hsl.h + (R() - 0.5) * 0.014,
        hsl.s * (0.92 + 0.12 * R()),
        Math.min(0.92, hsl.l * (1 + (R() - 0.5) * 2 * variation))
      );
      const plankCenterRough = 0.62 + 0.04 * R(); // centered tightly around 0.64
      const plankEdgeRough = 0.74;
      span(x0, x1, (u0, u1) => {
        const grad = g.createLinearGradient(u0, 0, u1, 0);
        grad.addColorStop(0, hex(cl.clone().multiplyScalar(0.97)));
        grad.addColorStop(0.5, hex(cl));
        grad.addColorStop(1, hex(cl.clone().multiplyScalar(1.02)));
        g.fillStyle = grad;
        g.fillRect(u0, y0, u1 - u0, a);
        g.fillStyle = `rgba(255,242,220,${edge})`;
        g.fillRect(u0, y0 + jA * 0.5, u1 - u0, Math.max(2, a * 0.07));
        g.fillStyle = `rgba(60,30,10,${edge * 0.45})`;
        g.fillRect(u0, y0 + a - jA * 0.5 - Math.max(2, a * 0.06), u1 - u0, Math.max(2, a * 0.06));

        // Vertical profile on roughnessMap: slightly matte near plank bevels, smoother 0.64 across plank centers
        const rGrad = gr.createLinearGradient(0, y0, 0, y0 + a);
        rGrad.addColorStop(0, gray(plankEdgeRough));
        rGrad.addColorStop(0.16, gray(plankCenterRough));
        rGrad.addColorStop(0.5, gray(plankCenterRough - 0.01));
        rGrad.addColorStop(0.84, gray(plankCenterRough));
        rGrad.addColorStop(1, gray(plankEdgeRough));
        gr.fillStyle = rGrad;
        gr.fillRect(u0, y0, u1 - u0, a);

        // Subtle plank camber in bump map (slightly crowned center, beveled seam edges)
        const bGrad = gb.createLinearGradient(0, y0, 0, y0 + a);
        bGrad.addColorStop(0, gray(0.78));
        bGrad.addColorStop(0.1, gray(0.95));
        bGrad.addColorStop(0.5, gray(0.98));
        bGrad.addColorStop(0.9, gray(0.95));
        bGrad.addColorStop(1, gray(0.78));
        gb.fillStyle = bGrad;
        gb.fillRect(u0, y0, u1 - u0, a);
      });

      const nv = Math.round(grain * (2 + R() * 2.5));
      for (let v = 0; v < nv; v++) {
        const yv = y0 + a * (0.16 + 0.68 * R());
        const amp = a * (0.04 + 0.08 * R());
        const phase = R() * 6.28;
        const lam = (0.4 + 0.6 * R()) * W;
        const s0 = x0 + (x1 - x0) * R() * 0.4;
        const s1 = x1 - (x1 - x0) * R() * 0.3;
        const al = 0.22 + 0.18 * R();
        const lw = Math.max(1.5, W / 420) * (0.8 + 0.6 * R());
        span(s0, s1, (u0, u1) => {
          const traceGrain = (ctx: CanvasRenderingContext2D) => {
            ctx.beginPath();
            for (let x = u0; x <= u1; x += 10) {
              const y = yv + amp * Math.sin(((x - u0) / lam) * 6.28 + phase);
              if (x === u0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          };

          g.strokeStyle = `rgba(${Math.round(sea.r * 255 * 0.9)},${Math.round(sea.g * 255 * 0.9)},${Math.round(sea.b * 255 * 0.9)},${al})`;
          g.lineWidth = lw;
          g.lineCap = "round";
          traceGrain(g);

          // Faint recessed grain groove in bump map
          gb.strokeStyle = `rgba(92,92,92,${(0.18 + al * 0.35).toFixed(3)})`;
          gb.lineWidth = lw * 0.95;
          gb.lineCap = "round";
          traceGrain(gb);

          // Slightly rougher grain fibers in roughnessMap (~0.74-0.78)
          gr.strokeStyle = `rgba(202,202,202,${(0.24 + al * 0.38).toFixed(3)})`;
          gr.lineWidth = lw * 1.15;
          gr.lineCap = "round";
          traceGrain(gr);
        });
      }

      // Ultra-faint parallel micro-grain striations in bump & roughness for realistic grazing light
      const fineCount = Math.max(2, Math.round(grain * 3));
      for (let f = 0; f < fineCount; f++) {
        const yf = y0 + a * (0.12 + 0.76 * R());
        const fAmp = a * (0.015 + 0.025 * R());
        const fPhase = R() * 6.28;
        const fLam = (0.55 + 0.65 * R()) * W;
        span(x0 + 6, x1 - 6, (u0, u1) => {
          gb.strokeStyle = "rgba(128,128,128,0.16)";
          gb.lineWidth = Math.max(1, W / 700);
          gb.beginPath();
          for (let x = u0; x <= u1; x += 14) {
            const y = yf + fAmp * Math.sin(((x - u0) / fLam) * 6.28 + fPhase);
            if (x === u0) gb.moveTo(x, y);
            else gb.lineTo(x, y);
          }
          gb.stroke();

          gr.strokeStyle = "rgba(190,190,190,0.18)";
          gr.lineWidth = Math.max(1, W / 650);
          gr.beginPath();
          for (let x = u0; x <= u1; x += 14) {
            const y = yf + fAmp * Math.sin(((x - u0) / fLam) * 6.28 + fPhase);
            if (x === u0) gr.moveTo(x, y);
            else gr.lineTo(x, y);
          }
          gr.stroke();
        });
      }

      if (m) {
        span(x0, x1, (u0) => {
          g.fillStyle = hex(sea);
          g.fillRect(u0 - jA * 0.5, y0, jA, a);
          gb.fillStyle = "#000";
          gb.fillRect(u0 - jA * 0.5, y0, jA, a);
          gr.fillStyle = gray(0.9);
          gr.fillRect(u0 - jA * 0.65, y0, jA * 1.3, a);
          g.fillStyle = `rgba(255,240,215,${edge * 0.8})`;
          g.fillRect(u0 + jA * 0.5, y0, Math.max(2, jA * 0.6), a);
          if (o.nails !== false) {
            for (const f of [0.28, 0.72]) {
              for (const dx of [-1, 1]) {
                const cx = u0 + dx * Math.max(jA * 2.2, a * 0.14);
                const cy = y0 + a * f;
                const r = Math.max(2, a * 0.035);
                g.fillStyle = hex(sea.clone().multiplyScalar(0.8));
                g.beginPath();
                g.arc(cx, cy, r, 0, 6.29);
                g.fill();

                // Slight nail head dimple in bump + matte roughness
                gb.fillStyle = gray(0.32);
                gb.beginPath();
                gb.arc(cx, cy, r * 1.05, 0, 6.29);
                gb.fill();

                gr.fillStyle = gray(0.88);
                gr.beginPath();
                gr.arc(cx, cy, r * 1.25, 0, 6.29);
                gr.fill();
              }
            }
          }
        });
      }
    }
    g.fillStyle = hex(sea);
    g.fillRect(0, y0 - jA * 0.5, W, jA);
    if (i === 0) g.fillRect(0, W - jA * 0.5, W, jA);
    gb.fillStyle = "#000";
    gb.fillRect(0, y0 - jA * 0.5, W, jA);
    if (i === 0) gb.fillRect(0, W - jA * 0.5, W, jA);
    gr.fillStyle = gray(0.9);
    gr.fillRect(0, y0 - jA * 0.65, W, jA * 1.3);
    if (i === 0) gr.fillRect(0, W - jA * 0.65, W, jA * 1.3);
  }

  for (let k = 0; k < (o.knots ?? Math.round(n * 0.2)); k++) {
    const i = Math.floor(R() * n);
    const cx = R() * W;
    const cy = i * a + a * (0.3 + 0.4 * R());
    const rx = a * (0.25 + 0.18 * R());
    const ry = a * (0.12 + 0.06 * R());
    for (const dx of [0, -W, W]) {
      const kx = cx + dx;
      g.fillStyle = hex(sea.clone().lerp(base, 0.35));
      g.beginPath();
      g.ellipse(kx, cy, ry * 0.45, ry * 0.35, 0, 0, 6.29);
      g.fill();

      // Recessed knot depression in bump canvas (soft dark center + recessed concentric rings)
      const knotBump = gb.createRadialGradient(kx, cy, ry * 0.08, kx, cy, rx * 0.9);
      knotBump.addColorStop(0, "rgba(42,42,42,0.78)");
      knotBump.addColorStop(0.35, "rgba(95,95,95,0.45)");
      knotBump.addColorStop(1, "rgba(240,240,240,0)");
      gb.fillStyle = knotBump;
      gb.beginPath();
      gb.ellipse(kx, cy, rx * 0.95, ry * 0.9, 0, 0, 6.29);
      gb.fill();

      // Matte 0.90 roughness in knot center tapering outward into surrounding wood
      const knotRough = gr.createRadialGradient(kx, cy, ry * 0.1, kx, cy, rx * 1.15);
      knotRough.addColorStop(0, "rgba(230,230,230,0.96)");
      knotRough.addColorStop(0.45, "rgba(218,218,218,0.68)");
      knotRough.addColorStop(1, "rgba(163,163,163,0)");
      gr.fillStyle = knotRough;
      gr.beginPath();
      gr.ellipse(kx, cy, rx * 1.2, ry * 1.15, 0, 0, 6.29);
      gr.fill();

      for (let r = 1; r <= 2; r++) {
        g.strokeStyle = `rgba(${Math.round(sea.r * 230)},${Math.round(sea.g * 230)},${Math.round(sea.b * 230)},${0.28 - r * 0.07})`;
        g.lineWidth = Math.max(1.5, W / 600);
        g.beginPath();
        g.ellipse(kx, cy, rx * r * 0.7, ry * r * 0.7, 0, 0, 6.29);
        g.stroke();

        gb.strokeStyle = `rgba(76,76,76,${(0.34 - r * 0.1).toFixed(2)})`;
        gb.lineWidth = Math.max(1.5, W / 560);
        gb.beginPath();
        gb.ellipse(kx, cy, rx * r * 0.7, ry * r * 0.7, 0, 0, 6.29);
        gb.stroke();

        gr.strokeStyle = `rgba(226,226,226,${(0.42 - r * 0.12).toFixed(2)})`;
        gr.lineWidth = Math.max(1.5, W / 520);
        gr.beginPath();
        gr.ellipse(kx, cy, rx * r * 0.7, ry * r * 0.7, 0, 0, 6.29);
        gr.stroke();
      }
    }
  }

  const mk = (cv: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const col = mk(c, true);
  const bump = mk(b, false);
  const rough = mk(rc, false);
  if (o.vertical) {
    for (const t of [col, bump, rough]) {
      t.center.set(0.5, 0.5);
      t.rotation = Math.PI / 2;
      t.matrixAutoUpdate = true;
    }
  }
  const res = { col, bump, rough, metres: M0 };
  cache.set(key, res);
  return res;
};

export const paintedWood = (o: WoodOpts) => {
  const T = woodTex(o);
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: T.col,
    bumpMap: T.bump,
    bumpScale: o.relief ?? 0.015,
    roughnessMap: T.rough,
    roughness: 1.0,
    metalness: 0,
  });
  const box = o.box !== false;
  const U = { uScale: { value: 1 / T.metres } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    if (box) {
      sh.vertexShader =
        "uniform float uScale;\n" +
        sh.vertexShader.replace(
          "#include <uv_vertex>",
          `#include <uv_vertex>
          { vec3 an = abs(normal); vec2 q = an.x > an.y && an.x > an.z ? position.zy : (an.y > an.z ? position.xz : position.xy);
            q *= uScale; vMapUv = (mapTransform * vec3(q, 1.0)).xy; vBumpMapUv = (bumpMapTransform * vec3(q, 1.0)).xy; vRoughnessMapUv = (roughnessMapTransform * vec3(q, 1.0)).xy; }`
        );
    }
  };
  m.customProgramCacheKey = () => "woodp2" + (box ? "c" : "u");
  return m;
};
