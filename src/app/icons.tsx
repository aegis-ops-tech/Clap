import type { ReactElement } from 'react';
import type { SectionId } from './nav.ts';

/** Small line icons drawn in code (no icon font, no image file). */
type IconName = SectionId | 'theme' | 'logo' | 'die' | 'lock' | 'unlock' | 'device' | 'folder' | 'back';

const PATHS: Record<IconName, ReactElement> = {
  die: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <circle cx="9" cy="9" r="1.3" className="fill" />
      <circle cx="15" cy="15" r="1.3" className="fill" />
      <circle cx="15" cy="9" r="1.3" className="fill" />
      <circle cx="9" cy="15" r="1.3" className="fill" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11 V8 A4 4 0 0 1 16 8 V11" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11 V8 A4 4 0 0 1 15.5 6" />
    </>
  ),
  device: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M11 18 H13" />
    </>
  ),
  folder: (
    <>
      <path d="M3 7 A2 2 0 0 1 5 5 H9 L11 7 H19 A2 2 0 0 1 21 9 V17 A2 2 0 0 1 19 19 H5 A2 2 0 0 1 3 17 Z" />
    </>
  ),
  back: (
    <>
      <path d="M15 5 L8 12 L15 19" />
    </>
  ),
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
