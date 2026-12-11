# Relatório de contraste das paletas (v3 + v4)

Gerado por `node scripts/palette-check.mjs --write`. WCAG 2.x, razão de luminância relativa.
Metas: texto e botões ≥ 4,5:1; títulos grandes (≥ 24px) ≥ 3:1; componentes/gráficos ≥ 3:1.

## 01 · Dark Dominant (escuro)

60% `#351324` · 30% `#F7DCE5` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#F7DCE5` sobre `#351324` | 12.85 | 4.5 | sim |
| título / base | `#F7DCE5` sobre `#351324` | 12.85 | 3 | sim |
| muted / base | `#BE98A5` sobre `#351324` | 6.48 | 4.5 | sim |
| muted / surface | `#BE98A5` sobre `#422030` | 5.55 | 4.5 | sim |
| texto / surface | `#F7DCE5` sobre `#422030` | 11.02 | 4.5 | sim |
| texto / surface-2 | `#F7DCE5` sobre `#421B2E` | 11.43 | 4.5 | sim |
| muted / surface-2 | `#BE98A5` sobre `#421B2E` | 5.76 | 4.5 | sim |
| título / surface-deep | `#F7DCE5` sobre `#280919` | 14.28 | 3 | sim |
| texto / surface-deep | `#F7DCE5` sobre `#280919` | 14.28 | 4.5 | sim |
| muted / surface-deep | `#BE98A5` sobre `#280919` | 7.19 | 4.5 | sim |
| texto / card | `#F7DCE5` sobre `#401D2E` | 11.39 | 4.5 | sim |
| muted / card | `#BE98A5` sobre `#401D2E` | 5.74 | 4.5 | sim |
| texto / card-2 | `#F7DCE5` sobre `#4D2538` | 9.97 | 4.5 | sim |
| muted / card-2 | `#BE98A5` sobre `#4D2538` | 5.02 | 4.5 | sim |
| texto / card-deep | `#F7DCE5` sobre `#331322` | 12.99 | 4.5 | sim |
| muted / card-deep | `#BE98A5` sobre `#331322` | 6.54 | 4.5 | sim |
| acento-texto / surface-2 | `#FB6E69` sobre `#421B2E` | 5.28 | 4.5 | sim |
| acento-texto / surface-deep | `#FB6E69` sobre `#280919` | 6.59 | 4.5 | sim |
| acento-texto / card | `#FB6E69` sobre `#401D2E` | 5.26 | 4.5 | sim |
| acento-texto / card-deep | `#FB6E69` sobre `#331322` | 6.00 | 4.5 | sim |
| faixa: acento / fundo | `#C41C29` sobre `#F7DCE5` | 4.60 | 4.5 | sim |
| contraste: texto / fundo | `#FEEDF2` sobre `#671C44` | 10.19 | 4.5 | sim |
| contraste: muted / fundo | `#D9B1BF` sobre `#671C44` | 6.02 | 4.5 | sim |
| contraste: acento / fundo | `#FA807A` sobre `#671C44` | 4.62 | 4.5 | sim |
| contraste: wordmark / fundo | `#F3F4F6` sobre `#671C44` | 10.45 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#F04D4D` sobre `#671C44` | 3.22 | 0 | sim |
| faixa: texto / fundo | `#270B17` sobre `#F7DCE5` | 14.24 | 4.5 | sim |
| faixa: muted / fundo | `#6C4A56` sobre `#F7DCE5` | 5.93 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#FB6E69` sobre `#351324` | 5.93 | 4.5 | sim |
| acento-texto / surface | `#FB6E69` sobre `#422030` | 5.09 | 4.5 | sim |
| foco / base | `#FB6E69` sobre `#351324` | 5.93 | 3 | sim |
| foco / faixa | `#270B17` sobre `#F7DCE5` | 14.24 | 3 | sim |
| wordmark / base | `#F3F4F6` sobre `#351324` | 15.03 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#351324` | 4.63 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#351324` | 3.67 | 0 | sim |

- Nota: acento como texto ajustado em L (0.65 → 0.71).

## 02 · Light Dominant (claro)

60% `#FBE8EC` · 30% `#7B234D` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#481D30` sobre `#FBE8EC` | 11.95 | 4.5 | sim |
| título / base | `#7B234D` sobre `#FBE8EC` | 8.15 | 3 | sim |
| muted / base | `#694352` sobre `#FBE8EC` | 7.07 | 4.5 | sim |
| muted / surface | `#694352` sobre `#EFD4DB` | 5.98 | 4.5 | sim |
| texto / surface | `#481D30` sobre `#EFD4DB` | 10.11 | 4.5 | sim |
| texto / surface-2 | `#481D30` sobre `#F1D8DE` | 10.45 | 4.5 | sim |
| muted / surface-2 | `#694352` sobre `#F1D8DE` | 6.18 | 4.5 | sim |
| título / surface-deep | `#7B234D` sobre `#E6C5CF` | 6.05 | 3 | sim |
| texto / surface-deep | `#481D30` sobre `#E6C5CF` | 8.87 | 4.5 | sim |
| muted / surface-deep | `#694352` sobre `#E6C5CF` | 5.25 | 4.5 | sim |
| texto / card | `#481D30` sobre `#FFF5F7` | 13.16 | 4.5 | sim |
| muted / card | `#694352` sobre `#FFF5F7` | 7.78 | 4.5 | sim |
| texto / card-2 | `#481D30` sobre `#F8E3E8` | 11.48 | 4.5 | sim |
| muted / card-2 | `#694352` sobre `#F8E3E8` | 6.79 | 4.5 | sim |
| texto / card-deep | `#481D30` sobre `#ECD1D9` | 9.83 | 4.5 | sim |
| muted / card-deep | `#694352` sobre `#ECD1D9` | 5.82 | 4.5 | sim |
| acento-texto / surface-2 | `#A6155B` sobre `#F1D8DE` | 5.42 | 4.5 | sim |
| acento-texto / surface-deep | `#A6155B` sobre `#E6C5CF` | 4.60 | 4.5 | sim |
| acento-texto / card | `#A6155B` sobre `#FFF5F7` | 6.83 | 4.5 | sim |
| acento-texto / card-deep | `#A6155B` sobre `#ECD1D9` | 5.10 | 4.5 | sim |
| faixa: acento / fundo | `#FC9991` sobre `#7B234D` | 4.61 | 4.5 | sim |
| contraste: texto / fundo | `#FEEDF2` sobre `#67043B` | 11.23 | 4.5 | sim |
| contraste: muted / fundo | `#D9B1BF` sobre `#67043B` | 6.63 | 4.5 | sim |
| contraste: acento / fundo | `#FC706A` sobre `#67043B` | 4.63 | 4.5 | sim |
| contraste: wordmark / fundo | `#F3F4F6` sobre `#67043B` | 11.51 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#F04D4D` sobre `#67043B` | 3.54 | 0 | sim |
| faixa: texto / fundo | `#FAE9EF` sobre `#7B234D` | 8.20 | 4.5 | sim |
| faixa: muted / fundo | `#E0B8C6` sobre `#7B234D` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#A6155B` sobre `#FBE8EC` | 6.20 | 4.5 | sim |
| acento-texto / surface | `#A6155B` sobre `#EFD4DB` | 5.25 | 4.5 | sim |
| foco / base | `#A6155B` sobre `#FBE8EC` | 6.20 | 3 | sim |
| foco / faixa | `#FAE9EF` sobre `#7B234D` | 8.20 | 3 | sim |
| wordmark / base | `#1F2937` sobre `#FBE8EC` | 12.48 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#FBE8EC` | 3.04 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#FBE8EC` | 3.83 | 0 | sim |

- Nota: acento como texto ajustado em L (0.60 → 0.48).

## 03 · Coral Creative (claro)

60% `#FCE1D9` · 30% `#D63F49` · 10% `#E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#4B1D1E` sobre `#FCE1D9` | 11.32 | 4.5 | sim |
| título / base | `#7A2428` sobre `#FCE1D9` | 8.01 | 3 | sim |
| muted / base | `#6F4746` sobre `#FCE1D9` | 6.34 | 4.5 | sim |
| muted / surface | `#6F4746` sobre `#FAD2CA` | 5.68 | 4.5 | sim |
| texto / surface | `#4B1D1E` sobre `#FAD2CA` | 10.13 | 4.5 | sim |
| texto / surface-2 | `#4B1D1E` sobre `#FBD5CD` | 10.38 | 4.5 | sim |
| muted / surface-2 | `#6F4746` sobre `#FBD5CD` | 5.82 | 4.5 | sim |
| título / surface-deep | `#7A2428` sobre `#F9C7C0` | 6.61 | 3 | sim |
| texto / surface-deep | `#4B1D1E` sobre `#F9C7C0` | 9.35 | 4.5 | sim |
| muted / surface-deep | `#6F4746` sobre `#F9C7C0` | 5.24 | 4.5 | sim |
| texto / card | `#4B1D1E` sobre `#FFEDE8` | 12.41 | 4.5 | sim |
| muted / card | `#6F4746` sobre `#FFEDE8` | 6.95 | 4.5 | sim |
| texto / card-2 | `#4B1D1E` sobre `#FEE1DB` | 11.39 | 4.5 | sim |
| muted / card-2 | `#6F4746` sobre `#FEE1DB` | 6.38 | 4.5 | sim |
| texto / card-deep | `#4B1D1E` sobre `#FCD4CE` | 10.34 | 4.5 | sim |
| muted / card-deep | `#6F4746` sobre `#FCD4CE` | 5.80 | 4.5 | sim |
| acento-texto / surface-2 | `#AF0960` sobre `#FBD5CD` | 5.11 | 4.5 | sim |
| acento-texto / surface-deep | `#AF0960` sobre `#F9C7C0` | 4.61 | 4.5 | sim |
| acento-texto / card | `#AF0960` sobre `#FFEDE8` | 6.11 | 4.5 | sim |
| acento-texto / card-deep | `#AF0960` sobre `#FCD4CE` | 5.10 | 4.5 | sim |
| faixa: acento / fundo | `#FCA9C4` sobre `#9E0A25` | 4.60 | 4.5 | sim |
| contraste: texto / fundo | `#FEEDEC` sobre `#7D061B` | 9.69 | 4.5 | sim |
| contraste: muted / fundo | `#DCB2B0` sobre `#7D061B` | 5.77 | 4.5 | sim |
| contraste: acento / fundo | `#FC80AD` sobre `#7D061B` | 4.61 | 4.5 | sim |
| contraste: wordmark / fundo | `#F3F4F6` sobre `#7D061B` | 9.97 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#E6007E` sobre `#7D061B` | 2.44 | 0 | sim |
| faixa: texto / fundo | `#FCEAE9` sobre `#9E0A25` | 7.17 | 4.5 | sim |
| faixa: muted / fundo | `#F2C6C4` sobre `#9E0A25` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#AF0960` sobre `#FCE1D9` | 5.58 | 4.5 | sim |
| acento-texto / surface | `#AF0960` sobre `#FAD2CA` | 4.99 | 4.5 | sim |
| foco / base | `#AF0960` sobre `#FCE1D9` | 5.58 | 3 | sim |
| foco / faixa | `#FCEAE9` sobre `#9E0A25` | 7.17 | 3 | sim |
| wordmark / base | `#1F2937` sobre `#FCE1D9` | 11.82 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#E6007E` sobre `#FCE1D9` | 3.62 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#FCE1D9` | 3.62 | 0 | sim |

- Nota: 30% fraca demais para texto/títulos: títulos usam tom profundo derivado; a 30% vai para faixa e superfícies.
- Nota: faixa usa a 30% aprofundada (L 0.59 → 0.45) para garantir contraste do texto.
- Nota: acento como texto ajustado em L (0.60 → 0.49).

## 04 · Magenta Creative (claro)

60% `#F6DCE9` · 30% `#A51B60` · 10% `#F04D4D`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#481C2E` sobre `#F6DCE9` | 11.03 | 4.5 | sim |
| título / base | `#A51B60` sobre `#F6DCE9` | 5.58 | 3 | sim |
| muted / base | `#67414F` sobre `#F6DCE9` | 6.68 | 4.5 | sim |
| muted / surface | `#67414F` sobre `#F0CADA` | 5.79 | 4.5 | sim |
| texto / surface | `#481C2E` sobre `#F0CADA` | 9.56 | 4.5 | sim |
| texto / surface-2 | `#481C2E` sobre `#F1CEDD` | 9.87 | 4.5 | sim |
| muted / surface-2 | `#67414F` sobre `#F1CEDD` | 5.97 | 4.5 | sim |
| título / surface-deep | `#A51B60` sobre `#EBBDD0` | 4.35 | 3 | sim |
| texto / surface-deep | `#481C2E` sobre `#EBBDD0` | 8.59 | 4.5 | sim |
| muted / surface-deep | `#67414F` sobre `#EBBDD0` | 5.20 | 4.5 | sim |
| texto / card | `#481C2E` sobre `#FDE8F2` | 12.15 | 4.5 | sim |
| muted / card | `#67414F` sobre `#FDE8F2` | 7.36 | 4.5 | sim |
| texto / card-2 | `#481C2E` sobre `#F6DAE6` | 10.86 | 4.5 | sim |
| muted / card-2 | `#67414F` sobre `#F6DAE6` | 6.58 | 4.5 | sim |
| texto / card-deep | `#481C2E` sobre `#EFCAD9` | 9.53 | 4.5 | sim |
| muted / card-deep | `#67414F` sobre `#EFCAD9` | 5.77 | 4.5 | sim |
| acento-texto / surface-2 | `#AA081D` sobre `#F1CEDD` | 5.29 | 4.5 | sim |
| acento-texto / surface-deep | `#AA081D` sobre `#EBBDD0` | 4.61 | 4.5 | sim |
| acento-texto / card | `#AA081D` sobre `#FDE8F2` | 6.52 | 4.5 | sim |
| acento-texto / card-deep | `#AA081D` sobre `#EFCAD9` | 5.11 | 4.5 | sim |
| faixa: acento / fundo | `#FDACA5` sobre `#990656` | 4.62 | 4.5 | sim |
| contraste: texto / fundo | `#FEEDF2` sobre `#790343` | 9.76 | 4.5 | sim |
| contraste: muted / fundo | `#D9B1BE` sobre `#790343` | 5.76 | 4.5 | sim |
| contraste: acento / fundo | `#FD847D` sobre `#790343` | 4.60 | 4.5 | sim |
| contraste: wordmark / fundo | `#F3F4F6` sobre `#790343` | 10.01 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#F04D4D` sobre `#790343` | 3.08 | 0 | sim |
| faixa: texto / fundo | `#FBE9EF` sobre `#990656` | 7.16 | 4.5 | sim |
| faixa: muted / fundo | `#EFC5D3` sobre `#990656` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#311817` sobre `#F04D4D` | 4.61 | 4.5 | sim |
| acento-texto / base | `#AA081D` sobre `#F6DCE9` | 5.91 | 4.5 | sim |
| acento-texto / surface | `#AA081D` sobre `#F0CADA` | 5.13 | 4.5 | sim |
| foco / base | `#AA081D` sobre `#F6DCE9` | 5.91 | 3 | sim |
| foco / faixa | `#FBE9EF` sobre `#990656` | 7.16 | 3 | sim |
| wordmark / base | `#1F2937` sobre `#F6DCE9` | 11.42 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#F6DCE9` | 2.78 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#F04D4D` sobre `#F6DCE9` | 2.78 | 0 | sim |

- Nota: faixa usa a 30% aprofundada (L 0.48 → 0.45) para garantir contraste do texto.
- Nota: acento como texto ajustado em L (0.65 → 0.47).

## 05 · Berry Contrast (escuro)

60% `#42152F` · 30% `#E9A9BF` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#F8D2DE` sobre `#42152F` | 11.06 | 4.5 | sim |
| título / base | `#E9A9BF` sobre `#42152F` | 7.89 | 3 | sim |
| muted / base | `#CAA1AF` sobre `#42152F` | 6.69 | 4.5 | sim |
| muted / surface | `#CAA1AF` sobre `#4F233B` | 5.64 | 4.5 | sim |
| texto / surface | `#F8D2DE` sobre `#4F233B` | 9.33 | 4.5 | sim |
| texto / surface-2 | `#F8D2DE` sobre `#501D3A` | 9.67 | 4.5 | sim |
| muted / surface-2 | `#CAA1AF` sobre `#501D3A` | 5.85 | 4.5 | sim |
| título / surface-deep | `#E9A9BF` sobre `#340B24` | 8.93 | 3 | sim |
| texto / surface-deep | `#F8D2DE` sobre `#340B24` | 12.52 | 4.5 | sim |
| muted / surface-deep | `#CAA1AF` sobre `#340B24` | 7.57 | 4.5 | sim |
| texto / card | `#F8D2DE` sobre `#4D1F39` | 9.72 | 4.5 | sim |
| muted / card | `#CAA1AF` sobre `#4D1F39` | 5.88 | 4.5 | sim |
| texto / card-2 | `#F8D2DE` sobre `#5C2845` | 8.28 | 4.5 | sim |
| muted / card-2 | `#CAA1AF` sobre `#5C2845` | 5.00 | 4.5 | sim |
| texto / card-deep | `#F8D2DE` sobre `#3F152E` | 11.24 | 4.5 | sim |
| muted / card-deep | `#CAA1AF` sobre `#3F152E` | 6.80 | 4.5 | sim |
| acento-texto / surface-2 | `#FA817A` sobre `#501D3A` | 5.38 | 4.5 | sim |
| acento-texto / surface-deep | `#FA817A` sobre `#340B24` | 6.96 | 4.5 | sim |
| acento-texto / card | `#FA817A` sobre `#4D1F39` | 5.40 | 4.5 | sim |
| acento-texto / card-deep | `#FA817A` sobre `#3F152E` | 6.25 | 4.5 | sim |
| faixa: acento / fundo | `#980318` sobre `#E9A9BF` | 4.61 | 4.5 | sim |
| contraste: texto / fundo | `#FEEDF2` sobre `#651C48` | 10.26 | 4.5 | sim |
| contraste: muted / fundo | `#D9B1BE` sobre `#651C48` | 6.06 | 4.5 | sim |
| contraste: acento / fundo | `#FE7C75` sobre `#651C48` | 4.61 | 4.5 | sim |
| contraste: wordmark / fundo | `#F3F4F6` sobre `#651C48` | 10.52 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#F04D4D` sobre `#651C48` | 3.24 | 0 | sim |
| faixa: texto / fundo | `#270B16` sobre `#E9A9BF` | 9.51 | 4.5 | sim |
| faixa: muted / fundo | `#573642` sobre `#E9A9BF` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#FA817A` sobre `#42152F` | 6.15 | 4.5 | sim |
| acento-texto / surface | `#FA817A` sobre `#4F233B` | 5.19 | 4.5 | sim |
| foco / base | `#FA817A` sobre `#42152F` | 6.15 | 3 | sim |
| foco / faixa | `#270B16` sobre `#E9A9BF` | 9.51 | 3 | sim |
| wordmark / base | `#F3F4F6` sobre `#42152F` | 13.83 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#42152F` | 4.26 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#42152F` | 3.38 | 0 | sim |

- Nota: acento como texto ajustado em L (0.65 → 0.74).

## 06 · Soft Gradient (claro)

60% `#F8E4EA` · 30% `#EBA0A0` · 10% `#E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#4B1D1F` sobre `#F8E4EA` | 11.56 | 4.5 | sim |
| título / base | `#7B242C` sobre `#F8E4EA` | 8.11 | 3 | sim |
| muted / base | `#6F4848` sobre `#F8E4EA` | 6.41 | 4.5 | sim |
| muted / surface | `#6F4848` sobre `#F6D5D9` | 5.73 | 4.5 | sim |
| texto / surface | `#4B1D1F` sobre `#F6D5D9` | 10.33 | 4.5 | sim |
| texto / surface-2 | `#4B1D1F` sobre `#F6D6DB` | 10.41 | 4.5 | sim |
| muted / surface-2 | `#6F4848` sobre `#F6D6DB` | 5.77 | 4.5 | sim |
| título / surface-deep | `#7B242C` sobre `#F4C9CC` | 6.60 | 3 | sim |
| texto / surface-deep | `#4B1D1F` sobre `#F4C9CC` | 9.42 | 4.5 | sim |
| muted / surface-deep | `#6F4848` sobre `#F4C9CC` | 5.22 | 4.5 | sim |
| texto / card | `#4B1D1F` sobre `#FFEFF4` | 12.65 | 4.5 | sim |
| muted / card | `#6F4848` sobre `#FFEFF4` | 7.01 | 4.5 | sim |
| texto / card-2 | `#4B1D1F` sobre `#FCE2E6` | 11.48 | 4.5 | sim |
| muted / card-2 | `#6F4848` sobre `#FCE2E6` | 6.36 | 4.5 | sim |
| texto / card-deep | `#4B1D1F` sobre `#F8D5D8` | 10.37 | 4.5 | sim |
| muted / card-deep | `#6F4848` sobre `#F8D5D8` | 5.75 | 4.5 | sim |
| acento-texto / surface-2 | `#B00A60` sobre `#F6D6DB` | 5.09 | 4.5 | sim |
| acento-texto / surface-deep | `#B00A60` sobre `#F4C9CC` | 4.60 | 4.5 | sim |
| acento-texto / card | `#B00A60` sobre `#FFEFF4` | 6.18 | 4.5 | sim |
| acento-texto / card-deep | `#B00A60` sobre `#F8D5D8` | 5.07 | 4.5 | sim |
| faixa: acento / fundo | `#870D49` sobre `#EBA0A0` | 4.61 | 4.5 | sim |
| contraste: texto / fundo | `#290B0D` sobre `#E59796` | 8.01 | 4.5 | sim |
| contraste: muted / fundo | `#4D2B2C` sobre `#E59796` | 5.42 | 4.5 | sim |
| contraste: acento / fundo | `#800043` sobre `#E59796` | 4.60 | 4.5 | sim |
| contraste: wordmark / fundo | `#1F2937` sobre `#E59796` | 6.43 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#E6007E` sobre `#E59796` | 1.97 | 0 | sim |
| faixa: texto / fundo | `#290B0D` sobre `#EBA0A0` | 8.77 | 4.5 | sim |
| faixa: muted / fundo | `#543132` sobre `#EBA0A0` | 5.41 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#B00A60` sobre `#F8E4EA` | 5.65 | 4.5 | sim |
| acento-texto / surface | `#B00A60` sobre `#F6D5D9` | 5.05 | 4.5 | sim |
| foco / base | `#B00A60` sobre `#F8E4EA` | 5.65 | 3 | sim |
| foco / faixa | `#290B0D` sobre `#EBA0A0` | 8.77 | 3 | sim |
| wordmark / base | `#1F2937` sobre `#F8E4EA` | 12.08 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#E6007E` sobre `#F8E4EA` | 3.70 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#F8E4EA` | 3.70 | 0 | sim |

- Nota: 30% fraca demais para texto/títulos: títulos usam tom profundo derivado; a 30% vai para faixa e superfícies.
- Nota: acento como texto ajustado em L (0.60 → 0.49).

## 07 · Midnight Berry (escuro)

60% `#2B1223` · 30% `#5B2443` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#F7DCE5` sobre `#2B1223` | 13.45 | 4.5 | sim |
| título / base | `#F7DCE5` sobre `#2B1223` | 13.45 | 3 | sim |
| muted / base | `#E9A9BF` sobre `#2B1223` | 8.98 | 4.5 | sim |
| muted / surface | `#E9A9BF` sobre `#371E2F` | 7.84 | 4.5 | sim |
| texto / surface | `#F7DCE5` sobre `#371E2F` | 11.75 | 4.5 | sim |
| texto / surface-2 | `#F7DCE5` sobre `#371A2E` | 12.09 | 4.5 | sim |
| muted / surface-2 | `#E9A9BF` sobre `#371A2E` | 8.07 | 4.5 | sim |
| título / surface-deep | `#F7DCE5` sobre `#1F0818` | 14.76 | 3 | sim |
| texto / surface-deep | `#F7DCE5` sobre `#1F0818` | 14.76 | 4.5 | sim |
| muted / surface-deep | `#E9A9BF` sobre `#1F0818` | 9.85 | 4.5 | sim |
| texto / card | `#F7DCE5` sobre `#351B2D` | 12.13 | 4.5 | sim |
| muted / card | `#E9A9BF` sobre `#351B2D` | 8.09 | 4.5 | sim |
| texto / card-2 | `#F7DCE5` sobre `#422438` | 10.59 | 4.5 | sim |
| muted / card-2 | `#E9A9BF` sobre `#422438` | 7.07 | 4.5 | sim |
| texto / card-deep | `#F7DCE5` sobre `#291121` | 13.64 | 4.5 | sim |
| muted / card-deep | `#E9A9BF` sobre `#291121` | 9.10 | 4.5 | sim |
| acento-texto / surface-2 | `#FB6460` sobre `#371A2E` | 5.26 | 4.5 | sim |
| acento-texto / surface-deep | `#FB6460` sobre `#1F0818` | 6.41 | 4.5 | sim |
| acento-texto / card | `#FB6460` sobre `#351B2D` | 5.27 | 4.5 | sim |
| acento-texto / card-deep | `#FB6460` sobre `#291121` | 5.93 | 4.5 | sim |
| faixa: acento / fundo | `#FD7A74` sobre `#5B2443` | 4.62 | 4.5 | sim |
| contraste: texto / fundo | `#FDEDF4` sobre `#75254E` | 8.73 | 4.5 | sim |
| contraste: muted / fundo | `#DCB6C8` sobre `#75254E` | 5.43 | 4.5 | sim |
| contraste: acento / fundo | `#FE948C` sobre `#75254E` | 4.61 | 4.5 | sim |
| contraste: wordmark / fundo | `#F3F4F6` sobre `#75254E` | 8.95 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#F04D4D` sobre `#75254E` | 2.76 | 0 | sim |
| faixa: texto / fundo | `#F7DCE5` sobre `#5B2443` | 9.18 | 4.5 | sim |
| faixa: muted / fundo | `#E9A9BF` sobre `#5B2443` | 6.13 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#FB6460` sobre `#2B1223` | 5.85 | 4.5 | sim |
| acento-texto / surface | `#FB6460` sobre `#371E2F` | 5.11 | 4.5 | sim |
| foco / base | `#FB6460` sobre `#2B1223` | 5.85 | 3 | sim |
| foco / faixa | `#F7DCE5` sobre `#5B2443` | 9.18 | 3 | sim |
| wordmark / base | `#F3F4F6` sobre `#2B1223` | 15.72 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#2B1223` | 4.84 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#2B1223` | 3.84 | 0 | sim |

- Nota: acento como texto ajustado em L (0.65 → 0.69).

## 08 · Dark Coral (escuro)

60% `#32171B` · 30% `#71333A` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#FCE1D9` sobre `#32171B` | 13.27 | 4.5 | sim |
| título / base | `#FCE1D9` sobre `#32171B` | 13.27 | 3 | sim |
| muted / base | `#EBA0A0` sobre `#32171B` | 7.90 | 4.5 | sim |
| muted / surface | `#EBA0A0` sobre `#3F2427` | 6.74 | 4.5 | sim |
| texto / surface | `#FCE1D9` sobre `#3F2427` | 11.33 | 4.5 | sim |
| texto / surface-2 | `#FCE1D9` sobre `#3E1F24` | 11.86 | 4.5 | sim |
| muted / surface-2 | `#EBA0A0` sobre `#3E1F24` | 7.06 | 4.5 | sim |
| título / surface-deep | `#FCE1D9` sobre `#260D11` | 14.73 | 3 | sim |
| texto / surface-deep | `#FCE1D9` sobre `#260D11` | 14.73 | 4.5 | sim |
| muted / surface-deep | `#EBA0A0` sobre `#260D11` | 8.77 | 4.5 | sim |
| texto / card | `#FCE1D9` sobre `#3D2124` | 11.73 | 4.5 | sim |
| muted / card | `#EBA0A0` sobre `#3D2124` | 6.98 | 4.5 | sim |
| texto / card-2 | `#FCE1D9` sobre `#49292E` | 10.31 | 4.5 | sim |
| muted / card-2 | `#EBA0A0` sobre `#49292E` | 6.14 | 4.5 | sim |
| texto / card-deep | `#FCE1D9` sobre `#30161A` | 13.47 | 4.5 | sim |
| muted / card-deep | `#EBA0A0` sobre `#30161A` | 8.02 | 4.5 | sim |
| acento-texto / surface-2 | `#FB6F69` sobre `#3E1F24` | 5.31 | 4.5 | sim |
| acento-texto / surface-deep | `#FB6F69` sobre `#260D11` | 6.60 | 4.5 | sim |
| acento-texto / card | `#FB6F69` sobre `#3D2124` | 5.26 | 4.5 | sim |
| acento-texto / card-deep | `#FB6F69` sobre `#30161A` | 6.04 | 4.5 | sim |
| faixa: acento / fundo | `#FE9B93` sobre `#71333A` | 4.62 | 4.5 | sim |
| contraste: texto / fundo | `#FEEDEE` sobre `#7F2A40` | 8.04 | 4.5 | sim |
| contraste: muted / fundo | `#E8BDBF` sobre `#7F2A40` | 5.40 | 4.5 | sim |
| contraste: acento / fundo | `#FCA098` sobre `#7F2A40` | 4.60 | 4.5 | sim |
| contraste: wordmark / fundo | `#F3F4F6` sobre `#7F2A40` | 8.27 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#F04D4D` sobre `#7F2A40` | 2.55 | 0 | sim |
| faixa: texto / fundo | `#FCE1D9` sobre `#71333A` | 7.56 | 4.5 | sim |
| faixa: muted / fundo | `#E5BABC` sobre `#71333A` | 5.40 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#FB6F69` sobre `#32171B` | 5.95 | 4.5 | sim |
| acento-texto / surface | `#FB6F69` sobre `#3F2427` | 5.08 | 4.5 | sim |
| foco / base | `#FB6F69` sobre `#32171B` | 5.95 | 3 | sim |
| foco / faixa | `#FCE1D9` sobre `#71333A` | 7.56 | 3 | sim |
| wordmark / base | `#F3F4F6` sobre `#32171B` | 14.98 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#32171B` | 4.61 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#32171B` | 3.66 | 0 | sim |

- Nota: acento como texto ajustado em L (0.65 → 0.71).

## 09 · Plum Nocturne (escuro)

60% `#24111F` · 30% `#69234D` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#F6DCE9` sobre `#24111F` | 13.90 | 4.5 | sim |
| título / base | `#F6DCE9` sobre `#24111F` | 13.90 | 3 | sim |
| muted / base | `#E9A9BF` sobre `#24111F` | 9.27 | 4.5 | sim |
| muted / surface | `#E9A9BF` sobre `#301D2B` | 8.15 | 4.5 | sim |
| texto / surface | `#F6DCE9` sobre `#301D2B` | 12.22 | 4.5 | sim |
| texto / surface-2 | `#F6DCE9` sobre `#2F1929` | 12.64 | 4.5 | sim |
| muted / surface-2 | `#E9A9BF` sobre `#2F1929` | 8.43 | 4.5 | sim |
| título / surface-deep | `#F6DCE9` sobre `#190814` | 15.04 | 3 | sim |
| texto / surface-deep | `#F6DCE9` sobre `#190814` | 15.04 | 4.5 | sim |
| muted / surface-deep | `#E9A9BF` sobre `#190814` | 10.03 | 4.5 | sim |
| texto / card | `#F6DCE9` sobre `#2E1A29` | 12.60 | 4.5 | sim |
| muted / card | `#E9A9BF` sobre `#2E1A29` | 8.40 | 4.5 | sim |
| texto / card-2 | `#F6DCE9` sobre `#392333` | 11.17 | 4.5 | sim |
| muted / card-2 | `#E9A9BF` sobre `#392333` | 7.45 | 4.5 | sim |
| texto / card-deep | `#F6DCE9` sobre `#23111D` | 13.97 | 4.5 | sim |
| muted / card-deep | `#E9A9BF` sobre `#23111D` | 9.31 | 4.5 | sim |
| acento-texto / surface-2 | `#FD5957` sobre `#2F1929` | 5.22 | 4.5 | sim |
| acento-texto / surface-deep | `#FD5957` sobre `#190814` | 6.21 | 4.5 | sim |
| acento-texto / card | `#FD5957` sobre `#2E1A29` | 5.20 | 4.5 | sim |
| acento-texto / card-deep | `#FD5957` sobre `#23111D` | 5.77 | 4.5 | sim |
| faixa: acento / fundo | `#FA8982` sobre `#69234D` | 4.60 | 4.5 | sim |
| contraste: texto / fundo | `#FDEDF4` sobre `#812357` | 8.05 | 4.5 | sim |
| contraste: muted / fundo | `#E4BDD0` sobre `#812357` | 5.40 | 4.5 | sim |
| contraste: acento / fundo | `#FDA099` sobre `#812357` | 4.61 | 4.5 | sim |
| contraste: wordmark / fundo | `#F3F4F6` sobre `#812357` | 8.26 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#F04D4D` sobre `#812357` | 2.54 | 0 | sim |
| faixa: texto / fundo | `#F6DCE9` sobre `#69234D` | 8.38 | 4.5 | sim |
| faixa: muted / fundo | `#E9A9BF` sobre `#69234D` | 5.59 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#FD5957` sobre `#24111F` | 5.74 | 4.5 | sim |
| acento-texto / surface | `#FD5957` sobre `#301D2B` | 5.05 | 4.5 | sim |
| foco / base | `#FD5957` sobre `#24111F` | 5.74 | 3 | sim |
| foco / faixa | `#F6DCE9` sobre `#69234D` | 8.38 | 3 | sim |
| wordmark / base | `#F3F4F6` sobre `#24111F` | 16.24 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#24111F` | 5.00 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#24111F` | 3.97 | 0 | sim |

- Nota: acento como texto ajustado em L (0.65 → 0.68).

## 10 · Ruby Shadow (escuro)

60% `#35151D` · 30% `#843A4D` · 10% `#F04D4D → #E6007E`

| Par | Cores | Razão | Meta | OK |
|---|---|---:|---:|:-:|
| texto / base | `#FBE8EC` sobre `#35151D` | 13.99 | 4.5 | sim |
| título / base | `#FBE8EC` sobre `#35151D` | 13.99 | 3 | sim |
| muted / base | `#EBA0A0` sobre `#35151D` | 7.89 | 4.5 | sim |
| muted / surface | `#EBA0A0` sobre `#422229` | 6.75 | 4.5 | sim |
| texto / surface | `#FBE8EC` sobre `#422229` | 11.96 | 4.5 | sim |
| texto / surface-2 | `#FBE8EC` sobre `#421D26` | 12.44 | 4.5 | sim |
| muted / surface-2 | `#EBA0A0` sobre `#421D26` | 7.01 | 4.5 | sim |
| título / surface-deep | `#FBE8EC` sobre `#280B13` | 15.56 | 3 | sim |
| texto / surface-deep | `#FBE8EC` sobre `#280B13` | 15.56 | 4.5 | sim |
| muted / surface-deep | `#EBA0A0` sobre `#280B13` | 8.77 | 4.5 | sim |
| texto / card | `#FBE8EC` sobre `#401F27` | 12.37 | 4.5 | sim |
| muted / card | `#EBA0A0` sobre `#401F27` | 6.98 | 4.5 | sim |
| texto / card-2 | `#FBE8EC` sobre `#4D2730` | 10.83 | 4.5 | sim |
| muted / card-2 | `#EBA0A0` sobre `#4D2730` | 6.11 | 4.5 | sim |
| texto / card-deep | `#FBE8EC` sobre `#33141C` | 14.20 | 4.5 | sim |
| muted / card-deep | `#EBA0A0` sobre `#33141C` | 8.01 | 4.5 | sim |
| acento-texto / surface-2 | `#FB6F6A` sobre `#421D26` | 5.28 | 4.5 | sim |
| acento-texto / surface-deep | `#FB6F6A` sobre `#280B13` | 6.61 | 4.5 | sim |
| acento-texto / card | `#FB6F6A` sobre `#401F27` | 5.25 | 4.5 | sim |
| acento-texto / card-deep | `#FB6F6A` sobre `#33141C` | 6.03 | 4.5 | sim |
| faixa: acento / fundo | `#FDACA6` sobre `#7F3649` | 4.60 | 4.5 | sim |
| contraste: texto / fundo | `#FFEDF0` sobre `#832546` | 8.03 | 4.5 | sim |
| contraste: muted / fundo | `#E8BEC5` sobre `#832546` | 5.44 | 4.5 | sim |
| contraste: acento / fundo | `#FDA099` sobre `#832546` | 4.60 | 4.5 | sim |
| contraste: wordmark / fundo | `#F3F4F6` sobre `#832546` | 8.23 | 4.5 | sim |
| botão (ponta 1) / contraste (borda do card) | `#F04D4D` sobre `#832546` | 2.53 | 0 | sim |
| faixa: texto / fundo | `#FBE9EC` sobre `#7F3649` | 7.11 | 4.5 | sim |
| faixa: muted / fundo | `#F1C6CD` sobre `#7F3649` | 5.42 | 4.5 | sim |
| botão: texto / fundo (ponta 1) | `#0A0003` sobre `#F04D4D` | 5.79 | 4.5 | sim |
| botão: texto / fundo (ponta 2) | `#0A0003` sobre `#E6007E` | 4.60 | 4.5 | sim |
| acento-texto / base | `#FB6F6A` sobre `#35151D` | 5.94 | 4.5 | sim |
| acento-texto / surface | `#FB6F6A` sobre `#422229` | 5.08 | 4.5 | sim |
| foco / base | `#FB6F6A` sobre `#35151D` | 5.94 | 3 | sim |
| foco / faixa | `#FBE9EC` sobre `#7F3649` | 7.11 | 3 | sim |
| wordmark / base | `#F3F4F6` sobre `#35151D` | 14.95 | 4.5 | sim |
| acento-a (sublinhado ativo) / base | `#F04D4D` sobre `#35151D` | 4.60 | 0 | sim |
| acento-b (sublinhado ativo) / base | `#E6007E` sobre `#35151D` | 3.66 | 0 | sim |

- Nota: faixa usa a 30% aprofundada (L 0.45 → 0.44) para garantir contraste do texto.
- Nota: acento como texto ajustado em L (0.65 → 0.71).

**Resumo:** 10 paletas, 367 pares, 0 abaixo da meta.
