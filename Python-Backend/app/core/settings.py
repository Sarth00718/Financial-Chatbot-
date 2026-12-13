from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", extra="ignore", case_sensitive=True, hide_input_in_errors=True
    )
    DEFAULT_PROVIDER: Literal["groq", "gemini"] = "groq"
    GROQ_API_KEY: str = ""
    LLM_MODEL: str = "openai/gpt-oss-20b"
    LLM_TEMPERATURE: float = 0.0
    LLM_MAX_TOKENS: int = 2000
    LLM_TIMEOUT: int = 60
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GEMINI_VISION_MODEL: str = "gemini-2.5-flash"

    # Optional: Your site URL and app name (not needed for Groq)
    OPENROUTER_SITE_URL: str = ""
    OPENROUTER_APP_NAME: str = "FinChatBot"

    # Node.js Backend URL (for webhook callbacks)
    WEBHOOK_SECRET: str = ""
    NODE_WEBHOOK_URL: str = "http://127.0.0.1:8000"
    PORT: int = 5000
    VECTOR_STORE_PATH: Path = Path("./vector_store")
    UPLOADS_DIR: Path = Path(__file__).resolve().parents[3] / "Backend" / "uploads"
    EMBEDDING_MODEL: str = "sentence-transformers/all-MiniLM-L6-v2"
    OCR_PROVIDER: str = "disabled"
    OCR_SPACE_API_KEY: str = ""
    GOOGLE_VISION_API_KEY: str = ""
    CHUNK_SIZE: int = Field(900, ge=128, le=4000)
    CHUNK_OVERLAP: int = Field(120, ge=0)
    TOP_K_RESULTS: int = Field(5, ge=1, le=30)
    MIN_SIMILARITY: float = Field(0.15, ge=-1, le=1)

    @model_validator(mode="after")
    def check_overlap(self):
        if self.CHUNK_OVERLAP >= self.CHUNK_SIZE:
            raise ValueError("Chunk overlap must be smaller than chunk size")
        return self


settings = Settings()
