"""OpenAI Chat Completions API 专属适配器：请求构造、流式 chunk 消费与响应解析。"""

from __future__ import annotations

from collections.abc import Callable
from types import SimpleNamespace
from typing import Any

from pydantic import ValidationError

from personal_agent.conversation.model.decision_normalizer import (
    extract_python_code,
    extract_thinking_from_text,
    normalize_raw_decision,
    should_heal_to_code_interpreter,
)
from personal_agent.conversation.model.gateway import (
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
    FINISH_TASK_TOOL_NAME,
    _describe,
    _emit_reply_prefix,
    _fallback_emit_reply,
    _format_validation_error,
    _item_field,
    _native_decision,
    build_tools,
    render_messages,
)
from personal_agent.conversation.model.responses_adapter import (
    consume_responses_events,
)
from personal_agent.shared import emit_thinking_chunks


def consume_chat_stream(
    stream: Any,
    on_thinking: ThinkingSink | None,
    on_reply: ReplySink | None = None,
) -> tuple[Any, int, int]:
    """消费流式响应，抽取思维链与正文增量，并聚合组装出最终响应。"""
    if hasattr(stream, "get_final_response"):
        final_response = stream.get_final_response()
        thinking_chunks, reply_chars = consume_responses_events(
            stream, on_thinking, on_reply
        )
        return final_response, thinking_chunks, reply_chars

    thinking_chunks = 0
    reply_chars = 0
    accumulated_content: list[str] = []
    accumulated_reasoning: list[str] = []
    accumulated_tool_calls: dict[int, dict[str, str]] = {}
    finish_reason = None
    for chunk in stream:
        choices = getattr(chunk, "choices", [])
        if not choices:
            continue
        choice = choices[0]
        if getattr(choice, "finish_reason", None):
            finish_reason = choice.finish_reason
        delta = getattr(choices[0], "delta", None)
        if delta is None:
            continue
        reasoning_delta = (
            getattr(delta, "reasoning_content", None)
            or getattr(delta, "reasoning", None)
            or getattr(delta, "reasoning_summary_text", None)
        )
        if getattr(delta, "reasoning_content", None) is not None:
            accumulated_reasoning.append(delta.reasoning_content)
        if reasoning_delta and on_thinking is not None:
            on_thinking(reasoning_delta)
            thinking_chunks += 1

        if getattr(delta, "content", None):
            accumulated_content.append(delta.content)
        if getattr(delta, "tool_calls", None):
            for tc in delta.tool_calls:
                idx = getattr(tc, "index", 0)
                if idx not in accumulated_tool_calls:
                    accumulated_tool_calls[idx] = {
                        "id": "",
                        "name": "",
                        "arguments": "",
                    }
                if getattr(tc, "id", None):
                    accumulated_tool_calls[idx]["id"] = tc.id
                func = getattr(tc, "function", None)
                if func:
                    if getattr(func, "name", None):
                        accumulated_tool_calls[idx]["name"] += func.name
                    if getattr(func, "arguments", None):
                        accumulated_tool_calls[idx]["arguments"] += func.arguments
                        # finish_task 的 reply 边到边抽：name 没拼齐前先只累积
                        if (
                            on_reply is not None
                            and accumulated_tool_calls[idx]["name"]
                            == FINISH_TASK_TOOL_NAME
                        ):
                            reply_chars = _emit_reply_prefix(
                                accumulated_tool_calls[idx]["arguments"],
                                reply_chars,
                                on_reply,
                            )
    if accumulated_tool_calls and finish_reason is None:
        raise ModelCallFailed(
            "output_truncated: Chat Completions 工具调用流未收到完成状态"
        )
    tool_calls_list = []
    for idx in sorted(accumulated_tool_calls.keys()):
        tc_data = accumulated_tool_calls[idx]
        tool_calls_list.append(
            SimpleNamespace(
                id=tc_data["id"],
                type="function",
                function=SimpleNamespace(
                    name=tc_data["name"],
                    arguments=tc_data["arguments"],
                ),
            )
        )
    complete_message = SimpleNamespace(
        role="assistant",
        content="".join(accumulated_content) if accumulated_content else None,
        reasoning_content=(
            "".join(accumulated_reasoning) if accumulated_reasoning else None
        ),
        tool_calls=tool_calls_list if tool_calls_list else None,
    )
    final_completion = SimpleNamespace(
        choices=[SimpleNamespace(message=complete_message, finish_reason=finish_reason)]
    )
    return final_completion, thinking_chunks, reply_chars


def parse_chat_completions(
    response: Any, context: ModelContext | None = None
) -> ModelDecision:
    """从 Chat Completions response 中分流解析出 ModelDecision。"""
    if isinstance(response, dict):
        choices = response.get("choices", None)
    else:
        choices = getattr(response, "choices", None)
    if not choices or not isinstance(choices, list):
        raise ModelCallFailed("模型响应中缺少 choices 列表")
    finish_reason = _item_field(choices[0], "finish_reason")
    if finish_reason == "length":
        raise ModelCallFailed("output_truncated: Chat Completions 达到输出 token 上限")
    if finish_reason == "content_filter":
        raise ModelCallFailed("Chat Completions 输出被内容过滤")
    message = _item_field(choices[0], "message")
    if message is None:
        raise ModelCallFailed("模型响应 choices[0] 中缺少 message")

    content = _item_field(message, "content")
    tool_calls = _item_field(message, "tool_calls")
    if tool_calls:
        calls = []
        replay_calls = []
        for call in tool_calls:
            function = _item_field(call, "function")
            call_id = _item_field(call, "id")
            name = _item_field(function, "name")
            arguments = _item_field(function, "arguments")
            calls.append((call_id, name, arguments))
            replay_calls.append(
                {
                    "id": call_id,
                    "type": "function",
                    "function": {"name": name, "arguments": arguments or ""},
                }
            )
        assistant: dict[str, Any] = {
            "role": "assistant",
            "content": content,
            "tool_calls": replay_calls,
        }
        reasoning = _item_field(message, "reasoning_content")
        if isinstance(reasoning, str):
            assistant["reasoning_content"] = reasoning
        return _native_decision(assistant, calls)

    if not isinstance(content, str) or not content.strip():
        raise ModelCallFailed("模型没有给出文本输出或工具调用")

    text = content.strip()
    raw: Any = None
    try:
        raw = safe_parse_model_json(text)
        raw = normalize_raw_decision(raw, context=context, raw_text=text)
        if isinstance(raw, dict) and "kind" in raw:
            return DECISION_ADAPTER.validate_python(raw)
    except ValidationError as val_err:
        raise ModelCallFailed(
            _format_validation_error(val_err, raw, text)
        ) from val_err
    except Exception:  # noqa: BLE001, S110
        pass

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

    return SummaryDecision(
        kind="summary",
        reply=text,
        facts=[],
    )


def decide_chat_completions(
    model: str,
    client: Any,
    context: ModelContext,
    *,
    reasoning_summary: bool,
    on_thinking: ThinkingSink | None = None,
    on_reply: ReplySink | None = None,
    on_response: Callable[[Any], None] | None = None,
) -> ModelDecision:
    """执行一次 Chat Completions API 决策请求并解析为 ModelDecision。"""
    messages = render_messages(context)
    tools = build_tools(context.visibleCapabilities)
    enable_reasoning = (
        context.profile.reasoningSummary
        if context.profile and context.profile.reasoningSummary is not None
        else reasoning_summary
    )
    streamed_chunks = 0
    reply_chars = 0
    try:
        if enable_reasoning:
            stream_res = client.chat.completions.create(
                model=model,
                messages=messages,
                tools=tools,
                stream=True,
            )
            if hasattr(stream_res, "__enter__"):
                with stream_res as stream:
                    response, streamed_chunks, reply_chars = consume_chat_stream(
                        stream, on_thinking, on_reply
                    )
            else:
                response, streamed_chunks, reply_chars = consume_chat_stream(
                    stream_res, on_thinking, on_reply
                )
        else:
            response = client.chat.completions.create(
                model=model,
                messages=messages,
                tools=tools,
            )
    except ModelCallFailed:
        raise
    except Exception as e:
        raise ModelCallFailed(f"模型调用失败: {_describe(e)}") from e

    if on_response is not None:
        on_response(response)
    decision = parse_chat_completions(response, context=context)
    if (
        streamed_chunks == 0
        and on_thinking is not None
        and getattr(decision, "thinking", None)
    ):
        emit_thinking_chunks(decision.thinking, on_thinking, 0.02)
    _fallback_emit_reply(decision, reply_chars, on_reply)
    return decision
