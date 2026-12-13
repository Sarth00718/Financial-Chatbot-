from abc import ABC, abstractmethod

from langchain_core.documents import Document


class BaseParser(ABC):
    def __init__(self, splitter, progress=None):
        self.splitter = splitter
        self.progress = progress or (lambda stage: None)

    def extract(self, file_path: str, file_name: str) -> list[Document]:
        result = []
        size = 0
        for text, meta in self.blocks(file_path):
            text = text.strip()
            if not any(c.isalnum() for c in text):
                continue
            size += len(text)
            if size > 6_000_000:
                raise ValueError("Too much extracted content")
            header = meta.pop("header", "")
            for piece in self.splitter.split_text(text):
                if header and not piece.startswith(header):
                    piece = header + "\n" + piece
                result.append(
                    Document(
                        page_content=piece, metadata={**meta, "filename": file_name}
                    )
                )
                if len(result) > 10000:
                    raise ValueError("Too many chunks")
        if not result:
            raise ValueError("No readable content")
        return result

    @abstractmethod
    def blocks(self, path: str):
        """Yield text and location metadata for one page or sheet at a time."""
