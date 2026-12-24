declare module "*.svg" {
  const source: string;
  export default source;
}

declare module "*.png" {
  const source: string;
  export default source;
}

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
