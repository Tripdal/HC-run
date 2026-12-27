import './ui/style.css';
const host = document.getElementById('app')!, q = location.search, screenMode = /\/screen\/?$/.test(location.pathname) || /[?&]screen\b/.test(q);
if (import.meta.env.DEV && q.includes('models=')) void import('./modelview.ts').then((m) => m.modelview(host));
else if (import.meta.env.DEV && q.includes('lab')) void import('./lab.ts').then((m) => m.lab(host));
else if (screenMode) void import('./game/Screen.ts').then((m) => new m.BigScreen(host).boot());
else void import('./game/Game.ts').then((m) => new m.Game(host).boot());
