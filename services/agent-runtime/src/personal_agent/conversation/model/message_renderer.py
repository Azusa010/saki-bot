"""Prompt、消息列表、观测记录与 Tool Schemas 拼装纯函数集。"""

from __future__ import annotations

import json
from collections.abc import Iterator, Sequence
from itertools import groupby
from typing import Any

from pydantic import TypeAdapter, ValidationError

from personal_agent.conversation.instructions import (
    INSTRUCTIONS,
    compose_instructions,
)
from personal_agent.conversation.model.gateway import (
    BatchToolCallDecision,
    ModelCallFailed,
    ModelContext,
    ModelDecision,
    NativeToolTurn,
    Observation,
    ReplanDecision,
    ReplySink,
    StepCompleteDecision,
    SummaryDecision,
    ToolCallDecision,
    ToolCallItem,
)
from personal_agent.conversation.model.reply_stream import extract_streamed_reply
from personal_agent.conversation.model.tool_schema_generator import (
    LOCAL_TOOL_DESCRIPTIONS,
    LOCAL_TOOL_SCHEMAS,
    generate_all_tool_schemas,
)
from personal_agent.shared import emit_thinking_chunks

DECISION_ADAPTER: TypeAdapter[ModelDecision] = TypeAdapter(ModelDecision)
DECISION_SCHEMA: dict[str, Any] = DECISION_ADAPTER.json_schema()

# 向后兼容说明书（供文字提示与既有测试使用）
TOOL_SPECS: dict[str, str] = {
    "filesystem_list": (
        '列出指定授权根目录下的文件与子目录条目。参数 {"rootId": "<授权根标识，workspace>", '
        '"path": "<可选子目录路径，深入遍历子目录>"}'
    ),
    "read_document": (
        '多格式统一文档读取器，提取逐页文本并支持分页与字符限制。参数 {"path": "<文档相对路径>", '
        '"fileType": "<可选 auto/pdf/docx/pptx/xlsx/text>", "pageStart": <可选起始页，默认1>, '
        '"pageEnd": <可选终止页>, "maxCharsPerPage": <可选每页字符上限，默认4000>}'
    ),
    "filesystem_create_dir": '在授权根目录下创建新目录。参数 {"path": "<目标目录绝对路径>"}',
    "filesystem_move": '在授权根内移动或重命名文件/目录。参数 {"source": "<源绝对路径>", "target": "<目标绝对路径>"}',
    "scheduler_create": '创建定时提醒任务。参数 {"remindAt": "<ISO-8601 UTC 时间>", "message": "<提醒内容>"}',
    "notification_send": '向宿主桌面发送即时通知。参数 {"reminderId": "<提醒记录ID>"}',
    "terminal_execute": (
        '在安全受限环境下执行终端命令行。参数 {"command": "<命令行文本>", '
        '"cwd": "<可选工作目录>", "timeoutMs": <可选超时毫秒>}'
    ),
    "knowledge_search": (
        '在本地知识库中进行混合语义检索与关键词检索。参数 {"query": "<查询文本>", '
        '"topK": <可选返回条数，默认5>}'
    ),
    "user_memory_search": (
        '在长期用户记忆中检索相关事实、偏好与历史经历。参数 {"query": "<查询文本>", '
        '"topK": <可选返回条数，默认5>, "category": <可选分类>, "person": <可选人物>}'
    ),
    "viking_read_l0": (
        '读取 Viking 维基条目的 L0 摘要 (.abstract)。参数 {"uri": "<viking:// URI>"}'
    ),
    "viking_read_l1": (
        '读取 Viking 维基目录的 L1 概览 (.overview)。参数 {"uri": "<viking:// URI>"}'
    ),
    "viking_read_l2": (
        '读取 Viking 维基条目的 L2 全文 (*.md)。参数 {"uri": "<viking:// URI>"}'
    ),
    "viking_write_l2": (
        '写入或更新 Viking 维基条目的 L2 全文 (*.md)。参数 {"uri": "<viking:// URI>", "content": "<Markdown文本>"}'
    ),
    "code_interpreter": (
        "在隔离沙盒内运行 Python 代码，用于复杂数据计算、代码推理与自适应热修。"
        '参数 {"code": "<Python代码>", "timeoutMs": <可选超时毫秒数>, "saveArtifacts": <可选布尔>}'
    ),
    "file_search": (
        '跨平台文件/内容检索。参数 {"pattern": "<检索模式>", "searchMode": <可选"filename"|"content_plain"|"content_regex">, "relativeRoot": <可选子路径>, "maxMatches": <可选最大匹配数>}'
    ),
    "skill_search": (
        '按关键词检索可用 Skills 目录。参数 {"query": <可选查询关键词>, "tag": <可选标签>, "maxResults": <可选返回条数>}'
    ),
    "skill_read": (
        '按需加载指定 Skill 的完整说明正文。参数 {"name": "<技能唯一名称>"}'
    ),
    "web_search": (
        "使用 Tavily 搜索引擎执行实时网络搜索，返回结构化网页标题、链接、摘要及答案。"
        '参数 {"query": "<查询关键词>", "maxResults": <可选返回条数，默认5>, '
        '"searchDepth": <可选"basic"|"advanced">, "includeAnswer": <可选布尔，默认false>}'
    ),
    "web_fetch": (
        "按 URL 抓取公开网页正文，适合阅读搜索结果中的具体链接。"
        '参数 {"url": "<网页URL>", "maxChars": <可选最大字符数，默认32000>, '
        '"extract": <可选"readable"|"raw">, "timeoutMs": <可选超时毫秒数，默认30000>}'
    ),
    "file_read": (
        '读取指定文件内容，支持行号分页与行号前缀。参数 {"path": "<文件相对路径>", "startLine": <可选起始行>, "endLine": <可选结束行>}'
    ),
    "file_write": (
        '在工作区内写入或完全覆盖文件。参数 {"path": "<文件相对路径>", "content": "<文件内容>"}'
    ),
    "file_edit": (
        '在现有文件中进行精准单块局部修改，Old String 必须全局唯一。参数 {"path": "<文件相对路径>", "oldString": "<待替换文本>", "newString": "<替换后文本>"}'
    ),
}

# 标准 OpenAI Function Calling 工具参数定义（由 Pydantic 契约模型动态推导生成，单一事实来源）
TOOL_SCHEMAS: dict[str, dict[str, Any]] = generate_all_tool_schemas()

FINISH_TASK_TOOL_NAME = "finish_task"

FINISH_TASK_SCHEMA: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": FINISH_TASK_TOOL_NAME,
        "description": "当已完成用户任务的所有必要步骤后调用此工具，提交最终回复给用户，并附带引用事实清单（如有）。",
        "parameters": {
            "type": "object",
            "properties": {
                "reply": {
                    "type": "string",
                    "description": "最终回复用户的自然语言文本内容",
                },
                "facts": {
                    "type": "array",
                    "description": (
                        "引用事实列表。若任务涉及文档提取与总结，必须通读所有已提取页面，提炼全面覆盖各页核心结论、关键指标、时间节点与里程碑的关键要点，每条要点附带准确非空的 pageRefs 页码列表（页码从 1 开始计数）；若非文档提取任务可为空。"
                        "【特别重要】：facts 只能包含从文档页面正文提炼出的事实知识。严禁在 facts 中放入任何工具执行状态或元说明（例如“已创建目录”、“已移动文件”、“已设置提醒”、“挑选了某文件”等，这些必须全部写在 reply 中，严禁作为 fact 放入 facts 列表）！"
                    ),
                    "items": {
                        "type": "object",
                        "properties": {
                            "text": {
                                "type": "string",
                                "description": "提取的事实内容陈述（包含具体关键数据、时间节点或里程碑）",
                            },
                            "pageRefs": {
                                "type": "array",
                                "items": {"type": "integer"},
                                "description": "引用的页码列表，页码从1开始计数，每条事实必须包含至少一个有效页码",
                            },
                        },
                        "required": ["text", "pageRefs"],
                    },
                },
            },
            "required": ["reply"],
        },
    },
}


def build_tools(visible_capabilities: Sequence[str]) -> list[dict[str, Any]]:
    """根据可见能力列表构造 tools 参数，并注入收尾工具 finish_task。"""
    tools = [TOOL_SCHEMAS[c] for c in visible_capabilities if c in TOOL_SCHEMAS]
    tools.append(FINISH_TASK_SCHEMA)
    tools.extend(LOCAL_TOOL_SCHEMAS.values())
    return tools


def _tool_output(observation: Observation) -> str:
    return json.dumps({**observation.payload, "ok": observation.ok}, ensure_ascii=False)


def _observation_turns(
    observations: Sequence[Observation],
) -> Iterator[tuple[NativeToolTurn | None, list[Observation]]]:
    for _, group in groupby(observations, key=lambda obs: id(obs._native_turn)):
        results = list(group)
        yield results[0]._native_turn, results


def _native_outputs(
    turn: NativeToolTurn, results: Sequence[Observation]
) -> Iterator[tuple[str, str]]:
    by_id = {obs._native_call_id: obs for obs in results}
    for call_id in turn.call_ids:
        observation = by_id.get(call_id)
        output = (
            _tool_output(observation)
            if observation is not None
            else '{"ok":false,"reason":"Tool result omitted from active context."}'
        )
        yield call_id, output


def render_messages(context: ModelContext) -> list[dict[str, Any]]:
    """把 ModelContext 投影为标准 Chat Completions 的 [system, user, assistant, tool] 消息列表。"""
    messages: list[dict[str, Any]] = []
    if context.systemPrompt:
        system_content = context.systemPrompt
    else:
        system_content = compose_instructions(INSTRUCTIONS, context.profile)
    messages.append({"role": "system", "content": system_content})
    for turn in context.history:
        messages.append({"role": turn.role, "content": turn.text})
    user_lines = [
        f"任务目标：{context.taskGoal}",
    ]
    if context.userMemories:
        user_lines.append("")
        user_lines.append("【相关用户记忆与偏好】：")
        for mem in context.userMemories:
            user_lines.append(f"- {mem}")
    user_lines.append("")
    user_lines.append(
        "本轮计划规划（可通过 todo_update 工具动态维护执行状态，按需推进、勾选或追加排错步骤）："
    )
    if not context.plan:
        user_lines.append("（空）")
    else:
        for index, step in enumerate(context.plan, start=1):
            if step.capability is None:
                user_lines.append(
                    f"{index}. {step.description}（不经工具，最后直接回复用户）"
                )
            else:
                user_lines.append(f"{index}. {step.description}（{step.capability}）")
    if context.progressDocument:
        user_lines.append("")
        user_lines.append(context.progressDocument)
    messages.append({"role": "user", "content": "\n".join(user_lines)})
    for turn, results in _observation_turns(context.observations):
        if turn is not None and isinstance(turn.assistant, dict):
            messages.append(turn.assistant)
            messages.extend(
                {"role": "tool", "tool_call_id": call_id, "content": output}
                for call_id, output in _native_outputs(turn, results)
            )
            continue
        for obs in results:
            messages.extend(
                [
                    {
                        "role": "assistant",
                        "tool_calls": [
                            {
                                "id": obs.callId,
                                "type": "function",
                                "function": {
                                    "name": obs.capability,
                                    "arguments": json.dumps(
                                        obs.arguments, ensure_ascii=False
                                    ),
                                },
                            }
                        ],
                    },
                    {
                        "role": "tool",
                        "tool_call_id": obs.callId,
                        "content": _tool_output(obs),
                    },
                ]
            )
    if context.statusBar:
        messages.append({"role": "user", "content": context.statusBar})

    if context.systemReminders:
        reminder_header = "<system-reminder>"
        reminder_footer = "</system-reminder>"
        for reminder in context.systemReminders:
            messages.append(
                {
                    "role": "user",
                    "content": f"{reminder_header}{reminder}{reminder_footer}",
                }
            )

    return messages


def _render_responses_input(context: ModelContext) -> str | list[dict[str, Any]]:
    turns = list(_observation_turns(context.observations))
    if not any(
        turn is not None and isinstance(turn.assistant, list) for turn, _ in turns
    ):
        return render_input(context)

    initial_context = context.model_copy(update={"systemReminders": []})
    items = [
        {
            "role": "user",
            "content": render_input(initial_context, include_observations=False),
        }
    ]
    for turn, results in turns:
        if turn is not None and isinstance(turn.assistant, list):
            items.extend(turn.assistant)
            items.extend(
                {"type": "function_call_output", "call_id": call_id, "output": output}
                for call_id, output in _native_outputs(turn, results)
            )
        else:
            items.append(
                {
                    "role": "user",
                    "content": "已发生的工具调用：\n"
                    + "\n".join(_render_observation(obs) for obs in results),
                }
            )
    items.extend(
        {"role": "user", "content": f"<system-reminder>{reminder}</system-reminder>"}
        for reminder in context.systemReminders
    )
    return items


def _item_field(item: Any, name: str) -> Any:
    return item.get(name) if isinstance(item, dict) else getattr(item, name, None)


def _reject_json_constant(value: str) -> Any:
    raise ValueError(f"Invalid JSON constant: {value}")


def _native_decision(
    assistant: dict[str, Any] | list[dict[str, Any]],
    calls: list[tuple[str, str, Any]],
) -> ModelDecision:
    call_ids = tuple(call_id for call_id, _, _ in calls)
    if any(not isinstance(call_id, str) or not call_id.strip() for call_id in call_ids):
        raise ModelCallFailed("工具调用缺少有效的 call ID")
    if len(set(call_ids)) != len(calls):
        raise ModelCallFailed("同一模型响应包含重复的工具 call ID")

    turn = NativeToolTurn(assistant=assistant, call_ids=call_ids)
    items: list[ToolCallItem] = []
    for call_id, name, raw_args in calls:
        if not isinstance(name, str) or not name.strip():
            raise ModelCallFailed("工具调用缺少函数名")
        error = None
        args: dict[str, Any] = {}
        try:
            parsed = json.loads(raw_args, parse_constant=_reject_json_constant)
            if not isinstance(parsed, dict):
                raise TypeError("Arguments must be a JSON object")
            args = parsed
        except (ValueError, TypeError):
            error = "工具入参不是合法 JSON 对象。请检查工具参数后重新调用。"

        if error is None and name in (
            FINISH_TASK_TOOL_NAME,
            "step_complete",
            "replan",
        ):
            if len(calls) > 1:
                error = f"请等待同批工具的结果后，单独调用 {name}。"
            else:
                try:
                    if name == FINISH_TASK_TOOL_NAME:
                        reply = args.get("reply")
                        if not isinstance(reply, str) or not reply.strip():
                            raise ValueError("Missing reply")
                        facts = args.get("facts", [])
                        return SummaryDecision(
                            kind="summary",
                            reply=reply,
                            facts=facts if isinstance(facts, list) else [],
                        )
                    if name == "step_complete":
                        return StepCompleteDecision(
                            kind="step_complete", result=args.get("result")
                        )
                    return ReplanDecision(kind="replan", reason=args.get("reason"))
                except ValueError:
                    error = f"{name} 缺少有效参数。请检查工具参数后重新调用。"

        item = (
            ToolCallDecision(
                kind="tool_call", callId=call_id, capability=name, arguments=args
            )
            if len(calls) == 1
            else ToolCallItem(callId=call_id, capability=name, arguments=args)
        )
        item._native_turn = turn
        item._native_call_id = call_id
        item._argument_error = error
        items.append(item)
    if isinstance(items[0], ToolCallDecision):
        return items[0]
    return BatchToolCallDecision(kind="batch_tool_call", calls=items)


def _render_observation(observation: Observation) -> str:
    payload = json.dumps(observation.payload, ensure_ascii=False)
    return (
        f"- {observation.capability} ok={observation.ok} "
        f"callId={observation.callId} 结果={payload}"
    )


def render_input(context: ModelContext, *, include_observations: bool = True) -> str:
    """向后兼容：保留对旧版单段 Prompt 渲染的支持。"""
    lines: list[str] = []
    if context.history:
        lines.append("之前的对话（供理解本轮目标中的指代）：")
        for turn in context.history:
            lines.append(f"[{turn.role}] {turn.text}")
        lines.append("")
    lines.append(f"任务目标：{context.taskGoal}")
    if context.userMemories:
        lines.append("")
        lines.append("【相关用户记忆与偏好】：")
        for mem in context.userMemories:
            lines.append(f"- {mem}")
    lines.append("")
    lines.append(
        "本轮任务规划（可通过 todo_update 工具动态维护执行状态，按需推进、勾选或追加排错步骤）："
    )
    if not context.plan:
        lines.append("（空）")
    for index, step in enumerate(context.plan, start=1):
        if step.capability is None:
            lines.append(f"{index}. {step.description}（不经工具，最后直接回复用户）")
        else:
            lines.append(f"{index}. {step.description}（{step.capability}）")
    if context.progressDocument:
        lines.append("")
        lines.append(context.progressDocument)
    lines.extend(["", "可用能力："])
    visible = [c for c in context.visibleCapabilities if c in TOOL_SPECS]
    if visible:
        lines.append("<available_capabilities>")
        lines.append("本轮可用能力：")
        for c in visible:
            lines.append(f"- {c}: {TOOL_SPECS[c]}")
        lines.append(f"{LOCAL_TOOL_DESCRIPTIONS}")
        lines.append("</available_capabilities>")
    if include_observations:
        lines.extend(["", "已发生的工具调用："])
        if not context.observations:
            lines.append("（还没有调用过任何工具）")
        lines.extend(_render_observation(obs) for obs in context.observations)
    if context.statusBar:
        lines.extend(["", context.statusBar])
    for reminder in context.systemReminders:
        lines.extend(["", f"<system-reminder>{reminder}</system-reminder>"])
    return "\n".join(lines)


def _emit_reply_prefix(
    args_buffer: str, emitted: int, on_reply: ReplySink | None
) -> int:
    """把 reply 字段的已到达前缀中新增部分推给 on_reply，返回新的已发长度。"""
    if on_reply is None:
        return emitted
    decoded = extract_streamed_reply(args_buffer)
    if len(decoded) > emitted:
        on_reply(decoded[emitted:])
        return len(decoded)
    return emitted


def _fallback_emit_reply(
    decision: ModelDecision, reply_chars: int, on_reply: ReplySink | None
) -> None:
    """流上没抽到正文增量（非流式调用 / 纯文本回复）时，按块补发完整 reply。"""
    if (
        reply_chars == 0
        and on_reply is not None
        and isinstance(decision, SummaryDecision)
    ):
        emit_thinking_chunks(decision.reply, on_reply, 0.02)


def _as_int(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        return 0
    return max(0, value)


def _describe(e: Exception) -> str:
    return f"{type(e).__name__}: {e}"


def _format_validation_error(
    e: ValidationError, raw: Any, raw_text: str, model_name: str = "ModelDecision"
) -> str:
    truncated_text = raw_text[:200] + ("..." if len(raw_text) > 200 else "")
    errors = []
    for err in e.errors():
        loc = ".".join(str(part) for part in err["loc"])
        msg = err["msg"]
        errors.append(f"字段 `{loc}`: {msg}")
    reasons = "\n- ".join(errors)
    try:
        raw_json = json.dumps(raw, ensure_ascii=False)
    except Exception:  # noqa: BLE001
        raw_json = str(raw)
    truncated_json = raw_json[:200] + ("..." if len(raw_json) > 200 else "")

    return (
        f"模型输出不符合 {model_name} 契约\n"
        f"校验失败原因：\n- {reasons}\n\n"
        f"解析后的结构：{truncated_json}\n"
        f"原始输出（截断）：{truncated_text}"
    )


__all__ = [
    "DECISION_ADAPTER",
    "DECISION_SCHEMA",
    "FINISH_TASK_SCHEMA",
    "FINISH_TASK_TOOL_NAME",
    "INSTRUCTIONS",
    "TOOL_SCHEMAS",
    "TOOL_SPECS",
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
    "render_input",
    "render_messages",
]
