/** SHA-256 helpers over Web Crypto (available in pages, workers and Node). */

export function toHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

export async function sha256(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return toHex(new Uint8Array(digest));
}

/** Incrementally collects byte chunks, then hashes them in one go. */
export class ByteCollector {
  private readonly parts: Uint8Array[] = [];
  private size = 0;

  text(value: string): this {
    const bytes = new TextEncoder().encode(value);
    this.u32(bytes.length);
    return this.bytes(bytes);
  }

  u32(value: number): this {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, value >>> 0, true);
    return this.bytes(b);
  }

  bytes(bytes: Uint8Array): this {
    this.parts.push(bytes);
    this.size += bytes.length;
    return this;
  }

  concat(): Uint8Array {
    const out = new Uint8Array(this.size);
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  digest(): Promise<string> {
    return sha256(this.concat());
  }
}
