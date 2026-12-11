/**
 * Temas do explorador interno (GERADO por scripts/palette-check.mjs; não editar à mão).
 * NÃO importar daqui no código de produção: só `src/dev/themeExplorer.ts` e `src/theme/applyTheme.ts`.
 * O tema 01 vive em `:root` (main.css); os temas 02-10 vivem em `themes.css`.
 */
export interface Theme {
  id: string;
  name: string;
  scheme: 'dark' | 'light';
  /** 60% base, 30% secundária, 10% acento (cor ou gradiente CSS), para o painel */
  swatches: [string, string, string];
  /** cor da barra do navegador (= 60%) */
  themeColor: string;
}

export const THEMES: Theme[] = [
  { id: '01', name: '01 Dark Dominant', scheme: 'dark', swatches: ['#351324', '#F7DCE5', 'linear-gradient(90deg, #F04D4D, #E6007E)'], themeColor: '#351324' },
  { id: '02', name: '02 Light Dominant', scheme: 'light', swatches: ['#FBE8EC', '#7B234D', 'linear-gradient(90deg, #F04D4D, #E6007E)'], themeColor: '#FBE8EC' },
  { id: '03', name: '03 Coral Creative', scheme: 'light', swatches: ['#FCE1D9', '#D63F49', '#E6007E'], themeColor: '#FCE1D9' },
  { id: '04', name: '04 Magenta Creative', scheme: 'light', swatches: ['#F6DCE9', '#A51B60', '#F04D4D'], themeColor: '#F6DCE9' },
  { id: '05', name: '05 Berry Contrast', scheme: 'dark', swatches: ['#42152F', '#E9A9BF', 'linear-gradient(90deg, #F04D4D, #E6007E)'], themeColor: '#42152F' },
  { id: '06', name: '06 Soft Gradient', scheme: 'light', swatches: ['#F8E4EA', '#EBA0A0', '#E6007E'], themeColor: '#F8E4EA' },
  { id: '07', name: '07 Midnight Berry', scheme: 'dark', swatches: ['#2B1223', '#5B2443', 'linear-gradient(90deg, #F04D4D, #E6007E)'], themeColor: '#2B1223' },
  { id: '08', name: '08 Dark Coral', scheme: 'dark', swatches: ['#32171B', '#71333A', 'linear-gradient(90deg, #F04D4D, #E6007E)'], themeColor: '#32171B' },
  { id: '09', name: '09 Plum Nocturne', scheme: 'dark', swatches: ['#24111F', '#69234D', 'linear-gradient(90deg, #F04D4D, #E6007E)'], themeColor: '#24111F' },
  { id: '10', name: '10 Ruby Shadow', scheme: 'dark', swatches: ['#35151D', '#843A4D', 'linear-gradient(90deg, #F04D4D, #E6007E)'], themeColor: '#35151D' },
];

export const DEFAULT_THEME = THEMES[0];
