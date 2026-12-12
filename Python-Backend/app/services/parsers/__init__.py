"""Document parsers indexed by lowercase file extension."""

from .basic_parsers import CsvParser, ExcelParser, ImageParser, TextParser
from .pdf_parser import PDFParser

PARSERS = {
    ".pdf": PDFParser,
    ".xlsx": ExcelParser,
    ".xls": ExcelParser,
    ".csv": CsvParser,
    ".txt": TextParser,
    ".png": ImageParser,
    ".jpg": ImageParser,
    ".jpeg": ImageParser,
}
