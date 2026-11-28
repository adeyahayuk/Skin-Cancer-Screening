from io import BytesIO

from PIL import Image, UnidentifiedImageError
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .predictor import ModelLoadError, THRESHOLD, predict

MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_TYPES = {'image/jpeg', 'image/png'}
ALLOWED_FORMATS = {'JPEG', 'PNG'}


class PredictView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get('image')
        if upload is None:
            return Response({'error': 'Field "image" wajib diisi.'}, status=400)
        if upload.size > MAX_IMAGE_BYTES:
            return Response({'error': 'Ukuran gambar maksimum 5 MB.'}, status=400)
        if upload.content_type not in ALLOWED_TYPES:
            return Response({'error': 'Format gambar harus JPEG atau PNG.'}, status=400)

        try:
            raw = upload.read(MAX_IMAGE_BYTES + 1)
            if len(raw) > MAX_IMAGE_BYTES:
                return Response({'error': 'Ukuran gambar maksimum 5 MB.'}, status=400)
            image = Image.open(BytesIO(raw))
            if image.format not in ALLOWED_FORMATS:
                return Response({'error': 'Isi berkas harus berupa gambar JPEG atau PNG.'}, status=400)
            image.load()
        except (UnidentifiedImageError, OSError, ValueError):
            return Response({'error': 'Gambar tidak dapat dibuka atau rusak.'}, status=400)

        try:
            score, is_mock = predict(image)
        except ModelLoadError as exc:
            return Response({'error': str(exc)}, status=500)
        except Exception:
            return Response({'error': 'Inferensi gagal. Silakan coba lagi nanti.'}, status=500)
        label = 'terindikasi' if score >= THRESHOLD else 'tidak_terindikasi'
        return Response({'label': label, 'score': score, 'threshold': THRESHOLD, 'is_mock': is_mock})
