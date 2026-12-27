import './ui/style.css';
const host = document.getElementById('app')!;
if (location.search.includes('lab')) void import('./lab.ts').then((m) => m.lab(host));
if (location.search.includes('models=')) void import('./modelview.ts').then((m) => m.modelview(host));
