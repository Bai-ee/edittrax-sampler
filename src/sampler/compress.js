// Platform compression helpers (CompressionStream / DecompressionStream, browser and node >= 18).
// `deflate` is the zlib wrapper (vltrgzip bodies, TLV blobs); `deflate-raw` is what ZIP method 8 stores.

export async function pipeBytes(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

export const inflate = (bytes, format) => pipeBytes(bytes, new DecompressionStream(format));
export const inflateRaw = (bytes) => inflate(bytes, 'deflate-raw');
export const inflateZlib = (bytes) => inflate(bytes, 'deflate');
export const deflateRaw = (bytes) => pipeBytes(bytes, new CompressionStream('deflate-raw'));
export const deflateZlib = (bytes) => pipeBytes(bytes, new CompressionStream('deflate'));
