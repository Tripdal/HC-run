import { uniform } from 'three/tsl';
/** Seconds since the start, for everything that moves by itself. */
export const uTime = uniform(0);
/** 0 = dry, 1 = just rained. */
export const uWet = uniform(0.62);
