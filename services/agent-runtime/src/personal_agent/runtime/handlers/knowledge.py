"""知识库与用户记忆检索 RPC 处理器。"""

from __future__ import annotations

import asyncio

from pydantic import ValidationError

from personal_agent.protocol.models import (
    KnowledgeImportParams,
    KnowledgeSearchParams,
    Request,
    Response,
    UserMemorySearchParams,
)
from personal_agent.runtime.container import RuntimeDeps, build_error, log


def handle_knowledge_search(req: Request, deps: RuntimeDeps | None = None) -> dict:
    """处理来自 Host 的 knowledge.search 请求，调用 HybridRetriever。"""
    try:
        params = KnowledgeSearchParams.model_validate(req.params)
    except ValidationError:
        return build_error(
            req.id, "PROTOCOL_INVALID_REQUEST", "knowledge.search 参数不符合契约"
        )

    try:
        from personal_agent.knowledge.library import KnowledgeLibrary

        retriever = KnowledgeLibrary()
        result = asyncio.run(retriever.search(params))
        return Response(
            jsonrpc="2.0",
            id=req.id,
            result=result.model_dump(exclude_none=True),
        ).model_dump(exclude_none=True)
    except Exception as exc:  # noqa: BLE001
        log.exception("knowledge.search 执行异常 (id=%s)", req.id)
        return build_error(req.id, "RUNTIME_INTERNAL", f"知识库检索执行失败: {exc}")


def handle_knowledge_library(req: Request, deps: RuntimeDeps | None = None) -> dict:
    from personal_agent.knowledge.library import KnowledgeLibrary

    try:
        library = KnowledgeLibrary()
        result = (
            asyncio.run(
                library.import_files(KnowledgeImportParams.model_validate(req.params))
            )
            if req.method == "knowledge.import"
            else library.list_documents()
        )
        return Response(
            jsonrpc="2.0", id=req.id, result=result.model_dump(exclude_none=True)
        ).model_dump(exclude_none=True)
    except ValidationError:
        return build_error(req.id, "PROTOCOL_INVALID_REQUEST", "知识库参数不符合契约")
    except Exception as exc:  # noqa: BLE001
        log.exception("知识库操作失败")
        return build_error(req.id, "RUNTIME_INTERNAL", str(exc))


def handle_user_memory_search(req: Request, deps: RuntimeDeps | None = None) -> dict:
    """处理来自 Host 的 user_memory.search 请求，调用 UserMemoryRetriever。"""
    try:
        params = UserMemorySearchParams.model_validate(req.params)
    except ValidationError:
        return build_error(
            req.id, "PROTOCOL_INVALID_REQUEST", "user_memory.search 参数不符合契约"
        )

    try:
        from personal_agent.knowledge.retriever import UserMemoryRetriever

        retriever = UserMemoryRetriever()
        result = asyncio.run(retriever.search(params))
        return Response(
            jsonrpc="2.0",
            id=req.id,
            result=result.model_dump(exclude_none=True),
        ).model_dump(exclude_none=True)
    except Exception as exc:  # noqa: BLE001
        log.exception("user_memory.search 执行异常 (id=%s)", req.id)
        return build_error(req.id, "RUNTIME_INTERNAL", f"用户记忆检索执行失败: {exc}")
