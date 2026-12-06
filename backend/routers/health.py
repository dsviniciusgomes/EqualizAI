from fastapi import APIRouter


router = APIRouter(tags=["health"])


@router.get("/health")
def health_check():
    return {"status": "API rodando perfeitamente!", "projeto": "AI Finance Builder"}


@router.get("/")
def read_root():
    return {"status": "API rodando perfeitamente!", "projeto": "AI Finance Builder"}


@router.get("/")
def home():
    return {"status": "EcomizAI API rodando com sucesso!"}
