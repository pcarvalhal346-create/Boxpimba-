"""Authoring helper: run-length rows ("3. k 2L 10n") -> exact-width pixel rows. Short rows are
padded by repeating their last pixel (used for mirrored halves whose last run reaches the centre)."""
import re
def R(spec, width, clip=False):
    out = ''
    for t in spec.split():
        m = re.match(r'(\d*)(.)$', t)
        out += m.group(2) * int(m.group(1) or 1)
    if len(out) < width:
        out += out[-1] * (width - len(out))
    if len(out) > width and clip:
        out = out[:width]
    if len(out) > width:
        raise ValueError(f'row too long ({len(out)}>{width}): {spec}')
    return out
def grid(rows, width, clip=False):
    return '\n'.join(R(r, width, clip) for r in rows)
