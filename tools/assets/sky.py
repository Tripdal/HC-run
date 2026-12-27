"""Sky files: small HDR for lighting, sharp JPG for the visible sky (sqrt-encoded radiance / 6)."""
import cv2, numpy as np
a = cv2.imread('assets-src/hdri2k/wasteland_clouds_puresky/wasteland_clouds_puresky.hdr', -1).astype(np.float32)
warm = np.array([0.80, 0.97, 1.13], np.float32)  # BGR: a touch more gold
h, w = a.shape[:2]; el = np.linspace(1, -1, h)[:, None, None]; k = np.clip(1 - np.abs(el) * 2.2, 0, 1)
a = a * (1 + (warm - 1) * (0.35 + 0.65 * k))
lum = a.mean(2, keepdims=True); e = (a * 0.5 + lum * 0.5) * np.array([0.86, 0.98, 1.14], np.float32)  # lighting: less blue in the shadows
s = cv2.resize(e, (1024, 512), interpolation=cv2.INTER_AREA); s = np.minimum(s, 60).astype(np.float32)
cv2.imwrite('public/sky/env.hdr', s)
top = a[: int(h * 0.56)]; j = np.sqrt(np.clip(top / 6, 0, 1)) * 255
cv2.imwrite('public/sky/sky.jpg', cv2.resize(j, (4096, int(4096 * top.shape[0] / w)), interpolation=cv2.INTER_AREA).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 86])
print(s.mean((0, 1)), top.shape)
