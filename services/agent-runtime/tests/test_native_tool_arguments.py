"""tests/test_native_tool_arguments.py —— 原生 Function Calling 工具入参容错回归测试。"""

from types import SimpleNamespace
from typing import Any

import pytest

from personal_agent.conversation.model.gateway import (
    ModelContext,
    ToolCallDecision,
)
from personal_agent.conversation.model.live_model import LiveModel


class _FakeClient:
    def __init__(self, responses: list[Any]) -> None:
        self._responses = list(responses)
        self.chat = SimpleNamespace(
            completions=SimpleNamespace(create=self._create)
        )

    def _create(self, **_kwargs: Any) -> Any:
        return self._responses.pop(0)


def _chat_response(call_id: str, name: str, arguments: Any) -> Any:
    tc = SimpleNamespace(
        id=call_id,
        type="function",
        function=SimpleNamespace(name=name, arguments=arguments),
    )
    msg = SimpleNamespace(content=None, tool_calls=[tc])
    return SimpleNamespace(choices=[SimpleNamespace(message=msg, finish_reason="tool_calls")])


def _ctx() -> ModelContext:
    return ModelContext(
        taskGoal="测试工具调用入参容错",
        visibleCapabilities=["filesystem_list", "skill_search", "file_write"],
    )


@pytest.mark.parametrize("raw_args", ["", "   ", None, "null"])
def test_native_tool_call_empty_or_null_arguments_become_empty_dict(raw_args: Any):
    model = LiveModel(
        model="gpt-test",
        client=_FakeClient([_chat_response("c-empty", "skill_search", raw_args)]),
        api_protocol="chat_completions",
    )

    decision = model.decide(_ctx())

    assert isinstance(decision, ToolCallDecision)
    assert decision.invalid_arguments_observation() is None
    assert decision.capability == "skill_search"
    assert decision.arguments == {}


def test_native_tool_call_accepts_dict_and_double_encoded_json():
    model_dict = LiveModel(
        model="gpt-test",
        client=_FakeClient(
            [_chat_response("c-dict", "filesystem_list", {"rootId": "workspace"})]
        ),
        api_protocol="chat_completions",
    )
    decision_dict = model_dict.decide(_ctx())
    assert isinstance(decision_dict, ToolCallDecision)
    assert decision_dict.invalid_arguments_observation() is None
    assert decision_dict.arguments == {"rootId": "workspace"}

    model_double = LiveModel(
        model="gpt-test",
        client=_FakeClient(
            [
                _chat_response(
                    "c-double",
                    "filesystem_list",
                    '"{\\"rootId\\": \\"workspace\\"}"',
                )
            ]
        ),
        api_protocol="chat_completions",
    )
    decision_double = model_double.decide(_ctx())
    assert isinstance(decision_double, ToolCallDecision)
    assert decision_double.invalid_arguments_observation() is None
    assert decision_double.arguments == {"rootId": "workspace"}


@pytest.mark.parametrize(
    "bad_args",
    [
        "{not_json",
        '{"path":"a.txt","content":"partial',
        '{"timeoutMs": NaN}',
        '["not", "an", "object"]',
    ],
)
def test_native_tool_call_still_rejects_corrupt_or_truncated_json(bad_args: str):
    model = LiveModel(
        model="gpt-test",
        client=_FakeClient([_chat_response("c-bad", "file_write", bad_args)]),
        api_protocol="chat_completions",
    )

    decision = model.decide(_ctx())

    assert isinstance(decision, ToolCallDecision)
    obs = decision.invalid_arguments_observation()
    assert obs is not None and not obs.ok
    assert obs.payload["code"] == "INVALID_ARGUMENT"
    assert "不是合法 JSON" in obs.payload["reason"]
