export const THEME_COLOR = '#12102e';

export interface IconSpec {
  file: string;
  size: number;
  maskable: boolean;
}

export const ICONS: readonly IconSpec[] = [
  { file: 'icons/icon-192.png', size: 192, maskable: false },
  { file: 'icons/icon-512.png', size: 512, maskable: false },
  { file: 'icons/maskable-512.png', size: 512, maskable: true },
  { file: 'icons/apple-touch-icon.png', size: 180, maskable: true },
  { file: 'icons/favicon-32.png', size: 32, maskable: false },
];

export function webManifest(): object {
  return {
    name: 'Clap',
    short_name: 'Clap',
    description: 'Studio vidéo autonome, hors ligne.',
    lang: 'fr',
    dir: 'ltr',
    start_url: './',
    scope: './',
    id: './',
    display: 'standalone',
    orientation: 'any',
    background_color: THEME_COLOR,
    theme_color: THEME_COLOR,
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
