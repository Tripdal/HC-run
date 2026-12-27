import { AmbientLight, Box3, Color, DirectionalLight, Group, Mesh, PerspectiveCamera, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import { Assets } from './render/assets.ts';
/** ?models=a,b,c – contact sheet for checking downloaded models. */
export async function modelview(host: HTMLElement) {
  const r = new WebGPURenderer({ antialias: true }); await r.init(); r.setSize(innerWidth, innerHeight); host.append(r.domElement); const a = new Assets(r), sc = new Scene(); sc.background = new Color(0x9aa4ad); const names = new URLSearchParams(location.search).get('models')!.split(','), n = names.length; sc.add(new AmbientLight(0xffffff, 1.6)); const l = new DirectionalLight(0xffffff, 3); l.position.set(3, 5, 6); sc.add(l);
  for (const [i, nm] of names.entries()) { const g = new Group(); for (const p of await a.model(nm)) g.add(new Mesh(p.geometry, p.material)); const b = new Box3().setFromObject(g), s = b.getSize(new Vector3()), k = 1.7 / Math.max(s.x, s.y, s.z); g.scale.setScalar(k); g.rotation.y = 0.5 + +(new URLSearchParams(location.search).get('rot') ?? 0); const w = new Group(); w.add(g); w.position.set((i - (n - 1) / 2) * 2, -0.85, 0); sc.add(w); }
  const c = new PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 100); c.position.set(0, 0.5, Math.max(4.2, (n * 2) / (2 * Math.tan(Math.PI / 12) * c.aspect))); c.lookAt(0, 0, 0); await r.renderAsync(sc, c); (window as unknown as { ready: boolean }).ready = true;
}
