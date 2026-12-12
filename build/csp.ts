/**
 * Content Security Policy for the built app. Everything must come from the
 * app's own origin: no CDN, no remote font, no analytics, no API.
 * Only applied to production builds (the dev server needs inline scripts and a
 * websocket for hot reload).
 */
/**
 * Nonce for the <style> elements CodeMirror creates (its themes are
 * generated at run time). Only styles: scripts stay 'self' only. A static
 * site cannot change it per visit; it only lets in styles marked with it,
 * and no style attribute.
 */
export const STYLE_NONCE = 'clapEditorStyles1';

export const CSP_DIRECTIVES: Readonly<Record<string, readonly string[]>> = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'", `'nonce-${STYLE_NONCE}'`],
  'img-src': ["'self'", 'data:', 'blob:'],
  'media-src': ["'self'", 'blob:'],
  'font-src': ["'self'"],
  'connect-src': ["'self'"],
  'worker-src': ["'self'", 'blob:'],
  'manifest-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'none'"],
};

export function cspString(directives = CSP_DIRECTIVES): string {
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ');
}
