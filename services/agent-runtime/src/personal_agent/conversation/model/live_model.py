"""LiveModel —— 双协议真实模型统一门面（OpenAI Responses API / Chat Completions API）。

与 ScriptedModel 的分工：ScriptedModel 是 CI 默认实现（CON-006：CI 不得依赖
真实随机模型或付费 API），LiveModel 只在显式配了 OPENAI_MODEL 时才挂上。
两者都实现 ModelGateway，engine 分不出差别；差别在记账——LiveModel 额外实现
UsageReporting，收尾时会往事件流里落一条 model_usage。

API Key 只由 openai SDK 自己从环境变量读，这里不碰、不打印、不进日志。
"""

from __future__ import annotations

import logging
import os
from typing import TYPE_CHECKING, Any

from personal_agent.conversation.model.chat_adapter import (
    consume_chat_stream,
    decide_chat_completions,
    parse_chat_completions,
)
from personal_agent.conversation.model.gateway import (
    ModelCallFailed,
    ModelContext,
    ModelDecision,
    ModelUsage,
    ReplySink,
    ThinkingSink,
)
from personal_agent.conversation.model.message_renderer import (
    DECISION_ADAPTER,
    DECISION_SCHEMA,
    FINISH_TASK_SCHEMA,
    FINISH_TASK_TOOL_NAME,
    INSTRUCTIONS,
    TOOL_SCHEMAS,
    TOOL_SPECS,
    _as_int,
    _describe,
    _emit_reply_prefix,
    _fallback_emit_reply,
    _format_validation_error,
    _item_field,
    _native_decision,
    _native_outputs,
    _observation_turns,
    _reject_json_constant,
    _render_observation,
    _render_responses_input,
    _tool_output,
    build_tools,
    compose_instructions,
    render_input,
    render_messages,
)
from personal_agent.conversation.model.responses_adapter import (
    consume_responses_events,
    decide_responses,
    parse_responses,
)

if TYPE_CHECKING:
    from openai import OpenAI

log = logging.getLogger("personal_agent")

LIVE_MODEL_ENV = "OPENAI_MODEL"
LIVE_REASONING_SUMMARY_ENV = "OPENAI_REASONING_SUMMARY"
LIVE_API_PROTOCOL_ENV = "OPENAI_API_PROTOCOL"


class LiveModel:
    """双协议模型网关（支持 OpenAI Responses API 与 Chat Completions API）。

    client 不传就在第一次 decide 时现建（openai.OpenAI() 自己读 OPENAI_API_KEY）：
    构造期不碰网络与密钥，进程启动、握手、ping 都不受模型配置影响，
    配错了也只是这次任务失败，不是整个 runtime 起不来。
    """

    def __init__(
        self,
        model: str,
        client: Any | None = None,
        reasoning_summary: bool | None = None,
        api_protocol: str | None = None,
    ) -> None:
        self._model = model
        self._client: Any | None = client

        if reasoning_summary is None:
            self._reasoning_summary = os.environ.get(
                LIVE_REASONING_SUMMARY_ENV, ""
            ).lower() in ("1", "yes", "true")
        else:
            self._reasoning_summary = reasoning_summary

        if api_protocol is None:
            self._api_protocol = (
                os.environ.get(LIVE_API_PROTOCOL_ENV, "responses").strip().lower()
            )
        else:
            self._api_protocol = api_protocol.strip().lower()

        self._input_tokens = 0
        self._output_tokens = 0
        self._calls = 0

    def decide(
        self,
        context: ModelContext,
        on_thinking: ThinkingSink | None = None,
        on_reply: ReplySink | None = None,
    ) -> ModelDecision:
        client = self._client_or_create()
        if self._api_protocol == "chat_completions":
            return self._decide_chat_completions(client, context, on_thinking, on_reply)
        return self._decide_responses(client, context, on_thinking, on_reply)

    def _decide_responses(
        self,
        client: Any,
        context: ModelContext,
        on_thinking: ThinkingSink | None = None,
        on_reply: ReplySink | None = None,
    ) -> ModelDecision:
        return decide_responses(
            self._model,
            client,
            context,
            reasoning_summary=self._reasoning_summary,
            on_thinking=on_thinking,
            on_reply=on_reply,
            on_response=self._account,
        )

    def _decide_chat_completions(
        self,
        client: Any,
        context: ModelContext,
        on_thinking: ThinkingSink | None = None,
        on_reply: ReplySink | None = None,
    ) -> ModelDecision:
        return decide_chat_completions(
            self._model,
            client,
            context,
            reasoning_summary=self._reasoning_summary,
            on_thinking=on_thinking,
            on_reply=on_reply,
            on_response=self._account,
        )

    def usage_snapshot(self) -> ModelUsage | None:
        """还没调过模型就返回 None：没花 token 的任务不该凭空多一条零用量事件。"""
        if self._calls == 0:
            return None
        return ModelUsage(
            model=self._model,
            inputTokens=self._input_tokens,
            outputTokens=self._output_tokens,
            calls=self._calls,
        )

    def _client_or_create(self) -> OpenAI | None:
        if self._client is not None:
            return self._client
        try:
            from openai import OpenAI
        except ImportError as e:  # pragma: no cover - 依赖缺失时给出人话
            raise ModelCallFailed(f"openai SDK 不可用: {e}") from e
        try:
            self._client = OpenAI()
        except Exception as e:
            raise ModelCallFailed(f"模型客户端建不起来: {_describe(e)}") from e
        return self._client

    def _account(self, response: Any) -> None:
        """记账。兼容 Responses API 与 Chat Completions。"""
        usage = getattr(response, "usage", None)
        self._calls += 1
        if usage is None:
            return
        prompt_tokens = getattr(usage, "prompt_tokens", None)
        if prompt_tokens is None:
            prompt_tokens = getattr(usage, "input_tokens", 0)
        completion_tokens = getattr(usage, "completion_tokens", None)
        if completion_tokens is None:
            completion_tokens = getattr(usage, "output_tokens", 0)
        self._input_tokens += _as_int(prompt_tokens)
        self._output_tokens += _as_int(completion_tokens)

    def _parse(
        self, response: Any, context: ModelContext | None = None
    ) -> ModelDecision:
        """根据响应结构自动分流解析为 ModelDecision。"""
        if hasattr(response, "output_text") or (
            isinstance(response, dict) and "output_text" in response
        ):
            return parse_responses(response, context=context)
        return parse_chat_completions(response, context=context)


__all__ = [
    "DECISION_ADAPTER",
    "DECISION_SCHEMA",
    "FINISH_TASK_SCHEMA",
    "FINISH_TASK_TOOL_NAME",
    "INSTRUCTIONS",
    "LIVE_API_PROTOCOL_ENV",
    "LIVE_MODEL_ENV",
    "LIVE_REASONING_SUMMARY_ENV",
    "TOOL_SCHEMAS",
    "TOOL_SPECS",
    "LiveModel",
    "_as_int",
    "_describe",
    "_emit_reply_prefix",
    "_fallback_emit_reply",
    "_format_validation_error",
    "_item_field",
    "_native_decision",
    "_native_outputs",
    "_observation_turns",
    "_reject_json_constant",
    "_render_observation",
    "_render_responses_input",
    "_tool_output",
    "build_tools",
    "compose_instructions",
    "consume_chat_stream",
    "consume_responses_events",
    "decide_chat_completions",
    "decide_responses",
    "parse_chat_completions",
    "parse_responses",
    "render_input",
    "render_messages",
]
