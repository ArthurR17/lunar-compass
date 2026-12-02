/** Some hosts serve the .gz as Content-Encoding, so fetch may already have decoded the body. */
export async function decodeGlobalLunarHeights(bytes: ArrayBuffer, count: number): Promise<Int16Array> {
  let data = bytes;
  if (bytes.byteLength !== count * 2) {
    const header = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
    if (header[0] !== 0x1f || header[1] !== 0x8b) throw new Error('Incomplete global elevation data');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    data = await new Response(stream).arrayBuffer();
  }
  if (data.byteLength !== count * 2) throw new Error('Incomplete global elevation data');
  return new Int16Array(data);
}
