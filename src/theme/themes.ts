/**
 * Temas do explorador interno. NÃO importar daqui no código de produção:
 * só `src/dev/themeExplorer.ts` (carregado por import dinâmico, apenas em dev/preview)
 * e `src/theme/applyTheme.ts` usam este arquivo. O tema de produção vive em main.css (valores padrão)
 * e em DEFAULT_SCENE (src/three/lighting.ts).
 */
import { DEFAULT_SCENE, type SceneTheme } from '../three/lighting';

export interface ThemeTokens {
  base: string;
  surface: string;
  accent: string;
  accent2: string;
  text: string;
  /** texto sobre botões de destaque (≥ 4.5:1) */
  onAccent: string;
  /** cor do destaque quando usado como texto (≥ 4.5:1 sobre a base) */
  accentText?: string;
  /** % de --c-text na mistura que gera --c-muted */
  mutedPct?: string;
  /** fundo de painéis (details) */
  panel?: string;
  scheme: 'dark' | 'light';
}

export interface Theme {
  id: string;
  name: string;
  tokens: ThemeTokens;
  scene: SceneTheme;
}

export const THEMES: Theme[] = [
  {
    id: '01',
    name: '01 Creatix Original',
    tokens: { base: '#1F2937', surface: '#3A4557', accent: '#F4614A', accent2: '#E91E8C', text: '#F3F4F6', onAccent: '#1F2937', scheme: 'dark' },
    scene: DEFAULT_SCENE,
  },
  {
    id: '02',
    name: '02 Obsidiana',
    tokens: { base: '#111318', surface: '#252B36', accent: '#F4614A', accent2: '#E91E8C', text: '#F3F4F6', onAccent: '#111318', scheme: 'dark' },
    scene: { ...DEFAULT_SCENE, clear: '#111318', keyInt: 1.1, rimInt: 1.0, fillColor: '#7C8AB8', fillInt: 0.35, ambient: 0.26 },
  },
  {
    id: '03',
    name: '03 Deep Plum',
    tokens: {
      base: '#211827',
      surface: '#38283B',
      accent: '#E91E8C',
      accent2: '#F4614A',
      text: '#F3F4F6',
      onAccent: '#0D0A12',
      accentText: '#FF6FB0',
      scheme: 'dark',
    },
    scene: { ...DEFAULT_SCENE, clear: '#211827', fillColor: '#B07AD0', fillInt: 0.45, rimColor: '#FFD9EC' },
  },
  {
    id: '04',
    name: '04 Light Contrast',
    tokens: {
      base: '#F3F4F6',
      surface: '#1F2937',
      accent: '#F4614A',
      accent2: '#E91E8C',
      text: '#1F2937',
      onAccent: '#1F2937',
      accentText: 'color-mix(in oklab, #F4614A 72%, black)',
      mutedPct: '74%',
      panel: 'color-mix(in oklab, #1F2937 6%, transparent)',
      scheme: 'light',
    },
    scene: {
      clear: '#F3F4F6',
      keyColor: '#FFFFFF',
      keyInt: 0.95,
      rimColor: '#6B4B55',
      rimInt: 0.4,
      fillColor: '#9AA6C0',
      fillInt: 0.3,
      ambient: 0.42,
      particleBlend: 'normal',
      particleGain: 0.95,
    },
  },
];

export const DEFAULT_THEME = THEMES[0];
