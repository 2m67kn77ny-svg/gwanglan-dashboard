#!/usr/bin/env python3
"""광랜 작업·정산 대시보드 앱 아이콘 생성 (PWA / iOS apple-touch-icon).

디자인: 다크 네이비(#1e3a8a) -> 블루(#2563eb) 대각 그라데이션 배경 위에
흰색 벡터형 번개 심볼. 4x 슈퍼샘플링 후 LANCZOS 다운스케일.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 4                     # supersample factor
BASE = 1024               # logical size
W = BASE * S

C_TOP = np.array([30, 58, 138], dtype=np.float64)    # #1e3a8a
C_BOT = np.array([37, 99, 235], dtype=np.float64)    # #2563eb
C_GLOW = np.array([59, 130, 246], dtype=np.float64)  # #3b82f6
C_DEEP = np.array([13, 27, 74], dtype=np.float64)    # vignette


def background():
    """대각 그라데이션 + 우하단 하이라이트 + 좌상단 비네트.

    그라데이션은 매끄러우므로 저해상도(512)에서 계산한 뒤 확대한다.
    """
    N = 512
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    t = np.clip((xx / (N - 1)) * 0.55 + (yy / (N - 1)) * 0.45, 0, 1)[..., None]
    img = C_TOP.astype(np.float32) + (C_BOT - C_TOP).astype(np.float32) * t

    # 우하단 부드러운 광원 (살짝 밝게)
    gx, gy = 0.86 * N, 0.92 * N
    dist = np.sqrt((xx - gx) ** 2 + (yy - gy) ** 2) / (0.95 * N)
    glow = (np.clip(1.0 - dist, 0, 1) ** 2 * 0.34)[..., None]
    img = img + (C_GLOW.astype(np.float32) - img) * glow

    # 좌상단 깊이감 (살짝 어둡게)
    dx, dy = -0.05 * N, -0.10 * N
    dist2 = np.sqrt((xx - dx) ** 2 + (yy - dy) ** 2) / (1.05 * N)
    deep = (np.clip(1.0 - dist2, 0, 1) ** 2 * 0.44)[..., None]
    img = img + (C_DEEP.astype(np.float32) - img) * deep

    small = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), "RGB")
    return small.resize((W, W), Image.BICUBIC)


def rounded_polygon_mask(size, pts, radius):
    """폴리곤을 그린 뒤 블러-임계값으로 모서리를 살짝 둥글게."""
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    m = m.filter(ImageFilter.GaussianBlur(radius))
    return m.point(lambda v: 255 if v >= 118 else 0)


def bolt_pts(cx, cy, h, w):
    norm = [
        (0.600, 0.055),   # 상단 끝
        (0.190, 0.545),   # 좌측 날
        (0.452, 0.545),   # 안쪽 노치
        (0.382, 0.945),   # 하단 끝
        (0.812, 0.442),
        (0.548, 0.442),
    ]
    return [(cx + (px - 0.5) * w, cy + (py - 0.5) * h) for px, py in norm]


def draw_icon():
    img = background().convert("RGBA")
    cx, cy = W * 0.5, W * 0.505
    h, w = W * 0.625, W * 0.625
    pts = bolt_pts(cx, cy, h, w)

    # 번개 그림자
    sh = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    ImageDraw.Draw(sh).polygon([(x + W * 0.004, y + W * 0.024) for x, y in pts],
                               fill=(8, 18, 48, 120))
    sh = sh.filter(ImageFilter.GaussianBlur(W * 0.020))
    img = Image.alpha_composite(img, sh)

    # 흰색 번개 (모서리 살짝 둥글게)
    mask = rounded_polygon_mask(W, pts, W * 0.0045)
    white = Image.new("RGBA", (W, W), (255, 255, 255, 255))
    white.putalpha(mask)
    img = Image.alpha_composite(img, white)

    return img


def main():
    icon = draw_icon()
    for size, name in [(180, "icon-180.png"), (192, "icon-192.png"), (512, "icon-512.png")]:
        icon.resize((size, size), Image.LANCZOS).convert("RGB").save(name, "PNG", optimize=True)
        print("wrote", name, size)


if __name__ == "__main__":
    main()
