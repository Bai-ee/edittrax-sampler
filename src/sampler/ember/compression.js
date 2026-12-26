// Loop Studio: compression injected into the vendored PAIR container codec (browser and node >= 18).
// Uses the platform streams only; the node zlib module is for tests and server code, never imported here.
// `deflate` is zlib-wrapped (CompressionStream 'deflate'); the level argument is ignored by the platform.

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export const platformInflate = (bytes) => pipe(bytes, new DecompressionStream('deflate'));
export const platformDeflate = (bytes) => pipe(bytes, new CompressionStream('deflate'));
