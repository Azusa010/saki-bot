from typing import Any, Literal, Self

from pydantic import ConfigDict, Field, model_validator

from .common import METHOD_PATTERN, JsonRpcError, ProtocolModel
from .host import CapabilityDescriptor


class Request(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(min_length=1)
    method: str = Field(pattern=METHOD_PATTERN)
    params: Any = None


class Response(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(min_length=1)
    result: Any | None = None
    error: JsonRpcError | None = None

    @model_validator(mode="after")
    def check_exactly_one(self) -> Self:
        if (self.result is None) == (self.error is None):
            raise ValueError("result and error must not be present at the same time")
        return self


class Notification(ProtocolModel):
    jsonrpc: Literal["2.0"]
    method: str = Field(pattern=METHOD_PATTERN)
    params: Any = None


# ---- system.initialize 的载荷模型 ----
class ClientInfo(ProtocolModel):
    name: str
    version: str


class ServerInfo(ProtocolModel):
    name: str
    version: str


class InitializeResult(ProtocolModel):
    protocolVersion: Literal["0.1"]
    server: ServerInfo


class InitializeParams(ProtocolModel):
    protocolVersion: Literal["0.1"]  # 字段名直接用 JSON 里的 key，保持两端一致
    capabilities: list[CapabilityDescriptor]
    client: ClientInfo


class LogRecordModel(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    schemaVersion: Literal[1]
    id: str = Field(min_length=1)
    ts: str = Field(min_length=1)
    level: Literal["debug", "info", "warn", "error", "fatal"]
    source: Literal["main", "python", "renderer"]
    event: str = Field(min_length=1)
    code: str | None = None
    message: str = Field(min_length=1)
    stack: str | None = None
    fingerprint: str = Field(pattern=r"^[0-9a-f]{40}$")
    sessionId: str = Field(min_length=1)
    taskId: str | None = None
    traceId: str | None = None
    durationMs: float | None = None
    context: dict[str, Any] | None = None
