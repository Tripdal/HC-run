export type QualityName = 'ultra' | 'high' | 'light' | 'dev';
export interface Quality { name: QualityName; pixelRatio: number; cascades: number; shadowSize: number; shadowFar: number; ao: boolean; ssr: boolean; godrays: boolean; motionBlur: boolean; bloom: boolean; taa: boolean; crowd: number; backRows: boolean; drawDistance: number; particles: number; anisotropy: number; heroGhosts: boolean; /** blurred background in the menu and in film shots */ focus: boolean }
export const QUALITY: Record<QualityName, Quality> = {
  ultra: { name: 'ultra', pixelRatio: 1.5, cascades: 4, shadowSize: 2048, shadowFar: 190, ao: true, ssr: true, godrays: true, motionBlur: true, bloom: true, taa: true, crowd: 1, backRows: true, drawDistance: 900, particles: 1, anisotropy: 16, heroGhosts: true, focus: true },
  high: { name: 'high', pixelRatio: 1.25, cascades: 3, shadowSize: 1536, shadowFar: 120, ao: true, ssr: false, godrays: false, motionBlur: true, bloom: true, taa: false, crowd: 0.7, backRows: true, drawDistance: 700, particles: 0.7, anisotropy: 8, heroGhosts: false, focus: true },
  // phones: clearly less graphics memory than `high`, one picture pipeline for the menu and the race
  light: { name: 'light', pixelRatio: 1.8, cascades: 2, shadowSize: 1024, shadowFar: 70, ao: false, ssr: false, godrays: false, motionBlur: false, bloom: true, taa: false, crowd: 0.4, backRows: true, drawDistance: 450, particles: 0.5, anisotropy: 4, heroGhosts: false, focus: false },
  dev: { name: 'dev', pixelRatio: 0.7, cascades: 1, shadowSize: 1024, shadowFar: 55, ao: false, ssr: false, godrays: false, motionBlur: false, bloom: false, taa: false, crowd: 0.25, backRows: false, drawDistance: 260, particles: 0.3, anisotropy: 2, heroGhosts: false, focus: false },
};
export function pickQuality(): QualityName {
  const q = new URLSearchParams(location.search).get('q') ?? localStorage.getItem('cc.quality'), day = 864e5;
  // the weakest mode is only an emergency: after a day the device gets another chance
  if (q === 'dev' && !location.search.includes('q=dev') && Date.now() - +(localStorage.getItem('cc.rescuedAt') ?? 0) > day) { localStorage.removeItem('cc.quality'); return pickQuality(); }
  if (q === 'ultra' || q === 'high' || q === 'light' || q === 'dev') return q;
  return matchMedia('(pointer: coarse)').matches ? 'light' : (navigator.hardwareConcurrency ?? 8) < 8 ? 'high' : 'ultra';
}
/** Phones never get motion blur or a blurred background: on a small screen that only looks out of focus. */
export const qualityFor = (n: QualityName): Quality => (matchMedia('(pointer: coarse)').matches ? { ...QUALITY[n], motionBlur: false, focus: false } : QUALITY[n]);
