/// <reference types="vite/client" />

declare module "*.glb?packed" {
  const asset: import("./model-transport").ModelTransport;
  export default asset;
}

declare module "*?module-url" {
  const url: string;
  export default url;
}
