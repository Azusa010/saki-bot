"""runtime 依赖装配容器、错误构造与主循环入口。"""

from __future__ import annotations

import json
import logging
import os
import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field

from personal_agent.conversation.loop.strategy import (
    AgentStrategy,
    ClassicStrategy,
    DynamicLedgerStrategy,
    PlanAndExecuteStrategy,
)
from personal_agent.conversation.model.gateway import ModelGateway
from personal_agent.conversation.model.live_model import LIVE_MODEL_ENV, LiveModel
from personal_agent.conversation.model.live_planner import LivePlanner
from personal_agent.conversation.planning.planner import DeterministicPlanner, Planner
from personal_agent.conversation.sidecar import (
    RejectionCircuitBreaker,
    SidecarLlmClient,
    StreamBarrier,
)
from personal_agent.observability.emitter import StderrEmitter
from personal_agent.observability.logging_setup import (
    configure_logging,
    install_exception_hooks,
)
from personal_agent.protocol.models import CapabilityDescriptor, ServerInfo
from personal_agent.shared.host_channel import HostChannel
from personal_agent.shared.stream import StreamEmitter
from personal_agent.testing.mock_model import (
    ScriptedModel,
    ScriptLoadError,
    load_script,
)
from personal_agent.workflow.definition import WorkflowDefinition
from personal_agent.workflow.golden_path import build_golden_path_workflow

SERVER_INFO = ServerInfo(name="personal-agent-runtime", version="0.1.0")

# 没配模型（OPENAI_MODEL 与 PERSONAL_AGENT_SCRIPT 都没有）时代码走这里。
# 这种进程握手与 ping 都正常，只在收到 agent.run_task 时回这个码，
# 而不是拿一个空脚本的 ScriptedModel 去跑然后立即耗尽。
# 剧本读坏了也归这一类（TASK-013 的既有行为）：起不来的进程比缺模型更难排查。
RUNTIME_MODEL_NOT_CONFIGURED = "RUNTIME_MODEL_NOT_CONFIGURED"

# 计划建不出来：握手时下发的能力清单缺了计划需要的能力。
# 与 RUNTIME_MODEL_NOT_CONFIGURED 同一条规矩：Python 单侧产生的码不进
# packages/protocol 的 ERROR_CODE 注册表，TS 侧只把它当不透明字符串透传。
PLAN_NOT_BUILDABLE = "PLAN_NOT_BUILDABLE"

# 剧本路径从这个环境变量读。与 DEP-012 的 OPENAI_MODEL 同构：
# 默认不配，要用就显式开启。
SCRIPT_ENV = "PERSONAL_AGENT_SCRIPT"

PLAN_MODEL_FAILED = "PLAN_MODEL_FAILED"

WORKFLOW_NOT_FOUND = "WORKFLOW_NOT_FOUND"

KNOWLEDGE_SEARCH = "knowledge.search"

USER_MEMORY_SEARCH = "user_memory.search"

# 策略环境变量。不配时默认 dynamic_ledger（Live 模式）。
STRATEGY_ENV = "PERSONAL_AGENT_STRATEGY"

WORKFLOW_REGISTRY: dict[str, Callable[[Sequence[str]], WorkflowDefinition]] = {
    "golden_path": build_golden_path_workflow,
}


@dataclass
class RuntimeDeps:
    """一个进程一份。channel 与 model_factory 是造 engine 的原料，capabilities 是会话状态。

    engine 与 ContextManager 不放这儿：ContextManager 持有 observations，
    跨任务复用会把上一个任务的观察串进来，所以每次 run_task 现场构造。

    存工厂而不是存 model 实例，是同一条理由：ScriptedModel 持有 _cursor，
    一个实例跑第二个任务时剧本已经用完了。REQ-010 要求连跑 20 次。
    """

    channel: HostChannel
    model_factory: Callable[[], ModelGateway] | None = None
    planner_factory: Callable[[], Planner] = DeterministicPlanner
    strategy: AgentStrategy = field(default_factory=ClassicStrategy)
    capabilities: list[CapabilityDescriptor] = field(default_factory=list)
    # 出口 stdout
    notify: Callable[[dict], None] | None = None
    sidecar_barrier_factory: Callable[[], StreamBarrier] | None = None
    sidecar_llm_factory: Callable[[], SidecarLlmClient] | None = None
    circuit_breakers: dict[str, RejectionCircuitBreaker] = field(default_factory=dict)


def _stream_emitter(deps: RuntimeDeps | None, task_id: str) -> StreamEmitter | None:
    """没接实时通道就返回 None——「不接线 = 一条通知都不发」。"""
    if deps is None or deps.notify is None:
        return None
    return StreamEmitter(deps.notify, task_id)


def build_error(req_id, code: str, message: str) -> dict:
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}


# ====== I/O 层 ========
def write(msg: dict) -> None:
    sys.stdout.write(json.dumps(msg, ensure_ascii=False) + "\n")
    sys.stdout.flush()


STDERR_EMITTER = StderrEmitter()


def _setup_logging() -> logging.Logger:
    logger = logging.getLogger("personal_agent")
    logger.propagate = False
    configure_logging(
        STDERR_EMITTER,
        level=os.environ.get("PERSONAL_AGENT_LOG_LEVEL", "INFO").upper(),
        target=logger,
    )
    return logger


log = _setup_logging()


def resolve_model_factory() -> Callable[[], ModelGateway] | None:
    """按环境变量决定这个进程用哪个 ModelGateway，工厂每次调用都造一个新实例。

    优先级：OPENAI_MODEL> PERSONAL_AGENT_SCRIPT（剧本，CI 默认）。
    两个都配了就取真模型——配 OPENAI_MODEL 是显式动作，剧本是给 CI 与 E2E 用的；
    反过来静默降级成演一遍剧本，会让人以为真模型跑通了。
    """
    live_model = os.environ.get(LIVE_MODEL_ENV)
    if live_model:
        # 这里不建 client、不校验 API Key：构造期碰网络会让握手与 ping 一起受牵连，
        # 配错了只是这次任务收成 MODEL_CALL_FAILED（LiveModel 自己兜）。
        return lambda: LiveModel(model=live_model)

    script_path = os.environ.get(SCRIPT_ENV)
    if not script_path:
        return None

    try:
        decisions = load_script(script_path)
    except ScriptLoadError as e:
        log.warning("剧本不可用，本进程不配模型: %s", e)
        return None

    def factory() -> ModelGateway:
        return ScriptedModel(decisions)

    return factory


def resolve_planner_factory() -> Callable[[], Planner]:
    live_model = os.environ.get(LIVE_MODEL_ENV)
    if live_model:
        return lambda: LivePlanner(model=live_model)
    return DeterministicPlanner


def resolve_strategy() -> AgentStrategy:
    """按环境变量决定策略。

    优先级：
    - PERSONAL_AGENT_SCRIPT → ClassicStrategy（保持现有确定性行为）
    - OPENAI_MODEL + PERSONAL_AGENT_STRATEGY=react → ReActStrategy
    - OPENAI_MODEL + PERSONAL_AGENT_STRATEGY=plan_execute → PlanAndExecuteStrategy
    - OPENAI_MODEL（默认）→ DynamicLedgerStrategy
    """
    # 剧本模式一律走 Classic：确定性行为由 engine.py 保证
    if os.environ.get(SCRIPT_ENV):
        return ClassicStrategy()

    strategy_name = os.environ.get(STRATEGY_ENV, "dynamic_ledger ").strip().lower()
    if strategy_name == "react":
        from personal_agent.conversation.loop.strategy import ReActStrategy

        return ReActStrategy()
    if strategy_name == "plan_execute":
        return PlanAndExecuteStrategy()
    return DynamicLedgerStrategy()


def _force_utf8_stdio() -> None:
    """stdin/stdout 一律按 UTF-8 编解码。

    非 UTF-8 区域（CI 是 en-US，默认 cp1252）下，含中文的握手报文会在
    sys.stdin.readline 里抛 UnicodeDecodeError 直接打死进程——握手报文带
    中文能力描述时必现。JSON-RPC 是按行分帧的文本协议，两端说好的一直是
    UTF-8；靠区域设置兜底等于把协议编码交给宿主机。
    """
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is not None:
            reconfigure(encoding="utf-8")


def _build_default_deps(channel: HostChannel) -> RuntimeDeps:
    return RuntimeDeps(
        channel=channel,
        model_factory=resolve_model_factory(),
        planner_factory=resolve_planner_factory(),
        strategy=resolve_strategy(),
        notify=write,
    )


def run(channel: HostChannel | None = None) -> None:
    import personal_agent.runtime as runtime_pkg

    if channel is None:
        _force_utf8_stdio()
    restore_hooks = install_exception_hooks(STDERR_EMITTER)
    try:
        ch = (
            channel
            if channel is not None
            else HostChannel(readline=sys.stdin.readline, write_msg=write)
        )
        deps = _build_default_deps(ch)
        ch.set_request_handler(lambda r: runtime_pkg.dispatch(r, deps))
        log.info("runtime started")
        while True:
            line = ch.next_line()
            # readline() 在 EOF 时返回空字符串，不是 None。判 is None 的话这个
            # break 永远不触发：stdin 关闭后 next_line() 一直返回 ''，
            # handle_line('') 返回 None 不写任何东西，进程 100% CPU 忙等死循环。
            if not line:
                break
            resp = runtime_pkg.handle_line(line, deps)
            if resp is not None:
                write(resp)
    finally:
        restore_hooks()
    log.info("runtime stopped (stdin EOF)")


def main() -> None:
    run()
