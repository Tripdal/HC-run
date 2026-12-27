// Game server: static files, leaderboard, ghosts and avatars. Settings come from environment variables, see README.
import fs from 'node:fs'; import os from 'node:os'; import { createApp } from './app.ts';
const e = process.env, port = Number(e.PORT ?? 8787), data = e.DATA_DIR ?? 'data', tls = e.TLS_KEY && e.TLS_CERT ? { key: fs.readFileSync(e.TLS_KEY), cert: fs.readFileSync(e.TLS_CERT) } : undefined;
const { server } = createApp({ db: `${data}/game.sqlite`, dist: e.DIST_DIR ?? 'dist', data, photoAvatars: e.PHOTO_AVATARS !== 'private', tls, trustProxy: e.TRUST_PROXY === '1' });
server.listen(port, e.HOST ?? '0.0.0.0', () => { const s = tls ? 'https' : 'http'; console.log(`Home Credit eShop Run: ${s}://localhost:${port}   big screen: ${s}://localhost:${port}/screen`); for (const l of Object.values(os.networkInterfaces()).flat()) if (l && l.family === 'IPv4' && !l.internal) console.log(`  on this network: ${s}://${l.address}:${port}`); });
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
