/**
 * Reference fingerprints (SPEC § 5.3): seed 7, small, low quality, default
 * settings. If one changes, the output changed: increase the module's
 * `version`, then regenerate this file (scripts/env-references.ts).
 */
export const ENVIRONMENT_REFERENCES: Record<string, { terrain: string; scene: string }> = {
  forest: {
    terrain: 'e5fc25920922f77d075aac527003c8b865dfdb71cca3a3674d2308caaddb8444',
    scene: 'fbef4afe3abf1384adfe961145d0a2ee495b106cdde5985d9a0daf60fde8f3ce',
  },
  desert: {
    terrain: '62af76fd35ce9a118312c249db9348269ed1aabdcd7f0d3d19703650ece31715',
    scene: 'aacadb2b8d092c3d32f81b5e8746a09a84601bf1c94114bf0a94fbf5d6b0a114',
  },
  mountain: {
    terrain: '4efda20e6db5c7895adca788981cab737b10ea66e725df87b89d76d4ccd8f1b2',
    scene: '0fd0f768e73b86fcd444f9df68a35c07049236353dcb56236e7f6ccd3bcef36a',
  },
  island: {
    terrain: 'c9c45352d3329da1a6abc88a723bdc6b43b39993c213bfa3d1cee065b9c29f15',
    scene: '8421c3cea6ed272b58b79193b5f29f6da19915775935997b4ce9b8fc0688e7cc',
  },
  city: {
    terrain: '0811ffcb77e506d2dc2ed86a50b60a511aa512c2e8a4f84f06e783bb81bfa817',
    scene: 'aa442ad58cc88e675c7aaac499ca4191ce809e6f12b6b74b7c3c71328d4f66bf',
  },
  interior: {
    terrain: '1b9578336bfd15cb78a935052d1c4115ff54e44d6f5320d24d00ca58d8df1977',
    scene: '827b711669fb9a20092f69f0a6950c4383275c6ddf8d1c77539a95c4313b8559',
  },
};
