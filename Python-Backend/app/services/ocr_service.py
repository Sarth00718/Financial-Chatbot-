"""Only send scans to the single OCR service explicitly configured."""

import base64

import requests

from app.core.settings import settings


def extract_text(image: bytes) -> str:
    provider = settings.OCR_PROVIDER.lower()
    if provider in ("ocr_space", "ocr.space") and settings.OCR_SPACE_API_KEY:
        response = requests.post(
            "https://api.ocr.space/parse/image",
            files={"file": ("page.png", image, "image/png")},
            headers={"apikey": settings.OCR_SPACE_API_KEY},
            timeout=35,
            allow_redirects=False,
        )
        response.raise_for_status()
        data = response.json()
        if data.get("IsErroredOnProcessing"):
            raise ValueError("OCR failed")
        return "\n".join(item["ParsedText"] for item in data["ParsedResults"]).strip()
    if provider in ("google", "google_vision") and settings.GOOGLE_VISION_API_KEY:
        response = requests.post(
            "https://vision.googleapis.com/v1/images:annotate",
            headers={"X-Goog-Api-Key": settings.GOOGLE_VISION_API_KEY},
            json={
                "requests": [
                    {
                        "image": {"content": base64.b64encode(image).decode()},
                        "features": [{"type": "DOCUMENT_TEXT_DETECTION"}],
                    }
                ]
            },
            timeout=35,
            allow_redirects=False,
        )
        response.raise_for_status()
        result = response.json()["responses"][0]
        if result.get("error"):
            raise ValueError("OCR failed")
        return result.get("fullTextAnnotation", {}).get("text", "").strip()
    raise ValueError("OCR not configured")
