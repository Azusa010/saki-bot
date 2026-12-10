from typing import Any

from pydantic import BaseModel, ConfigDict

METHOD_PATTERN = r"^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$"


class ProtocolModel(BaseModel):
    model_config = ConfigDict(extra="allow")


class JsonRpcError(ProtocolModel):
    code: str
    message: str
    data: Any | None = None
