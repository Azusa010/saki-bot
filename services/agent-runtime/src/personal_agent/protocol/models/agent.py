from typing import Annotated, Any, Literal, Self

from pydantic import ConfigDict, Field, model_validator

from .common import JsonRpcError, ProtocolModel
from .host import CapabilityId

# ---- agent.run_task：TS → Python 触发一个任务 ----
AGENT_RUN_TASK = "agent.run_task"
OCCURRED_AT_PATTERN = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$"


class PlanStepDto(ProtocolModel):
    description: str = Field(min_length=1)
    capability: CapabilityId | None = None


class RunTaskEvent(ProtocolModel):
    type: str = Field(min_length=1)
    payload: Any
    occurredAt: str = Field(min_length=1, pattern=OCCURRED_AT_PATTERN)


class SummaryFact(ProtocolModel):
    text: str = Field(min_length=1)
    pageRefs: list[Annotated[int, Field(ge=1)]]


class RunTaskCompleted(ProtocolModel):
    status: Literal["completed"]
    # reply 是这一轮要说给用户的话：进 task_completed 事件与 completed 回包，
    # 是 UI 上助手气泡的正文。facts 是带页码引用的证据，零工具轮次允许为空。
    reply: str = Field(min_length=1)
    facts: list[SummaryFact]
    events: list[RunTaskEvent]


class RunTaskFailed(ProtocolModel):
    status: Literal["failed"]
    reason: str = Field(min_length=1)
    events: list[RunTaskEvent]


RunTaskResult = Annotated[
    RunTaskCompleted | RunTaskFailed, Field(discriminator="status")
]


class RunTaskResponse(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(min_length=1)
    result: RunTaskResult | None = None
    error: JsonRpcError | None = None

    @model_validator(mode="after")
    def check_exactly_one(self) -> Self:
        if (self.result is None) == (self.error is None):
            raise ValueError("result and error must not be present at the same time")
        return self


# ---- agent.make_plan：TS → Python 索要一份计划 ----
# 计划由 Python 产出（File Boundaries 第 140 行的 planning.py），但判定权在 Main：
# SEC-003 说 Main 是唯一 Permission Authority，所以计划回传后由 Main 持久化，
# 并作为 ActionAlignment 的比对基准。
AGENT_MAKE_PLAN = "agent.make_plan"


class Turn(ProtocolModel):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1)


class ProfileDto(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    name: str = Field(min_length=1, max_length=40)
    persona: str = Field(default="", max_length=2000)
    reasoningSummary: bool | None = None


class MakePlanParams(ProtocolModel):
    taskId: str = Field(min_length=1)
    goal: str = Field(min_length=1)
    history: list[Turn] = Field(default_factory=list)
    profile: ProfileDto | None = None


class RunTaskParams(ProtocolModel):
    taskId: str = Field(min_length=1)
    goal: str = Field(min_length=1)
    plan: list[PlanStepDto] = Field(min_length=1)
    history: list[Turn] = Field(default_factory=list)
    profile: ProfileDto | None = None


class RunTaskRequest(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(min_length=1)
    method: Literal["agent.run_task"]
    params: RunTaskParams


class MakePlanResult(ProtocolModel):
    # 至少一步：空计划会让 Main 侧的 ActionAlignment 没有比对基准。
    steps: list[PlanStepDto] = Field(min_length=1)


class MakePlanRequest(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(min_length=1)
    method: Literal["agent.make_plan"]
    params: MakePlanParams


class MakePlanResponse(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(min_length=1)
    result: MakePlanResult | None = None
    error: JsonRpcError | None = None

    @model_validator(mode="after")
    def check_exactly_one(self) -> Self:
        if (self.result is None) == (self.error is None):
            raise ValueError("result and error must not be present at the same time")
        return self


# ---- agent.stream：TS → Python 触发一个事件 ----
AGENT_STREAM = "agent.stream"


class AgentStreamEvent(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    kind: Literal["event"]
    taskId: str = Field(min_length=1)
    event: RunTaskEvent


class AgentStreamThinking(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    kind: Literal["thinking"]
    taskId: str = Field(min_length=1)
    delta: str = Field(min_length=1)


class AgentStreamReply(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    kind: Literal["reply"]
    taskId: str = Field(min_length=1)
    delta: str = Field(min_length=1)


AgentStreamParams = Annotated[
    AgentStreamEvent | AgentStreamThinking | AgentStreamReply,
    Field(discriminator="kind"),
]


class AgentStreamNotification(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    jsonrpc: Literal["2.0"]
    method: Literal["agent.stream"]
    params: AgentStreamParams


# ---- agent.run_workflow：TS → Python 触发一个确定性工作流 ----
AGENT_RUN_WORKFLOW = "agent.run_workflow"


class RunWorkflowParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    taskId: str = Field(min_length=1)
    workflowId: str = Field(min_length=1)
    inputs: dict[str, Any] = Field(default_factory=dict)


class RunWorkflowRequest(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(min_length=1)
    method: Literal["agent.run_workflow"]
    params: RunWorkflowParams


class RunWorkflowResponse(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(min_length=1)
    result: RunTaskResult | None = None
    error: JsonRpcError | None = None

    @model_validator(mode="after")
    def check_exactly_one(self) -> Self:
        if (self.result is None) == (self.error is None):
            raise ValueError("result and error must not be present at the same time")
        return self
