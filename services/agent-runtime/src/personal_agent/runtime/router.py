"""声明式 JSON-RPC 方法路由器。"""

from __future__ import annotations

import json
import sys
from collections.abc import Callable
from typing import Any

from pydantic import ValidationError

from personal_agent.protocol.models import (
    AGENT_MAKE_PLAN,
    AGENT_RESET_CIRCUIT_BREAKER,
    AGENT_RUN_TASK,
    AGENT_RUN_WORKFLOW,
    Request,
)
from personal_agent.runtime.container import (
    KNOWLEDGE_SEARCH,
    USER_MEMORY_SEARCH,
    RuntimeDeps,
    build_error,
    log,
)
from personal_agent.runtime.handlers import (
    handle_initialize,
    handle_knowledge_library,
    handle_knowledge_search,
    handle_make_plan,
    handle_ping,
    handle_reset_circuit_breaker,
    handle_run_task,
    handle_run_workflow,
    handle_user_memory_search,
)

RpcHandler = Callable[[Request, RuntimeDeps | None], dict]


class MethodRouter:
    """声明式 JSON-RPC 方法路由器。"""

    def __init__(self, routes: dict[str, RpcHandler] | None = None) -> None:
        self._routes: dict[str, RpcHandler] = dict(routes or {})

    def dispatch(self, raw: Any, deps: RuntimeDeps | None = None) -> dict:
        """输入已解析的 dict，输出响应 dict。"""
        method = raw.get("method") if isinstance(raw, dict) else None
        if method:
            sys.stderr.write(f"--> [dispatch] 收到请求: {method}\n")
            sys.stderr.flush()
        try:
            req = Request.model_validate(raw)
        except ValidationError:
            req_id = raw.get("id") if isinstance(raw, dict) else None
            return build_error(req_id, "PROTOCOL_INVALID_REQUEST", "请求不符合契约")

        handler = self._routes.get(req.method)
        if handler is None:
            return build_error(
                req_id=req.id, code="METHOD_NOT_FOUND", message=f"未知方法:{req.method}"
            )
        return handler(req, deps)

    def handle_line(
        self, line: str, deps: RuntimeDeps | None = None
    ) -> dict | None:
        """一行文本 → 响应 dict；空行返回 None"""
        line = line.strip()
        if not line:
            return None
        try:
            raw = json.loads(line)
        except json.JSONDecodeError:
            log.warning("无法解析 JSON: %.200s", line)
            return build_error(None, "PROTOCOL_INVALID_JSON", "无法解析 JSON")
        return self.dispatch(raw, deps)


DEFAULT_ROUTES: dict[str, RpcHandler] = {
    "system.ping": handle_ping,
    "system.initialize": handle_initialize,
    AGENT_MAKE_PLAN: handle_make_plan,
    AGENT_RUN_TASK: handle_run_task,
    AGENT_RUN_WORKFLOW: handle_run_workflow,
    AGENT_RESET_CIRCUIT_BREAKER: handle_reset_circuit_breaker,
    KNOWLEDGE_SEARCH: handle_knowledge_search,
    "knowledge.import": handle_knowledge_library,
    "knowledge.list": handle_knowledge_library,
    USER_MEMORY_SEARCH: handle_user_memory_search,
}

default_router = MethodRouter(DEFAULT_ROUTES)


def dispatch(raw: Any, deps: RuntimeDeps | None = None) -> dict:
    """输入已解析的 dict，输出响应 dict。"""
    return default_router.dispatch(raw, deps)


def handle_line(line: str, deps: RuntimeDeps | None = None) -> dict | None:
    """一行文本 → 响应 dict；空行返回 None"""
    return default_router.handle_line(line, deps)
