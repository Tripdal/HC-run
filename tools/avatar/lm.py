"""Face landmarks (mediapipe FaceLandmarker, runs locally) and landmark -> mesh anchors."""
import os, numpy as np
MODEL = os.environ.get('FACE_MODEL', os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets-src/face_landmarker.task'))
_d = None


def detect(img):
    """uint8 RGB -> (478,3) landmarks in pixels (z in px, relative), blendshape dict. None if no face"""
    global _d
    import mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    if _d is None:
        _d = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL), output_face_blendshapes=True, num_faces=1, min_face_detection_confidence=.2, min_face_presence_confidence=.2))
    r = _d.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(img)))
    if not r.face_landmarks: return None
    h, w = img.shape[:2]
    return np.array([[p.x * w, p.y * h, p.z * w] for p in r.face_landmarks[0]]), {c.category_name: c.score for c in r.face_blendshapes[0]}


OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
LIPS_IN = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 95, 88, 178, 87, 14, 317, 402, 318, 324]
LIPS_OUT = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 146, 91, 181, 84, 17, 314, 405, 321, 375]
EYE_L = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466]   # subject's left (image right)
EYE_R = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246]
BROW_L = [276, 283, 282, 295, 285, 300, 293, 334, 296, 336]
BROW_R = [46, 53, 52, 65, 55, 70, 63, 105, 66, 107]
IRIS = list(range(468, 478))
