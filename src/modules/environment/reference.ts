/**
 * Reference fingerprints (SPEC § 5.3): seed 7, small, low quality, default
 * settings. If one changes, the output changed: increase the module's
 * `version`, then regenerate this file (scripts/env-references.ts).
 */
export const ENVIRONMENT_REFERENCES: Record<string, { terrain: string; scene: string }> = {
  forest: {
    terrain: '22d715559e4971effe62374abde586959b629f3dc89a9b35efc6bc10b5358a08',
    scene: '10d154efab9d956b7ac5de2084e6e626dcb16a16fe55becbe150ae6677b2850c',
  },
  desert: {
    terrain: '03a2380f953c59a93a398f53416d6da46033ba6a73eea4432c25662b8b8350ed',
    scene: '51ab0c739d15f8cd5860daf1daeab4a4cea397be4377e8b3b774505c9e5551fa',
  },
  mountain: {
    terrain: '57238edcf74f2935f2808c502ab9849073f8f62cecb52ffca9a72eaf83e16a82',
    scene: '765a6f824d80cbce034bb65f97e2060adeb48bfe6dff274468cea07b54cf704d',
  },
  island: {
    terrain: 'c9c45352d3329da1a6abc88a723bdc6b43b39993c213bfa3d1cee065b9c29f15',
    scene: 'f07dfb4f0d416f16641d96597638a70b550fdb7b6f0391d957ea491e20aa8c47',
  },
  city: {
    terrain: '0811ffcb77e506d2dc2ed86a50b60a511aa512c2e8a4f84f06e783bb81bfa817',
    scene: '5c88418adefdeef71d8f071d067d51062f6f9986740cebc6315e9ec67ff7e5fa',
  },
  interior: {
    terrain: '1b9578336bfd15cb78a935052d1c4115ff54e44d6f5320d24d00ca58d8df1977',
    scene: 'f44231c14b6a9eae76e5d6056c7617e315f2361e4bba231fbf9b61cc9bf77a0b',
  },
};
