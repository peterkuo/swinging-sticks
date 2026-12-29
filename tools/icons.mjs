// Custom Swinging Sticks icon: architectural gallery backdrop, matte black plinth,
// brushed silver-white chevron A-frame stand, and off-center tilted-T aluminium sticks.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const len2 = vx * vx + vy * vy || 1e-9;
  const t = clamp((wx * vx + wy * vy) / len2, 0, 1);
  const dx = wx - t * vx;
  const dy = wy - t * vy;
  const dist = Math.hypot(dx, dy);
  const len = Math.sqrt(len2);
  const nx = -vy / len;
  const ny = vx / len;
  const signedSide = (wx * nx + wy * ny) / (dist || 1);
  return { dist, side: wx * nx + wy * ny, t, nx, ny, signedSide };
}

function rrectDist(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - hx + r;
  const qy = Math.abs(py - cy) - hy + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function blendMetal(bg, rInfo, radius, aa) {
  const cov = 1 - smoothstep(radius - aa, radius + aa, rInfo.dist);
  if (cov <= 0) return bg;
  const u = clamp(rInfo.side / radius, -1, 1);
  // Cylindrical brushed aluminium shading across tube cross-section
  const nz = Math.sqrt(Math.max(0, 1 - u * u));
  const spec = Math.pow(clamp(nz * 0.85 - u * 0.48, 0, 1), 7) * 0.55;
  const rimDark = Math.pow(Math.abs(u), 2.4) * 0.34;
  const baseLum = 0.72 + 0.16 * nz - 0.10 * u - rimDark + spec;
  const mr = clamp(baseLum * 246, 48, 255);
  const mg = clamp(baseLum * 248, 50, 255);
  const mb = clamp(baseLum * 252, 55, 255);
  return [
    lerp(bg[0], mr, cov),
    lerp(bg[1], mg, cov),
    lerp(bg[2], mb, cov)
  ];
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  rmSync('icons/app-' + n + '.png', { force: true });
  const data = Buffer.alloc((n * 3 + 1) * n);
  const aa = 1.15 / n;

  for (let py = 0; py < n; py++) {
    const rowOff = py * (n * 3 + 1);
    data[rowOff] = 0;
    for (let px = 0; px < n; px++) {
      const u = (px + 0.5) / n;
      const v = (py + 0.5) / n;

      // Soft architectural gallery stone gradient
      const radial = Math.hypot(u - 0.48, v - 0.42);
      const g = clamp(1 - radial * 0.42, 0.72, 1);
      let col = [236 * g + 10, 233 * g + 10, 226 * g + 10];

      // Subtle desk shadow below black plinth
      const shD = rrectDist(u, v, 0.50, 0.865, 0.31, 0.022, 0.02);
      const sh = (1 - smoothstep(-0.01, 0.06, shD)) * 0.22;
      col = [col[0] * (1 - sh), col[1] * (1 - sh), col[2] * (1 - sh)];

      // 1) Stand in back layer (chevron A-frame)
      const rStand = 0.0155;
      // Lower chevron arms from base top (0.315, 0.775) -> (0.50, 0.665) <- (0.685, 0.775)
      if (v <= 0.785) {
        if (u <= 0.502) {
          const dL = segDist(u, v, 0.315, 0.78, 0.505, 0.662);
          col = blendMetal(col, dL, rStand, aa);
          const sL = segDist(u, v, 0.392, 0.732, 0.504, 0.345);
          if (v <= 0.738) col = blendMetal(col, sL, rStand, aa);
        }
        if (u >= 0.498) {
          const dR = segDist(u, v, 0.685, 0.78, 0.495, 0.662);
          col = blendMetal(col, dR, rStand, aa);
          const sR = segDist(u, v, 0.608, 0.732, 0.496, 0.345);
          if (v <= 0.738) col = blendMetal(col, sR, rStand, aa);
        }
      }

      // 2) Matte satin black plinth (front + top chamfer)
      const baseD = rrectDist(u, v, 0.50, 0.815, 0.325, 0.052, 0.012);
      const baseCov = 1 - smoothstep(-aa, aa, baseD);
      if (baseCov > 0) {
        const isTop = smoothstep(0.788, 0.768, v);
        let bLum = lerp(22, 44, isTop);
        // Subtle silver reflection of chevron legs on satin black plinth top
        const reflL = Math.exp(-Math.pow((u - 0.325) / 0.035, 2)) * isTop * 34;
        const reflR = Math.exp(-Math.pow((u - 0.675) / 0.035, 2)) * isTop * 34;
        const edgeHi = Math.exp(-Math.pow((v - 0.782) / 0.0045, 2)) * 28;
        bLum += reflL + reflR + edgeHi;
        col = [
          lerp(col[0], bLum, baseCov),
          lerp(col[1], bLum + 1, baseCov),
          lerp(col[2], bLum + 3, baseCov)
        ];
      }

      // 3) Main Long Stick 1 (iconic diagonal glide across spire)
      const s1 = segDist(u, v, 0.145, 0.592, 0.638, 0.280);
      if (s1.dist < 0.032) {
        // Subtle contact shadow over stand apex
        const ao = (1 - smoothstep(0.015, 0.030, s1.dist)) * 0.14;
        col = [col[0] * (1 - ao), col[1] * (1 - ao), col[2] * (1 - ao)];
      }
      col = blendMetal(col, s1, 0.0165, aa);

      // 4) Secondary Short Stick 2 (off-center T-rotor in front)
      const s2 = segDist(u, v, 0.508, 0.118, 0.838, 0.472);
      if (s2.dist < 0.028) {
        const ao2 = (1 - smoothstep(0.014, 0.026, s2.dist)) * 0.15;
        col = [col[0] * (1 - ao2), col[1] * (1 - ao2), col[2] * (1 - ao2)];
      }
      col = blendMetal(col, s2, 0.0150, aa);

      const off = rowOff + 1 + px * 3;
      data[off] = Math.round(clamp(col[0], 0, 255));
      data[off + 1] = Math.round(clamp(col[1], 0, 255));
      data[off + 2] = Math.round(clamp(col[2], 0, 255));
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png, { flag: 'wx' });
}
