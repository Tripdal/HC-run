# Cart Chaos – plan

90 s downhill shopping-cart race through a Czech old town. Browser, no install.

## Architecture
| Part | Choice | Why |
|---|---|---|
| Simulation `src/sim` | Pure TypeScript + Rapier, fixed 60 Hz, no DOM | The same code runs in the browser, in tests and in the bot that records starter ghosts |
| Rendering `src/render` | three.js `WebGPURenderer` + TSL, WebGL 2 fallback | One material and post stack for both back ends |
| Cart | Rapier rigid body with 4 ray-cast wheels | Stable over cobbles, stairs and jumps |
| Tower | Chain of coupled inverted pendulums on the cart, driven by the cart's real acceleration. When it breaks, every item becomes a free Rapier body | A pile of loose bodies at 50 km/h falls apart at once; this stays tunable and still collapses for real |
| Ghosts | Quantised binary, 20 Hz, played back with interpolation | Target < 200 KB per run, no re-simulation |
| Server `server/` | Node 22 `node:http` + `node:sqlite`, no dependencies | Nothing to compile, one process serves game and API |
| Avatars `tools/avatar` | Local pipeline: face landmarks -> MakeHuman topology -> photo texture -> strand hair -> rigged GLB | The photo does not leave the machine |

## Rules that carry the hidden message
- Items score only when they are delivered over the finish line.
- Each item adds mass, height and wobble: slower braking, wider turns, less stable tower.
- 4-6 well chosen items normally beat 10. A bot test proves that greed does not always win.

## Milestones
1. Grey-box: cart, stacking, collapse
2. 15 s section at final quality
3. Avatar from photo
4. Full track, assets, scammers, sound, replays
5. Ghosts, leaderboard, challenge links, /screen
6. Optimisation, polish, offline demo

You asked for no stops, so I send progress pictures instead of pausing at 2 and 3.

## Known limits, stated up front
- This build machine has no GPU. Real fps on a phone or gaming desktop cannot be measured here.
- Sketchfab downloads need a login; MetaPerson and Avaturn need an account, payment and your consent for the photo upload.
