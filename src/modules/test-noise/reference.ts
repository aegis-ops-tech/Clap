/**
 * Reference fingerprint of the engine test, checked by unit tests (Node)
 * and by the end-to-end test (worker in the browser). If it changes,
 * bump testNoise.version.
 */
export const TEST_NOISE_REFERENCE = {
  seed: 0xc1a90001,
  settings: { size: 64, octaves: 3 },
  key: 'a2d746cfd1e5384b1c9fd4482e68f442493d474fe6b35dea0efd62611556c6e7',
  content: '476417964d71c029fddd0bfca7a473cd5ac53323737df20e7cd1b4ec03811807',
} as const;
