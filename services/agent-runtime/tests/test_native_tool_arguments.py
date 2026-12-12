"""tests/test_native_tool_arguments.py —— 原生 Function Calling 工具入参容错回归测试。"""

import json
from types import SimpleNamespace
from typing import Any

import pytest

from personal_agent.conversation.model.gateway import (
    ModelCallFailed,
    ModelContext,
    Observation,
    ToolCallDecision,
)
from personal_agent.conversation.model.live_model import LiveModel


class _FakeClient:
    def __init__(self, responses: list[Any]) -> None:
        self._responses = list(responses)
        self.requests: list[dict[str, Any]] = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kwargs: Any) -> Any:
        self.requests.append(kwargs)
        response = self._responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


def _chat_response(call_id: str, name: str, arguments: Any) -> Any:
    tc = SimpleNamespace(
        id=call_id,
        type="function",
        function=SimpleNamespace(name=name, arguments=arguments),
    )
    msg = SimpleNamespace(content=None, tool_calls=[tc])
    return SimpleNamespace(
        choices=[SimpleNamespace(message=msg, finish_reason="tool_calls")]
    )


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
        {"nested": {"value": float("inf")}},
    ],
)
def test_native_tool_call_still_rejects_corrupt_or_truncated_json(bad_args: Any):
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


@pytest.mark.parametrize(
    "raw_args, streaming",
    [
        ({"rootId": "workspace"}, False),
        (json.dumps('{"rootId":"workspace"}'), False),
        ({"rootId": "workspace"}, True),
        (('{"rootId":', '"workspace"}'), True),
    ],
)
def test_chat_completions_replays_valid_json_object_strings(raw_args, streaming):
    if streaming:
        parts = raw_args if isinstance(raw_args, tuple) else (raw_args,)
        first = [
            SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        delta=SimpleNamespace(
                            tool_calls=[
                                SimpleNamespace(
                                    index=0,
                                    id="c-replay" if i == 0 else None,
                                    function=SimpleNamespace(
                                        name="filesystem_list" if i == 0 else None,
                                        arguments=part,
                                    ),
                                )
                            ]
                        ),
                        finish_reason="tool_calls" if i == len(parts) - 1 else None,
                    )
                ],
            )
            for i, part in enumerate(parts)
        ]
    else:
        first = _chat_response("c-replay", "filesystem_list", raw_args)
    client = _FakeClient([first, RuntimeError("stop after capturing next request")])
    model = LiveModel(
        model="gpt-test",
        client=client,
        api_protocol="chat_completions",
        reasoning_summary=streaming,
    )
    context = _ctx()
    decision = model.decide(context)
    assert isinstance(decision, ToolCallDecision)
    assert decision.arguments == {"rootId": "workspace"}
    observation = Observation(
        callId=decision.callId, capability=decision.capability, ok=True
    )
    observation._native_turn = decision._native_turn
    observation._native_call_id = decision._native_call_id
    context.observations.append(observation)

    with pytest.raises(ModelCallFailed, match="stop after capturing next request"):
        model.decide(context)
    replay = client.requests[1]["messages"][-2:]
    tool_call = replay[0]["tool_calls"][0]
    assert tool_call["id"] == replay[1]["tool_call_id"] == "c-replay"
    assert json.loads(tool_call["function"]["arguments"]) == {"rootId": "workspace"}


def test_responses_replays_dictionary_arguments_as_json_strings():
    output = [
        {
            "type": "function_call",
            "call_id": "c-responses",
            "name": "filesystem_list",
            "arguments": {"rootId": "workspace"},
        }
    ]
    client = _FakeClient([{"status": "completed", "output": output}])
    client.responses = SimpleNamespace(create=client._create)
    model = LiveModel(model="gpt-test", client=client, api_protocol="responses")
    decision = model.decide(_ctx())
    assert isinstance(decision, ToolCallDecision)
    assert decision._native_turn is not None
    assert (
        json.loads(decision._native_turn.assistant[0]["arguments"])
        == decision.arguments
    )
    assert output[0]["arguments"] == {"rootId": "workspace"}
