/** Messages of the photo developer (sums frames, tone maps, encodes the PNG). */
export type PhotoMessage =
  | { type: 'start'; width: number; height: number }
  | { type: 'add'; data: Float32Array | Uint16Array }
  | { type: 'develop'; passes: number; bottomUp: boolean };

export type PhotoReply = { png: Uint8Array } | { error: string };
