"""OpenAI Responses API 专属适配器：请求构造、SSE 流消费与响应解析。"""

from __future__ import annotations

import json
import sys
import time
from collections.abc import Callable
from typing import Any
from urllib.parse import urlsplit

from pydantic import ValidationError

from personal_agent.conversation.instructions import (
    INSTRUCTIONS,
    compose_instructions,
)
from personal_agent.conversation.model.decision_normalizer import (
    extract_python_code,
    extract_thinking_from_text,
    normalize_raw_decision,
    should_heal_to_code_interpreter,
)
from personal_agent.conversation.model.gateway import (
    BatchToolCallDecision,
    ModelCallFailed,
    ModelContext,
    ModelDecision,
    ReplySink,
    SummaryDecision,
    ThinkingSink,
    ToolCallDecision,
)
from personal_agent.conversation.model.json_parser import safe_parse_model_json
from personal_agent.conversation.model.message_renderer import (
    DECISION_ADAPTER,
    DECISION_SCHEMA,
    FINISH_TASK_SCHEMA,
    FINISH_TASK_TOOL_NAME,
    _describe,
    _emit_reply_prefix,
    _fallback_emit_reply,
    _format_validation_error,
    _item_field,
    _native_decision,
    _render_responses_input,
    build_tools,
)
from personal_agent.shared import emit_thinking_chunks


def build_responses_params(
    model: str, client: Any, context: ModelContext
) -> dict[str, Any]:
    """构造 Responses API 请求参数。"""
    if context.systemPrompt:
        instructions = context.systemPrompt
    else:
        instructions = compose_instructions(INSTRUCTIONS, context.profile)
    params: dict[str, Any] = {
        "model": model,
        "instructions": instructions,
        "input": _render_responses_input(context),
        "store": False,
    }
    if context.visibleCapabilities or isinstance(params["input"], list):
        tools = (
            build_tools(context.visibleCapabilities)
            if context.visibleCapabilities
            else [FINISH_TASK_SCHEMA]
        )
        params["tools"] = [
            {"type": "function", **tool["function"], "strict": False}
            for tool in tools
        ]
        params["instructions"] += (
            "\n以上 JSON 决策格式仅用于文本回退。请优先通过 API 的原生工具发起调用，"
            "收到其他工具结果后，单独调用 finish_task 提交最终回复。"
        )
        if urlsplit(str(getattr(client, "base_url", ""))).hostname == "api.openai.com":
            params["include"] = ["reasoning.encrypted_content"]
    else:
        params["text"] = {
            "format": {
                "type": "json_schema",
                "name": "model_decision",
                "strict": False,
                "schema": DECISION_SCHEMA,
            }
        }
    return params


def consume_responses_events(
    stream: Any,
    on_thinking: ThinkingSink | None,
    on_reply: ReplySink | None,
) -> tuple[int, int]:
    """消费 Responses API 事件流：转发思维增量，并从 finish_task 参数增量抽取正文。

    返回 (thinking_chunks, reply_chars)。
    """
    thinking_chunks = 0
    reply_chars = 0
    call_names: dict[str, str] = {}
    args_buffers: dict[str, str] = {}
    for event in stream:
        ev_type = getattr(event, "type", "")
        if ev_type in (
            "response.reasoning_summary_text.delta",
            "response.reasoning_text.delta",
            "response.reasoning.delta",
        ):
            delta = getattr(event, "delta", "")
            if delta and on_thinking is not None:
                on_thinking(delta)
                thinking_chunks += 1
                if thinking_chunks % 15 == 0:
                    sys.stderr.write(
                        f"[LIVE_MODEL] 决策思考流式生成中... ({thinking_chunks} chunks)\n"
                    )
                    sys.stderr.flush()
        elif not ev_type:
            delta = getattr(event, "reasoning_content", None) or getattr(
                event, "reasoning", None
            )
            if delta and on_thinking is not None:
                on_thinking(delta)
                thinking_chunks += 1
        elif ev_type == "response.output_item.added":
            item = getattr(event, "item", None)
            if item is not None and getattr(item, "type", "") == "function_call":
                call_names[getattr(item, "id", "") or ""] = (
                    getattr(item, "name", "") or ""
                )
        elif ev_type == "response.function_call_arguments.delta":
            item_id = getattr(event, "item_id", "") or ""
            if call_names.get(item_id) != FINISH_TASK_TOOL_NAME:
                continue
            buffer = args_buffers.get(item_id, "") + (
                getattr(event, "delta", "") or ""
            )
            args_buffers[item_id] = buffer
            reply_chars = _emit_reply_prefix(buffer, reply_chars, on_reply)
    return thinking_chunks, reply_chars


def parse_responses(
    response: Any, context: ModelContext | None = None
) -> ModelDecision:
    """从 Responses API response 中解析并验证 ModelDecision。"""
    status = _item_field(response, "status")
    if status == "incomplete":
        reason = _item_field(_item_field(response, "incomplete_details"), "reason")
        if reason == "max_output_tokens":
            raise ModelCallFailed("output_truncated: Responses API 达到输出 token 上限")
        raise ModelCallFailed(f"Responses API 输出未完成: {reason or '未知原因'}")
    if status in ("failed", "cancelled"):
        raise ModelCallFailed(f"Responses API 未完成请求: {status}")
    output = _item_field(response, "output") or []
    calls = [
        (
            _item_field(item, "call_id"),
            _item_field(item, "name"),
            _item_field(item, "arguments"),
        )
        for item in output
        if _item_field(item, "type") == "function_call"
    ]
    if calls:
        assistant = [
            item
            if isinstance(item, dict)
            else item.model_dump(mode="json", exclude_none=True)
            for item in output
            if _item_field(item, "type") in ("reasoning", "message", "function_call")
        ]
        return _native_decision(assistant, calls)

    text = (
        response.get("output_text")
        if isinstance(response, dict)
        else getattr(response, "output_text", None)
    )
    if not isinstance(text, str) or not text.strip():
        raise ModelCallFailed("模型没有给出文本输出（output_text 为空）")

    # 1. 优先检测当前处于代码执行阶段、且直接输出 Python 脚本或代码块的情况
    if should_heal_to_code_interpreter(context):
        extracted = extract_python_code(text)
        if extracted:
            is_json_decision = False
            try:
                parsed_test = json.loads(text)
                if isinstance(parsed_test, dict) and parsed_test.get("kind") in (
                    "tool_call",
                    "summary",
                    "step_complete",
                    "replan",
                    "batch_tool_call",
                ):
                    is_json_decision = True
            except (json.JSONDecodeError, ValueError, TypeError):
                pass
            if not is_json_decision:
                return ToolCallDecision(
                    kind="tool_call",
                    callId="call-1",
                    capability="code_interpreter",
                    arguments={"code": extracted},
                    thinking=extract_thinking_from_text(text),
                )

    raw = safe_parse_model_json(text)
    raw = normalize_raw_decision(raw, context=context, raw_text=text)
    try:
        return DECISION_ADAPTER.validate_python(raw)
    except ValidationError as e:
        if should_heal_to_code_interpreter(context):
            extracted = extract_python_code(text)
            if extracted:
                return ToolCallDecision(
                    kind="tool_call",
                    callId="call-1",
                    capability="code_interpreter",
                    arguments={"code": extracted},
                    thinking=extract_thinking_from_text(text),
                )
        raise ModelCallFailed(_format_validation_error(e, raw, text)) from e


def _log_decision_summary(decision: ModelDecision) -> None:
    if isinstance(decision, ToolCallDecision):
        sys.stderr.write(f"[LIVE_MODEL] 决策: 调用工具 {decision.capability}\n")
    elif isinstance(decision, BatchToolCallDecision):
        caps = [t.capability for t in decision.calls]
        sys.stderr.write(f"[LIVE_MODEL] 决策: 批量调用工具 {caps}\n")
    elif isinstance(decision, SummaryDecision):
        sys.stderr.write(
            f"[LIVE_MODEL] 决策: 任务完成 (facts: {len(decision.facts)})\n"
        )
    else:
        sys.stderr.write(f"[LIVE_MODEL] 决策: {type(decision).__name__}\n")
    sys.stderr.flush()


def decide_responses(
    model: str,
    client: Any,
    context: ModelContext,
    *,
    reasoning_summary: bool,
    on_thinking: ThinkingSink | None = None,
    on_reply: ReplySink | None = None,
    on_response: Callable[[Any], None] | None = None,
) -> ModelDecision:
    """执行一次 OpenAI Responses API 决策请求并解析为 ModelDecision。"""
    params = build_responses_params(model, client, context)
    enable_reasoning = (
        context.profile.reasoningSummary
        if context.profile and context.profile.reasoningSummary is not None
        else reasoning_summary
    )
    t0 = time.time()
    sys.stderr.write(
        f"\n[LIVE_MODEL] >>> 正在请求模型决策 (model={model}, enable_reasoning={enable_reasoning})...\n"
    )
    sys.stderr.flush()
    try:
        if enable_reasoning:
            with client.responses.stream(
                **params,
                reasoning={"summary": "auto"},
            ) as stream:
                streamed_chunks, reply_chars = consume_responses_events(
                    stream, on_thinking, on_reply
                )
                response = stream.get_final_response()
        else:
            response = client.responses.create(**params)
            streamed_chunks = 0
            reply_chars = 0
    except ModelCallFailed:
        raise
    except Exception as e:
        sys.stderr.write(f"[LIVE_MODEL] xxx 模型调用异常: {_describe(e)}\n")
        sys.stderr.flush()
        raise ModelCallFailed(f"模型调用失败: {_describe(e)}") from e

    elapsed = time.time() - t0
    sys.stderr.write(f"[LIVE_MODEL] <<< 模型响应接收完成，耗时 {elapsed:.2f}s\n")
    sys.stderr.flush()

    if on_response is not None:
        on_response(response)
    decision = parse_responses(response, context=context)
    _log_decision_summary(decision)
    if (
        streamed_chunks == 0
        and on_thinking is not None
        and getattr(decision, "thinking", None)
    ):
        emit_thinking_chunks(decision.thinking, on_thinking, 0.02)
    _fallback_emit_reply(decision, reply_chars, on_reply)
    return decision
