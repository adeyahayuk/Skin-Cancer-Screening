from io import BytesIO
from unittest.mock import patch

from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from PIL import Image
from rest_framework.test import APIClient

from .predictor import ModelLoadError, THRESHOLD


def png_upload(width=256, height=256):
    image = Image.new('RGB', (width, height), color=(100, 120, 140))
    content = BytesIO()
    image.save(content, format='PNG')
    content.seek(0)
    from django.core.files.uploadedfile import SimpleUploadedFile
    return SimpleUploadedFile('lesion.png', content.read(), content_type='image/png')


class PredictApiTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()
        self.url = reverse('predict')

    def test_missing_image_is_rejected(self):
        response = self.client.post(self.url, {}, format='multipart')
        self.assertEqual(response.status_code, 400)
        self.assertIn('error', response.data)

    def test_non_image_type_is_rejected(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        upload = SimpleUploadedFile('file.txt', b'not an image', content_type='text/plain')
        response = self.client.post(self.url, {'image': upload}, format='multipart')
        self.assertEqual(response.status_code, 400)

    def test_invalid_image_bytes_are_rejected(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        upload = SimpleUploadedFile('lesion.png', b'bad image', content_type='image/png')
        response = self.client.post(self.url, {'image': upload}, format='multipart')
        self.assertEqual(response.status_code, 400)
        self.assertIn('error', response.data)

    def test_oversized_image_is_rejected(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        upload = SimpleUploadedFile('lesion.png', b'x' * (5 * 1024 * 1024 + 1), content_type='image/png')
        response = self.client.post(self.url, {'image': upload}, format='multipart')
        self.assertEqual(response.status_code, 400)

    @patch('api.views.predict', return_value=(0.12, True))
    def test_valid_image_returns_simulated_contract(self, predict_mock):
        response = self.client.post(self.url, {'image': png_upload()}, format='multipart')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {
            'label': 'tidak_terindikasi',
            'score': 0.12,
            'threshold': THRESHOLD,
            'is_mock': True,
        })
        predict_mock.assert_called_once()

    @patch('api.views.predict', side_effect=ModelLoadError('load failed'))
    def test_broken_model_returns_server_error(self, _predict_mock):
        response = self.client.post(self.url, {'image': png_upload()}, format='multipart')
        self.assertEqual(response.status_code, 500)
        self.assertIn('error', response.data)


class CorsSettingsTests(SimpleTestCase):
    @override_settings(CORS_ALLOWED_ORIGINS=['https://frontend.example'])
    def test_allowed_origin_is_returned(self):
        response = self.client.options(
            reverse('predict'),
            HTTP_ORIGIN='https://frontend.example',
            HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST',
        )
        self.assertEqual(response.headers.get('Access-Control-Allow-Origin'), 'https://frontend.example')

    @override_settings(CORS_ALLOWED_ORIGINS=['https://frontend.example'])
    def test_other_origin_is_not_allowed(self):
        response = self.client.options(
            reverse('predict'),
            HTTP_ORIGIN='https://other.example',
            HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST',
        )
        self.assertIsNone(response.headers.get('Access-Control-Allow-Origin'))
