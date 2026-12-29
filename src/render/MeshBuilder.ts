import { BufferAttribute, BufferGeometry, Color, Matrix4, Path, Shape, ShapeUtils, Vector2, Vector3 } from 'three/webgpu';

const v = new Vector3(), n = new Vector3();
/** Colours are stored as half their value, so that they may go up to 2. Materials read them with `tint()`. */
export const COLOR_SCALE = 0.5;
/** Collects quads, boxes and shapes for one material and turns them into a single geometry. UVs are in metres. */
export class MeshBuilder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; aux: number[] = []; idx: number[] = [];
  m = new Matrix4(); private c = new Color(1, 1, 1); /** free value per vertex: height above the street, or glow */ a = 0; useY = false; y0 = 0; /** surface pattern, 0 to 1: see materials.ts */ k = 0;
  color(c: Color | number, k = 0) { this.c.set(c as Color); this.k = k; return this; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) {
    v.set(x, y, z).applyMatrix4(this.m); n.set(nx, ny, nz).transformDirection(this.m);
    this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, w); this.col.push(this.c.r, this.c.g, this.c.b, this.k); this.aux.push(this.useY ? y - this.y0 : this.a);
    return this.pos.length / 3 - 1;
  }
  /** Quad from four corners (counter-clockwise seen from the front). */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, us = 1) {
    const e1 = b.clone().sub(a), e2 = d.clone().sub(a), nn = e1.clone().cross(e2).normalize(), l = e1.length(), h = e2.length();
    const off = Math.abs(nn.y) > 0.7 ? [a.x, a.z] : [Math.abs(nn.z) > 0.5 ? a.x : a.z, a.y];
    const i = this.vert(a.x, a.y, a.z, nn.x, nn.y, nn.z, off[0] * us, off[1] * us); this.vert(b.x, b.y, b.z, nn.x, nn.y, nn.z, (off[0] + l) * us, off[1] * us); this.vert(c.x, c.y, c.z, nn.x, nn.y, nn.z, (off[0] + l) * us, (off[1] + h) * us); this.vert(d.x, d.y, d.z, nn.x, nn.y, nn.z, off[0] * us, (off[1] + h) * us);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); return this;
  }
  /** Axis-aligned box given by its minimum corner and size. `skip` leaves out faces: f(ront) k(back) l r t b. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, skip = 'k') {
    const p = (a: number, b: number, c: number) => new Vector3(x + a * w, y + b * h, z + c * d);
    if (!skip.includes('f')) this.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1));
    if (!skip.includes('k')) this.quad(p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0));
    if (!skip.includes('l')) this.quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0));
    if (!skip.includes('r')) this.quad(p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1));
    if (!skip.includes('t')) this.quad(p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0));
    if (!skip.includes('b')) this.quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1));
    return this;
  }
  /** Flat shape with holes in the XY plane at z, facing +Z. */
  shape(s: Shape, z: number, seg = 8) {
    const e = s.extractPoints(seg); let pts = e.shape; const holes = e.holes; if (ShapeUtils.isClockWise(pts)) pts = pts.slice().reverse();
    holes.forEach((h, i) => { if (!ShapeUtils.isClockWise(h)) holes[i] = h.slice().reverse(); });
    const base = this.pos.length / 3; for (const p of [pts, ...holes].flat()) this.vert(p.x, p.y, z, 0, 0, 1, p.x, p.y);
    for (const f of ShapeUtils.triangulateShape(pts, holes)) this.idx.push(base + f[0], base + f[1], base + f[2]);
    return this;
  }
  /** Side walls along an outline, from z0 to z1. inward: normals point into the opening. */
  rim(pts: Vector2[], z0: number, z1: number, inward: boolean, closed = true) {
    const cw = ShapeUtils.isClockWise(pts), p = cw === inward ? pts : pts.slice().reverse(), k = p.length; let u = 0;
    for (let i = 0; i < (closed ? k : k - 1); i++) { const a = p[i], b = p[(i + 1) % k], l = a.distanceTo(b); if (l < 1e-4) continue; const nx = (b.y - a.y) / l, ny = -(b.x - a.x) / l;
      const q = this.vert(a.x, a.y, z1, nx, ny, 0, z1, u); this.vert(a.x, a.y, z0, nx, ny, 0, z0, u); this.vert(b.x, b.y, z0, nx, ny, 0, z0, u + l); this.vert(b.x, b.y, z1, nx, ny, 0, z1, u + l);
      this.idx.push(q, q + 1, q + 2, q, q + 2, q + 3); u += l; }
    return this;
  }
  get empty() { return !this.idx.length; }
  build(): BufferGeometry {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); const n8 = new Int8Array((this.nor.length / 3) * 4); for (let i = 0, o = 0; i < this.nor.length; i += 3, o += 4) { n8[o] = Math.round(this.nor[i] * 127); n8[o + 1] = Math.round(this.nor[i + 1] * 127); n8[o + 2] = Math.round(this.nor[i + 2] * 127); } g.setAttribute('normal', new BufferAttribute(n8, 4, true)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    const c16 = new Uint16Array(this.col.length); for (let i = 0; i < c16.length; i++) c16[i] = Math.min(1, Math.max(0, i % 4 === 3 ? this.col[i] : this.col[i] * COLOR_SCALE)) * 65535; g.setAttribute('color', new BufferAttribute(c16, 4, true)); g.setAttribute('aux', new BufferAttribute(new Float32Array(this.aux), 1)); g.setIndex(this.pos.length / 3 > 65535 ? new BufferAttribute(new Uint32Array(this.idx), 1) : new BufferAttribute(new Uint16Array(this.idx), 1)); g.computeBoundingSphere(); return g;
  }
}
export function rectPath(x: number, y: number, w: number, h: number) { return new Path([new Vector2(x, y), new Vector2(x + w, y), new Vector2(x + w, y + h), new Vector2(x, y + h)]); }
/** Opening with a round or flattened arch on top. */
export function archPath(x: number, y: number, w: number, h: number, rise = w / 2, seg = 7) {
  const p = [new Vector2(x, y), new Vector2(x + w, y)], sy = y + h - rise; for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI; p.push(new Vector2(x + w / 2 + (Math.cos(a) * w) / 2, sy + Math.sin(a) * rise)); } return new Path(p);
}

/** Opening with a pointed gothic top. */
export function pointPath(x: number, y: number, w: number, h: number, rise = w * 0.75) { const sy = y + h - rise, c = x + w / 2; return new Path([new Vector2(x, y), new Vector2(x + w, y), new Vector2(x + w, sy), new Vector2(x + w * 0.9, sy + rise * 0.5), new Vector2(x + w * 0.72, sy + rise * 0.82), new Vector2(c, y + h), new Vector2(x + w * 0.28, sy + rise * 0.82), new Vector2(x + w * 0.1, sy + rise * 0.5), new Vector2(x, sy)]); }
