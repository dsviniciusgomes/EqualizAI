import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv


backend_dir = Path(__file__).resolve().parents[1]
backend_env_path = backend_dir / ".env"
project_env_path = backend_dir.parent / ".env"
env_path = backend_env_path if backend_env_path.is_file() else project_env_path
load_dotenv(dotenv_path=env_path, override=False)


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_key: str
    supabase_service_role_key: str | None
    google_api_key_raw: str | None
    gemini_api_key_raw: str | None
    gemini_api_key: str | None
    gemini_model: str
    cors_origins: tuple[str, ...]
    app_env: str

    @property
    def cors_allowed_origins(self) -> list[str]:
        default_origins = {
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        }
        return sorted(default_origins | set(self.cors_origins))

    @property
    def secret_values(self) -> tuple[str | None, ...]:
        return (
            self.gemini_api_key,
            self.google_api_key_raw,
            self.gemini_api_key_raw,
            self.supabase_key,
            self.supabase_service_role_key,
        )


def load_settings() -> Settings:
    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_KEY")
    if not supabase_url or not supabase_key:
        raise ValueError(
            "ERRO CRÍTICO: As variáveis do Supabase não foram encontradas no .env!"
        )

    google_api_key = os.getenv("GOOGLE_API_KEY")
    gemini_api_key_raw = os.getenv("GEMINI_API_KEY")
    gemini_api_key = (google_api_key or gemini_api_key_raw or "").strip() or None
    cors_origins = tuple(
        sorted(
            {
                origin.strip().rstrip("/")
                for origin in os.getenv("CORS_ORIGINS", "").split(",")
                if origin.strip()
            }
        )
    )

    return Settings(
        supabase_url=supabase_url,
        supabase_key=supabase_key,
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY"),
        google_api_key_raw=google_api_key,
        gemini_api_key_raw=gemini_api_key_raw,
        gemini_api_key=gemini_api_key,
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip()
        or "gemini-3.8-flash",
        cors_origins=cors_origins,
        app_env=os.getenv("APP_ENV", "development").strip().lower(),
    )


settings = load_settings()
