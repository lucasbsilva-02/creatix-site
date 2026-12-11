"""Compara duas pastas de capturas (mesmos nomes). Uso: python3 diff-shots.py <antes> <depois> [limiar=12]
Imprime, por captura, o % de pixels com diferença > limiar e o erro máximo; e gera <depois>/diff-*.png dos que diferem."""
import sys, os
import numpy as np
from PIL import Image
a_dir, b_dir = sys.argv[1], sys.argv[2]
thr = int(sys.argv[3]) if len(sys.argv) > 3 else 12
tot = 0
for f in sorted(os.listdir(a_dir)):
    if not f.endswith('.png') or not os.path.exists(os.path.join(b_dir, f)):
        continue
    a = np.asarray(Image.open(os.path.join(a_dir, f)).convert('RGB')).astype(int)
    b = np.asarray(Image.open(os.path.join(b_dir, f)).convert('RGB')).astype(int)
    d = np.abs(a - b).max(axis=2)
    pct = 100 * (d > thr).mean()
    tot += pct
    print(f'{f:34s} >{thr}: {pct:7.3f}%   max {d.max():3d}   mean {d.mean():.4f}')
    if pct > 0.001:
        Image.fromarray(np.clip(d * 8, 0, 255).astype('uint8')).save(os.path.join(b_dir, 'diff-' + f))
