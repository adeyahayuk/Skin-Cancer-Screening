import os
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

THRESHOLD = 0.2915324866771698
DEFAULT_MODEL_PATH = Path(__file__).resolve().parents[1] / 'model' / 'resnet50_finetuned_final.keras'


class ModelLoadError(RuntimeError):
    pass


@lru_cache(maxsize=1)
def _load_model(model_path: str):
    try:
        from tensorflow.keras.models import load_model
        return load_model(model_path, compile=False)
    except Exception as exc:
        raise ModelLoadError(f'Model gagal dimuat: {exc}') from exc


def predict(image: Image.Image) -> float:
    """Return the model's cancer score in the range [0, 1]."""
    configured_path = Path(os.environ.get('MODEL_PATH', str(DEFAULT_MODEL_PATH)))
    if not configured_path.is_absolute():
        configured_path = Path(__file__).resolve().parents[1] / configured_path
    if not configured_path.is_file():
        raise ModelLoadError(f'File model tidak ditemukan: {configured_path.resolve()}')

    model = _load_model(str(configured_path.resolve()))
    rgb = ImageOps.exif_transpose(image).convert('RGB')
    rgb = rgb.resize((224, 224), resample=Image.Resampling.NEAREST)
    pixels = np.asarray(rgb, dtype=np.float32)
    from tensorflow.keras.applications.resnet50 import preprocess_input
    batch = np.expand_dims(preprocess_input(pixels), axis=0)
    prediction = np.asarray(model.predict(batch, verbose=0)).reshape(-1)
    if prediction.size != 1 or not np.isfinite(prediction[0]):
        raise RuntimeError('Model harus menghasilkan satu skor sigmoid yang valid.')
    score = float(prediction[0])
    if not 0 <= score <= 1:
        raise RuntimeError('Skor model berada di luar rentang 0 sampai 1.')
    return score
