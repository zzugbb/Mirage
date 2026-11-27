export type ModelTransport = {
  url: string;
  rawUrl: string;
  encoding: "gzip" | "identity";
  byteLength: number;
};

async function unpackModel(
  body: ReadableStream<Uint8Array<ArrayBuffer>>,
  decoder: DecompressionStream,
  byteLength: number,
  signal: AbortSignal,
) {
  const reader = body.getReader();
  const header = new Uint8Array(2);
  let prefixLength = 0;
  let tail = new Uint8Array();
  try {
    while (prefixLength < header.length) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) throw Error("模型传输内容不完整");
      const count = Math.min(header.length - prefixLength, value.length);
      header.set(value.subarray(0, count), prefixLength);
      prefixLength += count;
      tail = value.subarray(count);
    }

    // 接回探测字节。静态服务按 Content-Encoding 解包时，响应已是 GLB。
    const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) {
        controller.enqueue(header);
        if (tail.length) controller.enqueue(tail);
      },
      async pull(controller) {
        const { value, done } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel: (reason) => reader.cancel(reason),
    });
    const output = (
      header[0] === 0x1f && header[1] === 0x8b
        ? source.pipeThrough(decoder, { signal })
        : source
    ).getReader();
    const data = new Uint8Array(byteLength);
    let offset = 0;
    try {
      while (true) {
        signal.throwIfAborted();
        const { value, done } = await output.read();
        if (done) break;
        if (offset + value.byteLength > byteLength)
          throw Error("模型传输内容不完整");
        data.set(value, offset);
        offset += value.byteLength;
      }
    } finally {
      await output.cancel().catch(() => {});
      output.releaseLock();
    }
    if (offset !== byteLength) throw Error("模型传输内容不完整");
    return data.buffer;
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

/** 不支持原生解包时直接请求原始资产；损坏或中止仍沿用明确的失败/重试路径。 */
export async function fetchModelBytes(
  asset: ModelTransport,
  signal: AbortSignal,
) {
  let decoder: DecompressionStream | null = null;
  if (asset.encoding === "gzip" && typeof DecompressionStream !== "undefined") {
    try {
      decoder = new DecompressionStream("gzip");
    } catch {
      /* 使用原始模型兼容回退。 */
    }
  }
  const response = await fetch(decoder ? asset.url : asset.rawUrl, { signal });
  if (!response.ok) throw Error("模型请求失败");
  signal.throwIfAborted();
  const data =
    decoder && response.body
      ? await unpackModel(response.body, decoder, asset.byteLength, signal)
      : await response.arrayBuffer();
  const magic = () =>
    data.byteLength >= 12 ? new DataView(data).getUint32(0, true) : 0;
  signal.throwIfAborted();
  if (
    data.byteLength !== asset.byteLength ||
    magic() !== 0x46546c67 ||
    new DataView(data).getUint32(4, true) !== 2 ||
    new DataView(data).getUint32(8, true) !== data.byteLength
  )
    throw Error("模型传输内容不完整");
  return {
    data,
    baseUrl: new URL(
      ".",
      response.url ||
        new URL(asset.rawUrl, globalThis.location?.href ?? "http://localhost/")
          .href,
    ).href,
  };
}
