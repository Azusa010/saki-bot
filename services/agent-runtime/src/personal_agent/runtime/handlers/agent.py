"""智能体任务与工作流 RPC 处理器：make_plan、run_task、run_workflow。"""

from __future__ import annotations

import inspect
import os
import uuid
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from personal_agent.conversation import Observation, ToolCallDecision
from personal_agent.conversation.ledger import MainEventLedger
from personal_agent.conversation.loop.strategy import DynamicLedgerStrategy
from personal_agent.conversation.model.gateway import ModelCallFailed, ToolCallItem
from personal_agent.conversation.planning.planner import DeterministicPlanner, Planner
from personal_agent.conversation.planning.planning import PlanError, PlanStep
from personal_agent.conversation.sidecar import (
    RejectionCircuitBreaker,
    SidecarLlmClient,
    StreamBarrier,
    intercept_query_memories,
)
from personal_agent.conversation.subagent import (
    SubagentPool,
    create_default_prototypes,
)
from personal_agent.conversation.subagent.runner import SubagentRunner
from personal_agent.conversation.topics import ThreeTierRetriever, TopicSwitchHandler
from personal_agent.conversation.windows import SlidingWindowLedger, TimeGatekeeper
from personal_agent.protocol.models import (
    HostExecuteToolParams,
    MakePlanParams,
    MakePlanResult,
    ProfileDto,
    Request,
    Response,
    RunTaskFailed,
    RunTaskParams,
    RunWorkflowParams,
    Turn,
)
from personal_agent.runtime.container import (
    PLAN_MODEL_FAILED,
    PLAN_NOT_BUILDABLE,
    RUNTIME_MODEL_NOT_CONFIGURED,
    WORKFLOW_NOT_FOUND,
    WORKFLOW_REGISTRY,
    RuntimeDeps,
    _stream_emitter,
    build_error,
    log,
)
from personal_agent.shared.budget import Budget
from personal_agent.workflow.executor import WorkflowExecutor
from personal_agent.workflow.golden_path import WorkflowPlanError


def _invoke_planner(
    planner: Planner,
    goal: str,
    visible: list[str],
    history: Sequence[Turn],
    on_thinking: Callable[[str], None] | None,
    profile: ProfileDto | None,
    user_memories: Sequence[str],
) -> list[PlanStep]:
    """兼容完整 Planner 契约与测试中仅接收基础参数的最小 FakePlanner。"""
    sig = inspect.signature(planner.plan)
    accepts_var_kw = any(
        p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()
    )
    kwargs: dict[str, Any] = {}
    if (accepts_var_kw or "on_thinking" in sig.parameters) and on_thinking is not None:
        kwargs["on_thinking"] = on_thinking
    if (accepts_var_kw or "profile" in sig.parameters) and profile is not None:
        kwargs["profile"] = profile
    if (accepts_var_kw or "user_memories" in sig.parameters) and user_memories:
        kwargs["user_memories"] = user_memories
    return planner.plan(goal, visible, history, **kwargs)


def handle_make_plan(req: Request, deps: RuntimeDeps | None = None) -> dict:
    """产出一份计划回给 Main。"""
    try:
        params = MakePlanParams.model_validate(req.params)
    except ValidationError:
        return build_error(
            req.id, "PROTOCOL_INVALID_REQUEST", "make_plan 参数不符合契约"
        )

    visible = [c.name for c in deps.capabilities] if deps is not None else []
    planner = deps.planner_factory() if deps is not None else DeterministicPlanner()
    emitter = _stream_emitter(deps, params.taskId)
    memories = intercept_query_memories(params.goal)
    try:
        steps = _invoke_planner(
            planner=planner,
            goal=params.goal,
            visible=visible,
            history=params.history,
            on_thinking=emitter.thinking if emitter is not None else None,
            profile=params.profile,
            user_memories=memories,
        )
    except PlanError as e:
        return build_error(req.id, PLAN_NOT_BUILDABLE, str(e))
    except ModelCallFailed as e:
        return build_error(req.id, PLAN_MODEL_FAILED, e.reason)
    except Exception:  # noqa: BLE001
        log.exception("agent.make_plan 未预期异常 (id=%s)", req.id)
        return build_error(req.id, "RUNTIME_INTERNAL", "运行时内部错误")
    # exclude_none 必须一路带到底：摘要那一步的 capability 是 None，
    # 而 zod 的 optional 不收 null，漏剔就是两端判定相反的契约漂移。
    result = MakePlanResult(steps=[s.model_dump(exclude_none=True) for s in steps])
    return Response(
        jsonrpc="2.0", id=req.id, result=result.model_dump(exclude_none=True)
    ).model_dump(exclude_none=True)


def handle_run_task(req: Request, deps: RuntimeDeps | None = None) -> dict:
    try:
        params = RunTaskParams.model_validate(req.params)
    except ValidationError:
        return build_error(
            req.id, "PROTOCOL_INVALID_REQUEST", "run_task 参数不符合契约"
        )

    if deps is None or deps.model_factory is None:
        return build_error(
            req.id, RUNTIME_MODEL_NOT_CONFIGURED, "运行时未配置模型，无法执行任务"
        )

    visible_capabilities = [c.name for c in deps.capabilities]
    emitter = _stream_emitter(deps, params.taskId)
    barrier = (
        deps.sidecar_barrier_factory()
        if deps.sidecar_barrier_factory is not None
        else StreamBarrier()
    )
    if params.taskId not in deps.circuit_breakers:
        deps.circuit_breakers[params.taskId] = RejectionCircuitBreaker(
            task_id=params.taskId
        )
    cb = deps.circuit_breakers[params.taskId]
    sidecar_llm = (
        deps.sidecar_llm_factory()
        if deps.sidecar_llm_factory is not None
        else SidecarLlmClient()
    )

    task_model = deps.model_factory()

    harness_dir = Path(
        os.environ.get("PERSONAL_AGENT_HARNESS_DIR", Path.home() / ".my_agent_harness")
    )
    memory_dir = harness_dir / "memory"
    epochs_dir = harness_dir / "epochs"
    ledger_path = os.environ.get(
        "PERSONAL_AGENT_LEDGER_PATH",
        str(harness_dir / "logs" / "main_session_events.jsonl"),
    )

    def tool_executor(
        capability: str,
        arguments: dict,
    ) -> Observation | None:
        param = HostExecuteToolParams(
            capability=capability, arguments=arguments, callId=uuid.uuid4().hex
        )
        return deps.channel.call_host(params=param)

    ledger = MainEventLedger(log_file=ledger_path)
    sliding_window = SlidingWindowLedger(ledger=ledger)
    time_gatekeeper = TimeGatekeeper(sliding_window)
    topic_handler = TopicSwitchHandler(window=sliding_window, epochs_dir=epochs_dir)
    retriever = ThreeTierRetriever(memory_dir=memory_dir, ledger=ledger)
    prototypes = create_default_prototypes(
        default_traces_dir=harness_dir / "subagent_traces"
    )
    subagent_pool = SubagentPool(prototypes=prototypes, ledger=ledger)
    subagent_runner = SubagentRunner(
        pool=subagent_pool, model=task_model, tool_executor=tool_executor
    )

    local_executor = create_local_executor(topic_handler, retriever, subagent_runner)
    sys_index = retriever.get_system_index()
    memories = [sys_index] if sys_index else []

    extra_kwargs: dict[str, Any] = {}
    if isinstance(deps.strategy, DynamicLedgerStrategy):
        extra_kwargs["sliding_window"] = sliding_window
        extra_kwargs["time_gatekeeper"] = time_gatekeeper
        extra_kwargs["local_executor"] = local_executor
    try:
        outcome = deps.strategy.execute(
            model=task_model,
            channel=deps.channel,
            goal=params.goal,
            visible_capabilities=visible_capabilities,
            plan=params.plan,
            history=params.history or [],
            profile=params.profile,
            budget=Budget(),
            stream=emitter,
            planner=deps.planner_factory(),
            user_memories=memories,
            sidecar_barrier=barrier,
            circuit_breaker=cb,
            sidecar_llm=sidecar_llm,
            **extra_kwargs,
        )
    except Exception:  # noqa: BLE001
        log.exception("agent.run_task 未预期异常 (id=%s)", req.id)
        return build_error(req.id, "RUNTIME_INTERNAL", "运行时内部错误")
    finally:
        if barrier is not None:
            try:
                barrier.close()
            except Exception:  # noqa: BLE001, S110
                pass
        try:
            if deps.model_factory is not None:
                from personal_agent.conversation.pipeline import (
                    run_task_memory_pipeline,
                )

                run_task_memory_pipeline(harness_dir=harness_dir, model=task_model)
        except Exception as e:  # noqa: BLE001
            log.warning("后台长程记忆流水线执行异常: %s", e)

    # 任务失败是正常回包（不是异常），必须显式记一条：否则 MODEL_CALL_FAILED
    # 这类原因只会出现在 tasks.reason 里，日志侧完全看不见。
    if isinstance(outcome, RunTaskFailed):
        log.error("任务失败 task=%s reason=%s", params.taskId, outcome.reason)

    return Response(jsonrpc="2.0", id=req.id, result=outcome.model_dump()).model_dump(
        exclude_none=True
    )


def handle_run_workflow(req: Request, deps: RuntimeDeps | None = None) -> dict:
    """执行确定性业务工作流。"""
    try:
        params = RunWorkflowParams.model_validate(req.params)
    except ValidationError:
        return build_error(
            req.id, "PROTOCOL_INVALID_REQUEST", "run_workflow 参数不符合契约"
        )

    builder = WORKFLOW_REGISTRY.get(params.workflowId)
    if builder is None:
        return build_error(
            req.id, WORKFLOW_NOT_FOUND, f"未知工作流: {params.workflowId}"
        )

    if deps is None or deps.channel is None:
        return build_error(
            req.id, "RUNTIME_INTERNAL", "运行时未配置通道，无法执行工作流"
        )

    visible_capabilities = [c.name for c in deps.capabilities]
    try:
        workflow = builder(visible_capabilities)
    except WorkflowPlanError as e:
        return build_error(req.id, PLAN_NOT_BUILDABLE, str(e))

    emitter = _stream_emitter(deps, params.taskId)
    executor = WorkflowExecutor(
        channel=deps.channel,
        stream=emitter,
    )

    try:
        outcome = executor.execute(workflow, inputs=params.inputs)
    except Exception:  # noqa: BLE001
        log.exception("agent.run_workflow 未预期异常 (id=%s)", req.id)
        return build_error(req.id, "RUNTIME_INTERNAL", "运行时内部错误")

    return Response(
        jsonrpc="2.0", id=req.id, result=outcome.model_dump(exclude_none=True)
    ).model_dump(exclude_none=True)


def create_local_executor(
    topic_handler: TopicSwitchHandler,
    retriever: ThreeTierRetriever,
    subagent_runner: SubagentRunner | None = None,
) -> Callable[[ToolCallDecision | ToolCallItem], Observation | None]:
    """创建一个本地执行器，直接调用 topic_handler 和 retriever 执行工具调用决策或工具调用项。"""

    def local_executor(decision: ToolCallDecision | ToolCallItem) -> Observation | None:
        cap = decision.capability
        args = decision.arguments

        if cap == "archive_current_topic_and_switch":
            # 归档当前话题并切换到新话题
            old_topic_summary = str(args.get("old_topic_summary"))
            new_topic_intent = str(args.get("new_topic_intent"))
            switch_user_seq_id = args.get("switch_user_seq_id")
            result = topic_handler.archive_current_topic_and_switch(
                old_topic_summary=old_topic_summary,
                new_topic_intent=new_topic_intent,
                switch_user_seq_id=switch_user_seq_id,
            )
            return Observation(
                callId=decision.callId,
                capability=cap,
                ok=result.success,
                payload=result.model_dump(exclude_none=True),
            )
        if cap == "read_memory_topic":
            topic_name = str(args.get("topic_name"))
            try:
                result = retriever.read_memory_topic(topic_name=topic_name)
            except FileNotFoundError as e:
                return Observation(
                    callId=decision.callId,
                    capability=cap,
                    ok=False,
                    payload={"error": str(e)},
                )
            return Observation(
                callId=decision.callId,
                capability=cap,
                ok=True,
                payload={"result": result},
            )
        if cap == "search_raw_events":
            query = str(args.get("query"))
            limit = int(args.get("limit", 10))
            result = retriever.search_raw_events(query=query, limit=limit)
            return Observation(
                callId=decision.callId,
                capability=cap,
                ok=True,
                payload={"result": [event.model_dump() for event in result]},
            )
        if cap == "spawn_subagent":
            if subagent_runner is None:
                return Observation(
                    callId=decision.callId,
                    capability=cap,
                    ok=False,
                    payload={"error": "Subagent runner not available"},
                )
            role = str(args.get("role"))
            goal = str(args.get("goal"))
            prototype = str(args.get("prototype", "general"))
            specific_instructions = args.get("specific_instructions")
            allowed_tools = args.get("allowed_tools", [])
            result = subagent_runner.run(
                role=role,
                goal=goal,
                prototype=prototype,
                specific_instructions=specific_instructions,
                allowed_tools=allowed_tools,
            )
            return Observation(
                callId=decision.callId,
                capability=cap,
                ok=result.status == "completed",
                payload=result.model_dump(exclude_none=True),
            )
        return None

    return local_executor
