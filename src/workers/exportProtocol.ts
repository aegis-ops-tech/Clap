import type { Resource } from '../core/engine/contract.ts';
import type { ExportedFile, TextureMap } from '../app/textureFiles.ts';

export interface ExportRequest {
  id: number;
  resource: Resource;
  maps: TextureMap[];
  base: string;
}

export type ExportResult = { id: number; file: ExportedFile } | { id: number; error: string };
