/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'true' habilita o explorador de temas (uso interno). Nunca definir em Produção. */
  readonly VITE_THEME_EXPLORER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
