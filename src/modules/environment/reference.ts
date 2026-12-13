/**
 * Reference fingerprints (SPEC § 5.3): seed 7, small, low quality, default
 * settings. If one changes, the output changed: increase the module's
 * `version`, then regenerate this file (scripts/env-references.ts).
 */
export const ENVIRONMENT_REFERENCES: Record<string, { terrain: string; scene: string }> = {
  forest: {
    terrain: 'e5fc25920922f77d075aac527003c8b865dfdb71cca3a3674d2308caaddb8444',
    scene: '8f8355d9f8edb6b2f45c7d78f9576deeda23f812bd6a8aceaaaad8082f54fc21',
  },
  desert: {
    terrain: '62af76fd35ce9a118312c249db9348269ed1aabdcd7f0d3d19703650ece31715',
    scene: '44fef4c057ba52326d952eeca707ad3c7284017639589ee5ce58bcb8acc1c9bc',
  },
  mountain: {
    terrain: '4efda20e6db5c7895adca788981cab737b10ea66e725df87b89d76d4ccd8f1b2',
    scene: '0a550fdc8305dff4a88ba7e2fc6b43925e65840eaa4caabd268768d8046efc93',
  },
  island: {
    terrain: 'c9c45352d3329da1a6abc88a723bdc6b43b39993c213bfa3d1cee065b9c29f15',
    scene: 'eb2f63b81631c88bf7b559a78a181f2108f2dd8e813051c12cd88b45f74bcfaa',
  },
  city: {
    terrain: '0811ffcb77e506d2dc2ed86a50b60a511aa512c2e8a4f84f06e783bb81bfa817',
    scene: '0996f88e6998cf316cf828771ed2dbccb98cd7f9e34f6ba8c9ffbd0944c5abac',
  },
  interior: {
    terrain: '1b9578336bfd15cb78a935052d1c4115ff54e44d6f5320d24d00ca58d8df1977',
    scene: '28deba0f917c4c683b467771b9d145dfe68f3627c2e9900b216d6f90bb4c07eb',
  },
};
