from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from core.config import settings
from routers.ai import router as ai_router
from routers.health import router as health_router
from routers.lancamentos import router as lancamentos_router
from routers.pluggy import router as pluggy_router


app = FastAPI(
    title="AI Finance API",
    description="API de controle financeiro integrada ao Supabase (Tabela: lancamento)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allowed_origins,
    allow_origin_regex=r"^https://(?:[a-z0-9-]+\.)*vercel\.app$",
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(health_router)
app.include_router(lancamentos_router)
app.include_router(ai_router)
app.include_router(pluggy_router)
