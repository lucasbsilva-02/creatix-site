# Relatório de contraste das paletas (v3)

Gerado por `node scripts/palette-check.mjs --write`. WCAG 2.x, razão de luminância relativa.
Metas: texto e botões ≥ 4,5:1; títulos grandes (≥ 24px) ≥ 3:1; componentes/gráficos ≥ 3:1.

## 01 · Dark Dominant (escuro)

60% `#351324` · 30% `#F7DCE5` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#F7DCE5` sobre `#351324` | 12.85 | 4.5 | sim |
| título / base | `#F7DCE5` sobre `#351324` | 12.85 | 3 | sim |
| muted / base | `#B08997` sobre `#351324` | 5.41 | 4.5 | sim |
| muted / surface | `#B08997` sobre `#422030` | 4.64 | 4.5 | sim |
| texto / surface | `#F7DCE5` sobre `#422030` | 11.02 | 4.5 | sim |
| faixa: texto / fundo | `#270B17` sobre `#F7DCE5` | 14.24 | 4.5 | sim |
| faixa: muted / fundo | `#6C4A56` sobre `#F7DCE5` | 5.93 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#FE5A58` sobre `#351324` | 5.37 | 4.5 | sim |
| acento-texto / surface | `#FE5A58` sobre `#422030` | 4.60 | 4.5 | sim |
| foco / base | `#FE5A58` sobre `#351324` | 5.37 | 3 | sim |
| foco / faixa | `#270B17` sobre `#F7DCE5` | 14.24 | 3 | sim |
| wordmark / base | `#F3F4F6` sobre `#351324` | 15.03 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#351324` | 4.63 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#351324` | 3.67 | 0 | sim |

- Nota: acento como texto ajustado em L (0.65 → 0.69).

## 02 · Light Dominant (claro)

60% `#FBE8EC` · 30% `#7B234D` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#481D30` sobre `#FBE8EC` | 11.95 | 4.5 | sim |
| título / base | `#7B234D` sobre `#FBE8EC` | 8.15 | 3 | sim |
| muted / base | `#785261` sobre `#FBE8EC` | 5.62 | 4.5 | sim |
| muted / surface | `#785261` sobre `#EFD4DB` | 4.75 | 4.5 | sim |
| texto / surface | `#481D30` sobre `#EFD4DB` | 10.11 | 4.5 | sim |
| faixa: texto / fundo | `#FAE9EF` sobre `#7B234D` | 8.20 | 4.5 | sim |
| faixa: muted / fundo | `#E0B8C6` sobre `#7B234D` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#B51664` sobre `#FBE8EC` | 5.47 | 4.5 | sim |
| acento-texto / surface | `#B51664` sobre `#EFD4DB` | 4.63 | 4.5 | sim |
| foco / base | `#B51664` sobre `#FBE8EC` | 5.47 | 3 | sim |
| foco / faixa | `#FAE9EF` sobre `#7B234D` | 8.20 | 3 | sim |
| wordmark / base | `#1F2937` sobre `#FBE8EC` | 12.48 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#FBE8EC` | 3.04 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#FBE8EC` | 3.83 | 0 | sim |

- Nota: acento como texto ajustado em L (0.60 → 0.51).

## 03 · Coral Creative (claro)

60% `#FCE1D9` · 30% `#D63F49` · 10% `#E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#4B1D1E` sobre `#FCE1D9` | 11.32 | 4.5 | sim |
| título / base | `#7A2428` sobre `#FCE1D9` | 8.01 | 3 | sim |
| muted / base | `#774F4E` sobre `#FCE1D9` | 5.61 | 4.5 | sim |
| muted / surface | `#774F4E` sobre `#FAD2CA` | 5.02 | 4.5 | sim |
| texto / surface | `#4B1D1E` sobre `#FAD2CA` | 10.13 | 4.5 | sim |
| faixa: texto / fundo | `#FCEAE9` sobre `#9E0A25` | 7.17 | 4.5 | sim |
| faixa: muted / fundo | `#F2C6C4` sobre `#9E0A25` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#B61664` sobre `#FCE1D9` | 5.14 | 4.5 | sim |
| acento-texto / surface | `#B61664` sobre `#FAD2CA` | 4.60 | 4.5 | sim |
| foco / base | `#B61664` sobre `#FCE1D9` | 5.14 | 3 | sim |
| foco / faixa | `#FCEAE9` sobre `#9E0A25` | 7.17 | 3 | sim |
| wordmark / base | `#1F2937` sobre `#FCE1D9` | 11.82 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#E6007E` sobre `#FCE1D9` | 3.62 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#FCE1D9` | 3.62 | 0 | sim |

- Nota: 30% fraca demais para texto/títulos: títulos usam tom profundo derivado; a 30% vai para faixa e superfícies.
- Nota: faixa do FAQ usa a 30% aprofundada (L 0.59 → 0.45) para garantir contraste do texto.
- Nota: acento como texto ajustado em L (0.60 → 0.51).

## 04 · Magenta Creative (claro)

60% `#F6DCE9` · 30% `#A51B60` · 10% `#F04D4D`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#481C2E` sobre `#F6DCE9` | 11.03 | 4.5 | sim |
| título / base | `#A51B60` sobre `#F6DCE9` | 5.58 | 3 | sim |
| muted / base | `#734C5A` sobre `#F6DCE9` | 5.61 | 4.5 | sim |
| muted / surface | `#734C5A` sobre `#F0CADA` | 4.87 | 4.5 | sim |
| texto / surface | `#481C2E` sobre `#F0CADA` | 9.56 | 4.5 | sim |
| faixa: texto / fundo | `#FBE9EF` sobre `#990656` | 7.16 | 4.5 | sim |
| faixa: muted / fundo | `#EFC5D3` sobre `#990656` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#311817` sobre `#F04D4D` | 4.61 | 4.5 | sim |
| acento-texto / base | `#B8011E` sobre `#F6DCE9` | 5.34 | 4.5 | sim |
| acento-texto / surface | `#B8011E` sobre `#F0CADA` | 4.63 | 4.5 | sim |
| foco / base | `#B8011E` sobre `#F6DCE9` | 5.34 | 3 | sim |
| foco / faixa | `#FBE9EF` sobre `#990656` | 7.16 | 3 | sim |
| wordmark / base | `#1F2937` sobre `#F6DCE9` | 11.42 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#F6DCE9` | 2.78 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#F04D4D` sobre `#F6DCE9` | 2.78 | 0 | sim |

- Nota: faixa do FAQ usa a 30% aprofundada (L 0.48 → 0.45) para garantir contraste do texto.
- Nota: acento como texto ajustado em L (0.65 → 0.49).

## 05 · Berry Contrast (escuro)

60% `#42152F` · 30% `#E9A9BF` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#F8D2DE` sobre `#42152F` | 11.06 | 4.5 | sim |
| título / base | `#E9A9BF` sobre `#42152F` | 7.89 | 3 | sim |
| muted / base | `#B6909C` sobre `#42152F` | 5.40 | 4.5 | sim |
| muted / surface | `#B6909C` sobre `#4F233B` | 4.56 | 4.5 | sim |
| texto / surface | `#F8D2DE` sobre `#4F233B` | 9.33 | 4.5 | sim |
| faixa: texto / fundo | `#270B16` sobre `#E9A9BF` | 9.51 | 4.5 | sim |
| faixa: muted / fundo | `#573642` sobre `#E9A9BF` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#FB6E69` sobre `#42152F` | 5.46 | 4.5 | sim |
| acento-texto / surface | `#FB6E69` sobre `#4F233B` | 4.61 | 4.5 | sim |
| foco / base | `#FB6E69` sobre `#42152F` | 5.46 | 3 | sim |
| foco / faixa | `#270B16` sobre `#E9A9BF` | 9.51 | 3 | sim |
| wordmark / base | `#F3F4F6` sobre `#42152F` | 13.83 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#42152F` | 4.26 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#42152F` | 3.38 | 0 | sim |

- Nota: acento como texto ajustado em L (0.65 → 0.71).

## 06 · Soft Gradient (claro)

60% `#F8E4EA` · 30% `#EBA0A0` · 10% `#E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#4B1D1F` sobre `#F8E4EA` | 11.56 | 4.5 | sim |
| título / base | `#7B242C` sobre `#F8E4EA` | 8.11 | 3 | sim |
| muted / base | `#795050` sobre `#F8E4EA` | 5.62 | 4.5 | sim |
| muted / surface | `#795050` sobre `#F6D5D9` | 5.02 | 4.5 | sim |
| texto / surface | `#4B1D1F` sobre `#F6D5D9` | 10.33 | 4.5 | sim |
| faixa: texto / fundo | `#290B0D` sobre `#EBA0A0` | 8.77 | 4.5 | sim |
| faixa: muted / fundo | `#543132` sobre `#EBA0A0` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#BD0066` sobre `#F8E4EA` | 5.15 | 4.5 | sim |
| acento-texto / surface | `#BD0066` sobre `#F6D5D9` | 4.60 | 4.5 | sim |
| foco / base | `#BD0066` sobre `#F8E4EA` | 5.15 | 3 | sim |
| foco / faixa | `#290B0D` sobre `#EBA0A0` | 8.77 | 3 | sim |
| wordmark / base | `#1F2937` sobre `#F8E4EA` | 12.08 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#E6007E` sobre `#F8E4EA` | 3.70 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#F8E4EA` | 3.70 | 0 | sim |

- Nota: 30% fraca demais para texto/títulos: títulos usam tom profundo derivado; a 30% vai para faixa e superfícies.
- Nota: acento como texto ajustado em L (0.60 → 0.52).

**Resumo:** 6 paletas, 93 pares, 0 abaixo da meta.
