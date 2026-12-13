import pymupdf

from app.services.ocr_service import extract_text
from app.services.parsers.base_parser import BaseParser


class PDFParser(BaseParser):
    def blocks(self, path):
        with pymupdf.open(path) as pdf:
            if not pdf.is_pdf or pdf.needs_pass or len(pdf) > 500:
                raise ValueError("Unsupported PDF")
            for number, page in enumerate(pdf, 1):
                text = page.get_text("text", sort=True).strip()
                kind = "text"
                if not any(c.isalnum() for c in text) and page.get_images():
                    self.progress("ocr")
                    if page.rect.get_area() * 4 > 20000000:
                        raise ValueError("Page too large")
                    text = extract_text(
                        page.get_pixmap(
                            matrix=pymupdf.Matrix(2, 2), alpha=False
                        ).tobytes("png")
                    )
                    kind = "scanned_page"
                yield text, {"page": number, "page_count": len(pdf), "type": kind}
