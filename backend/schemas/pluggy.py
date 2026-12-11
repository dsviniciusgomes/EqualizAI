from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class PluggyConnectTokenResponse(BaseModel):
    access_token: str = Field(alias="accessToken")

    model_config = ConfigDict(populate_by_name=True)


class PluggyItemResponse(BaseModel):
    id: int
    pluggy_item_id: str
    connector_name: str | None = None
    status: str | None = None
    last_sync_at: datetime | None = None
    created_at: datetime


class PluggySyncResponse(BaseModel):
    item_id: str
    accounts_imported: int = Field(ge=0)
    accounts_updated: int = Field(ge=0)
    transactions_imported: int = Field(ge=0)
    transactions_updated: int = Field(ge=0)


class PluggyWebhookPayload(BaseModel):
    event: str
    item_id: str = Field(alias="itemId")
    model_config = ConfigDict(extra="allow", populate_by_name=True)
