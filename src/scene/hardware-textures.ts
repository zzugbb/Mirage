import * as THREE from "three";

const frameBudget = 7;
const pixelsPerUpload = 2 * 1024 * 1024;

export function nextHardwareFrame(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const frame = requestAnimationFrame(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    });
    function abort() {
      cancelAnimationFrame(frame);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

/** 在切换到精模之前分帧上传贴图，避免一个渲染帧承担整机的首次上传。 */
export async function prepareHardwareTextures(
  renderer: THREE.WebGLRenderer,
  model: THREE.Object3D,
  signal: AbortSignal,
  shadersReady?: () => boolean,
) {
  const textures = new Set<THREE.Texture>();
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material)
      ? object.material
      : [object.material])
      for (const value of Object.values(material))
        if (value instanceof THREE.Texture) textures.add(value);
  });
  let started = performance.now();
  const yieldFrame = async () => {
    signal.throwIfAborted();
    if (renderer.getContext().isContextLost()) throw Error("图形场景正在恢复");
    if (performance.now() - started < frameBudget) return;
    await nextHardwareFrame(signal);
    started = performance.now();
  };
  const tile = new THREE.Texture();
  const region = new THREE.Box2();
  const offset = new THREE.Vector2();
  for (const texture of textures) {
    await yieldFrame();
    const image: unknown = texture.image;
    if (
      typeof ImageBitmap === "undefined" ||
      !(image instanceof ImageBitmap) ||
      image.width * image.height <= pixelsPerUpload ||
      image.width > renderer.capabilities.maxTextureSize ||
      image.height > renderer.capabilities.maxTextureSize ||
      texture.flipY ||
      texture.mipmaps.length
    ) {
      renderer.initTexture(texture);
      continue;
    }
    const { generateMipmaps } = texture;
    const rowsPerUpload = Math.floor(pixelsPerUpload / image.width);
    // 保留原像素与采样参数，先分配整图，再逐段复制，最后一次生成 mipmap。
    texture.source.dataReady = false;
    try {
      renderer.initTexture(texture);
    } finally {
      texture.source.dataReady = true;
    }
    tile.image = image;
    try {
      for (let y = 0; y < image.height; y += rowsPerUpload) {
        await yieldFrame();
        const end = Math.min(image.height, y + rowsPerUpload);
        region.min.set(0, y);
        region.max.set(image.width, end);
        texture.generateMipmaps = generateMipmaps && end === image.height;
        renderer.copyTextureToTexture(tile, texture, region, offset.set(0, y));
      }
    } finally {
      texture.generateMipmaps = generateMipmaps;
      tile.image = null;
    }
  }
  while (shadersReady && !shadersReady()) {
    await nextHardwareFrame(signal);
    if (renderer.getContext().isContextLost()) throw Error("图形场景正在恢复");
  }
}
