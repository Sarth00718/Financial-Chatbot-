import csv
import io
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

from app.services.ocr_service import extract_text
from app.services.parsers.base_parser import BaseParser


class TextParser(BaseParser):
    def blocks(self, path):
        if Path(path).stat().st_size > 6_000_000:
            raise ValueError("Text too large")
        text = Path(path).read_text(encoding="utf-8-sig")
        if "\x00" in text:
            raise ValueError("Binary content")
        yield text, {"type": "text"}


def table(rows, sheet=""):
    lines = []
    size = 0
    for row in rows:
        line = " | ".join("" if v is None else str(v).strip() for v in row)
        size += len(line)
        if size > 6_000_000:
            raise ValueError("Table too large")
        if line.strip(" |"):
            lines.append(line)
    if lines:
        yield (
            "\n".join(lines),
            {
                "sheet": sheet,
                "type": "table",
                "header": lines[0][:250] if len(lines) > 1 else "",
            },
        )


class CsvParser(BaseParser):
    def blocks(self, path):
        with open(path, encoding="utf-8-sig", newline="") as f:
            yield from table(csv.reader(f, strict=True))


class ExcelParser(BaseParser):
    def blocks(self, path):
        if Path(path).suffix.lower() == ".xls":
            import xlrd

            with xlrd.open_workbook(path, on_demand=True) as book:
                for sheet in book.sheets():
                    if sheet.nrows * sheet.ncols > 1000000:
                        raise ValueError("Sheet too large")
                    yield from table(
                        (sheet.row_values(i) for i in range(sheet.nrows)), sheet.name
                    )
        else:
            import openpyxl

            with ZipFile(path) as z:
                if sum(x.file_size for x in z.infolist()) > 80_000_000:
                    raise ValueError("Workbook too large")
            book = openpyxl.load_workbook(
                path, read_only=True, data_only=True, keep_links=False
            )
            try:
                for sheet in book:
                    if (sheet.max_row or 0) * (sheet.max_column or 0) > 1000000:
                        raise ValueError("Sheet too large")
                    yield from table(sheet.values, sheet.title)
            finally:
                book.close()


class ImageParser(BaseParser):
    def blocks(self, path):
        self.progress("ocr")
        with Image.open(path, formats=["PNG", "JPEG"]) as image:
            if image.width * image.height > 20000000:
                raise ValueError("Image too large")
            buf = io.BytesIO()
            image.convert("RGB").save(buf, format="PNG")
            yield extract_text(buf.getvalue()), {"type": "image"}
