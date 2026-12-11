"""Diff de pixels entre duas capturas (percentual de pixels com diferença > limiar). Uso: python3 diff.py a.png b.png [limiar]"""
import sys
from PIL import Image, ImageChops
a, b = Image.open(sys.argv[1]).convert('RGB'), Image.open(sys.argv[2]).convert('RGB')
thr = int(sys.argv[3]) if len(sys.argv) > 3 else 12
d = ImageChops.difference(a, b).convert('L')
n = sum(1 for v in d.getdata() if v > thr)
print(f'{100 * n / (a.width * a.height):.3f}%')
