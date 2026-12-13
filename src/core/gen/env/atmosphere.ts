/**
 * Light and weather of an environment (SPEC § 5.3): sun and moon from the
 * hour, sky and fog colours, clouds and precipitation from the weather.
 * Pure functions: the module stores the result, and the preview calls the
 * same function live while the hour slider moves.
 */

export const WEATHERS = ['clear', 'cloudy', 'fog', 'rain', 'snow'] as const;
export type Weather = (typeof WEATHERS)[number];

export const WEATHER_LABELS: Record<Weather, string> = {
  clear: 'Dégagé',
  cloudy: 'Nuageux',
  fog: 'Brouillard',
  rain: 'Pluie',
  snow: 'Neige',
};

export type Rgb = [number, number, number];

export interface Atmosphere {
  hour: number;
  weather: Weather;
  /** Unit vector towards the sun (y up); below the horizon at night. */
  sun: [number, number, number];
  moon: [number, number, number];
  /** Linear RGB in [0, 1]. */
  sunColor: Rgb;
  sunIntensity: number;
  ambient: Rgb;
  ambientIntensity: number;
  skyTop: Rgb;
  skyHorizon: Rgb;
  fogColor: Rgb;
  /** Exponential fog density per metre. */
  fogDensity: number;
  /** 0..1 */
  clouds: number;
  precipitation: 'none' | 'rain' | 'snow';
  /** 0..1 */
  stars: number;
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const round = (v: number): number => Math.round(v * 1e5) / 1e5;
const r3 = (c: Rgb): Rgb => [round(c[0]), round(c[1]), round(c[2])];

/**
 * The sun rises at 6 h in the east (+x), is highest at 12 h towards the
 * south (-z), sets at 18 h in the west; the moon is opposite.
 */
export function atmosphere(hour: number, weather: Weather): Atmosphere {
  const h = ((hour % 24) + 24) % 24;
  const a = ((h - 6) / 12) * Math.PI;
  const elevation = Math.sin(a) * 1.15;
  const sun: [number, number, number] = [Math.cos(a), elevation, -0.45];
  const len = Math.hypot(...sun);
  const s: [number, number, number] = [sun[0] / len, sun[1] / len, sun[2] / len];
  const day = smooth(-0.1, 0.25, s[1]);
  const dusk = smooth(0.35, 0.02, Math.abs(s[1])) * smooth(-0.25, 0.05, s[1]);
  const overcast = weather === 'clear' ? 0 : weather === 'cloudy' ? 0.55 : weather === 'fog' ? 0.65 : weather === 'rain' ? 0.85 : 0.8;

  const daySky: Rgb = [0.24, 0.45, 0.85];
  const nightSky: Rgb = [0.01, 0.015, 0.04];
  const greySky: Rgb = [0.45, 0.48, 0.52];
  let skyTop = mix(nightSky, daySky, day);
  skyTop = mix(skyTop, mix(nightSky, greySky, day), overcast);
  let skyHorizon = mix([0.03, 0.035, 0.07], [0.7, 0.8, 0.92], day);
  skyHorizon = mix(skyHorizon, [1, 0.55, 0.3], dusk * (1 - overcast));
  skyHorizon = mix(skyHorizon, mix([0.05, 0.05, 0.06], [0.68, 0.7, 0.72], day), overcast);

  const sunColor = mix([1, 1, 0.96], [1, 0.55, 0.28], dusk);
  const sunIntensity = 3.2 * day * (1 - 0.75 * overcast);
  const moonLight = (1 - day) * 0.25 * (1 - overcast);
  const ambient = mix(mix([0.12, 0.14, 0.24], [0.55, 0.62, 0.75], day), [0.6, 0.6, 0.62], overcast * day);
  const ambientIntensity = 0.25 + 0.9 * day + moonLight;

  const fogBase = weather === 'fog' ? 0.016 : weather === 'rain' ? 0.0045 : weather === 'snow' ? 0.005 : weather === 'cloudy' ? 0.0025 : 0.0012;
  const moon: [number, number, number] = [-s[0], -s[1], 0.45 / len];
  const ml = Math.hypot(...moon);
  return {
    hour: round(h),
    weather,
    sun: [round(s[0]), round(s[1]), round(s[2])],
    moon: [round(moon[0] / ml), round(moon[1] / ml), round(moon[2] / ml)],
    sunColor: r3(sunColor),
    sunIntensity: round(sunIntensity),
    ambient: r3(ambient),
    ambientIntensity: round(ambientIntensity),
    skyTop: r3(skyTop),
    skyHorizon: r3(skyHorizon),
    fogColor: r3(skyHorizon),
    fogDensity: round(fogBase),
    clouds: round(weather === 'clear' ? 0.15 : overcast),
    precipitation: weather === 'rain' ? 'rain' : weather === 'snow' ? 'snow' : 'none',
    stars: round((1 - day) * (1 - overcast)),
  };
}
