/// <reference lib="webworker" />
import { PhotoSum } from '../ui/environment/photoDeveloper.ts';
import type { PhotoMessage, PhotoReply } from './photoProtocol.ts';

const sum = new PhotoSum();
self.addEventListener('message', (e: MessageEvent<PhotoMessage>) => {
  const m = e.data;
  if (m.type !== 'develop') {
    sum.handle(m);
    return;
  }
  void sum.develop(m.passes, m.bottomUp).then(
    (png) => self.postMessage({ png } satisfies PhotoReply, [png.buffer]),
    (err: unknown) => self.postMessage({ error: err instanceof Error ? err.message : String(err) } satisfies PhotoReply, []),
  );
});
