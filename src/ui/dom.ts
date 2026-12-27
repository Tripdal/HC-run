type Kid = Node | string | null | undefined | false;
/** Tiny element helper: h('button.btn', {onclick}, 'text'). Text is never parsed as HTML. */
type Tag<S extends string> = S extends `${infer A}.${string}` ? Tag<A> : S extends `${infer A}#${string}` ? A : S;
type El<S extends string> = Tag<S> extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[Tag<S>] : HTMLElement;
export function h<S extends string>(sel: S, props: Record<string, unknown> | null = null, ...kids: Kid[]): El<S> {
  const [, tag, id, cls] = /^(\w+)(?:#([\w-]+))?((?:\.[\w-]+)*)$/.exec(sel)!, e = document.createElement(tag) as HTMLElement; if (id) e.id = id; if (cls) e.className = cls.slice(1).replace(/\./g, ' ');
  for (const [k, v] of Object.entries(props ?? {})) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on') || k in e && k !== 'list') (e as unknown as Record<string, unknown>)[k] = v; else e.setAttribute(k, String(v)); } for (const c of kids) if (c) e.append(c); return e as El<S>;
}
const P: Record<string, string> = { sound: 'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11', mute: 'M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5', close: 'M6 6l12 12M18 6L6 18', pan: 'M9.5 14.5a6 6 0 1 1 0-.01M14 10l7 7', brake: 'M5 5h14v14H5zM9 9h6v6H9z', phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2', gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1' };
export function icon(n: string) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', P[n]); s.append(p); return s; }
