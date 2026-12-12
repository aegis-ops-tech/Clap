import type { ReactElement } from 'react';
import type { SectionId } from './nav.ts';

/** Small line icons drawn in code (no icon font, no image file). */
const PATHS: Record<SectionId | 'theme' | 'logo', ReactElement> = {
  create: (
    <>
      <path d="M4 18 L10 8 L14 14 L16 11 L20 18 Z" />
      <circle cx="16" cy="6" r="2" />
    </>
  ),
  characters: (
    <>
      <circle cx="12" cy="7" r="3" />
      <path d="M6 20 C6 14 18 14 18 20" />
    </>
  ),
  story: (
    <>
      <path d="M4 6 H20 M4 11 H16 M4 16 H12" />
      <path d="M16 15 L20 17 L16 19 Z" />
    </>
  ),
  sound: (
    <>
      <path d="M4 10 V14 H7 L12 18 V6 L7 10 Z" />
      <path d="M15 9 C17 11 17 13 15 15 M17.5 6.5 C21 10 21 14 17.5 17.5" />
    </>
  ),
  edit: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M9 5 V19 M15 5 V19" />
    </>
  ),
  theme: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4 A8 8 0 0 1 12 20 Z" className="fill" />
    </>
  ),
  logo: (
    <>
      <rect x="4" y="10" width="16" height="10" rx="1.5" />
      <path d="M4 10 L19 6 L18 2.5 L3.5 6.5 Z" />
    </>
  ),
};

export function Icon({ name }: { name: keyof typeof PATHS }): ReactElement {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
