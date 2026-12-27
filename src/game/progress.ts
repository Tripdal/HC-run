import type { Run } from '../sim/Recording.ts';
import { FRAME_DT } from '../sim/Recording.ts';
import type { Track } from '../sim/Track.ts';
/** Time at which a recorded run reached each metre of the track. */
export class ProgressTable {
  t: Float32Array;
  constructor(run: Run, track: Track) {
    const n = Math.ceil(track.finish) + 1; this.t = new Float32Array(n).fill(Infinity); let prog = 6, br = false, done = 0; for (; done <= 6; done++) this.t[done] = 0;
    run.frames.forEach((f, i) => { const l = track.locate(f.p.x, f.p.z, prog, br); br = l.branch; if (l.main > prog - 60) prog = l.main; while (done < n && done <= prog) this.t[done++] = i * FRAME_DT; }); for (; done < n; done++) this.t[done] = run.header.time;
  }
  at(s: number) { const i = Math.min(Math.max(s, 0), this.t.length - 1.001), k = Math.floor(i), a = this.t[k], b = this.t[k + 1]; return a + (b - a) * (i - k); }
}
