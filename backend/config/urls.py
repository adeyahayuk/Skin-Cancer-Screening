from django.urls import path
from api.views import PredictView

urlpatterns = [path('api/predict/', PredictView.as_view(), name='predict')]
