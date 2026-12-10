"""系统级 RPC 处理器：ping、initialize、熔断器复位。"""

from __future__ import annotations

from pydantic import ValidationError

from personal_agent.conversation.loop.concurrency import register_capabilities
from personal_agent.conversation.sidecar import RejectionCircuitBreaker
from personal_agent.protocol.models import (
    InitializeParams,
    InitializeResult,
    Request,
    ResetCircuitBreakerParams,
    ResetCircuitBreakerResult,
    Response,
)
from personal_agent.runtime.container import SERVER_INFO, RuntimeDeps, build_error


def handle_ping(req: Request, deps: RuntimeDeps | None = None) -> dict:
    return Response(jsonrpc="2.0", id=req.id, result={}).model_dump(
        exclude_none=True
    )


def handle_initialize(req: Request, deps: RuntimeDeps | None = None) -> dict:
    try:
        params = InitializeParams.model_validate(req.params)
    except ValidationError:
        return build_error(
            req.id,
            "PROTOCOL_INVALID_REQUEST",
            "initialize 参数不符合契约(或协议版本不匹配)",
        )
    if deps is not None:
        # Exit Checklist 第 3 条的链路从这里开始：TS 按 Scope 过滤后下发，
        # 存住，run_task 时取 name 进 ModelContext.visibleCapabilities。
        deps.capabilities = list(params.capabilities)
        register_capabilities(params.capabilities)
    result = InitializeResult(protocolVersion="0.1", server=SERVER_INFO)
    return Response(jsonrpc="2.0", id=req.id, result=result.model_dump()).model_dump(
        exclude_none=True
    )


def handle_reset_circuit_breaker(
    req: Request, deps: RuntimeDeps | None = None
) -> dict:
    try:
        params = ResetCircuitBreakerParams.model_validate(req.params)
    except ValidationError:
        return build_error(
            req.id, "PROTOCOL_INVALID_REQUEST", "reset_circuit_breaker 参数不符合契约"
        )

    task_id = params.taskId
    reason = params.reason or "用户人工确认恢复试探"

    if deps is not None:
        if task_id not in deps.circuit_breakers:
            deps.circuit_breakers[task_id] = RejectionCircuitBreaker(task_id=task_id)
        cb = deps.circuit_breakers[task_id]
    else:
        cb = RejectionCircuitBreaker(task_id=task_id)

    cb.reset_to_half_open(reason=reason)
    result = ResetCircuitBreakerResult(
        ok=True,
        state=cb.state,
        message=f"任务 {task_id} 的熔断器已复位为 {cb.state} 状态，允许下一次调用试探执行",
    )
    return Response(
        jsonrpc="2.0", id=req.id, result=result.model_dump(exclude_none=True)
    ).model_dump(exclude_none=True)
