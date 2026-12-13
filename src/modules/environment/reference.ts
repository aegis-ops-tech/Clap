/**
 * Reference fingerprints (SPEC § 5.3): seed 7, small, low quality, default
 * settings. If one changes, the output changed: increase the module's
 * `version`, then regenerate this file (scripts/env-references.ts).
 */
export const ENVIRONMENT_REFERENCES: Record<string, { terrain: string; scene: string }> = {
  forest: {
    terrain: 'e5fc25920922f77d075aac527003c8b865dfdb71cca3a3674d2308caaddb8444',
    scene: '7a04b9643fa4df209f9a8583d8db9acd18cf9bf7b3b7d012baa04a1c4a2067bf',
  },
  desert: {
    terrain: '62af76fd35ce9a118312c249db9348269ed1aabdcd7f0d3d19703650ece31715',
    scene: 'ee29442e7ea50ec0b05e26cc17f7ca4bcf44795e5b0cf03b43e6467291c189e3',
  },
  mountain: {
    terrain: '4efda20e6db5c7895adca788981cab737b10ea66e725df87b89d76d4ccd8f1b2',
    scene: '06c80fb393d4d8093175f39b2bbe16b99a48cb3ab6133a62127ba65efa035e64',
  },
  island: {
    terrain: 'c9c45352d3329da1a6abc88a723bdc6b43b39993c213bfa3d1cee065b9c29f15',
    scene: '9a5fc2d14a4de4fb8f9677e3f04de3191945eb931e49c1447825373d6186769e',
  },
  city: {
    terrain: '0811ffcb77e506d2dc2ed86a50b60a511aa512c2e8a4f84f06e783bb81bfa817',
    scene: 'c0eff543c976717ffa13c97a6e052588362e82f90a17d1d58269f30b67269cde',
  },
  interior: {
    terrain: '1b9578336bfd15cb78a935052d1c4115ff54e44d6f5320d24d00ca58d8df1977',
    scene: 'd22ed6669f4e3df34ce21f1b5d3f57521c10466ed164e39c1024d33456ce4572',
  },
};
