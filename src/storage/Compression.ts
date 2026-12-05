const GZ_PREFIX = 'gz:';
const RAW_PREFIX = 'raw:';

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function readStreamBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let totalLen = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      totalLen += value.byteLength;
    }
  }
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

export async function compressStringToBase64(text: string): Promise<string> {
  if (typeof CompressionStream === 'undefined') {
    return `${RAW_PREFIX}${text}`;
  }
  try {
    const encoded = new TextEncoder().encode(text);
    const cs = new CompressionStream('gzip');
    const readPromise = readStreamBytes(cs.readable);
    const writer = cs.writable.getWriter();
    await writer.write(encoded as BufferSource);
    await writer.close();
    const compressed = await readPromise;
    return `${GZ_PREFIX}${uint8ToBase64(compressed)}`;
  } catch {
    return `${RAW_PREFIX}${text}`;
  }
}

export async function decompressBase64ToString(payload: string): Promise<string> {
  if (payload.startsWith(RAW_PREFIX)) {
    return payload.slice(RAW_PREFIX.length);
  }
  if (!payload.startsWith(GZ_PREFIX)) {
    // Plain JSON fallback
    return payload;
  }
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is unavailable in this environment');
  }
  const b64 = payload.slice(GZ_PREFIX.length);
  const compressed = base64ToUint8(b64);
  const ds = new DecompressionStream('gzip');
  const readPromise = readStreamBytes(ds.readable);
  const writer = ds.writable.getWriter();
  await writer.write(compressed as BufferSource);
  await writer.close();
  const decompressed = await readPromise;
  return new TextDecoder().decode(decompressed);
}
