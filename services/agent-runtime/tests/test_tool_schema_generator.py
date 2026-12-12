from typing import Any, get_args

from personal_agent.conversation.model.tool_schema_generator import (
    LOCAL_TOOL_SCHEMAS,
    PROPERTY_DESCRIPTIONS,
    TOOL_DESCRIPTIONS,
    TOOL_PARAM_MODELS,
    generate_all_tool_schemas,
    generate_local_tool_schemas,
    generate_tool_schema,
)
from personal_agent.protocol.models import CapabilityId


def _walk_schema_nodes(node: Any):
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from _walk_schema_nodes(value)
    elif isinstance(node, list):
        for item in node:
            yield from _walk_schema_nodes(item)


def test_generator_covers_all_capability_ids():
    all_caps = get_args(CapabilityId)
    assert set(TOOL_PARAM_MODELS.keys()) == set(all_caps)
    assert set(TOOL_DESCRIPTIONS.keys()) == set(all_caps)

    schemas = generate_all_tool_schemas()
    assert set(schemas.keys()) == set(all_caps)


def test_generated_schema_structure():
    schemas = generate_all_tool_schemas()
    for cap, tool in schemas.items():
        assert tool["type"] == "function"
        fn = tool["function"]
        assert fn["name"] == cap
        assert isinstance(fn["description"], str) and len(fn["description"]) > 0
        params = fn["parameters"]
        assert params["type"] == "object"
        assert "properties" in params
        assert "title" not in params  # 顶层 title 冗余清理
        assert "additionalProperties" not in params


def test_generated_parameters_match_model():
    schema = generate_tool_schema("scheduler_create")
    fn = schema["function"]
    props = fn["parameters"]["properties"]
    assert "remindAt" in props
    assert "message" in props
    assert "ISO-8601" in props["remindAt"]["description"]
    assert fn["parameters"]["required"] == ["remindAt", "message"]


def test_generated_terminal_execute_schema():
    schema = generate_tool_schema("terminal_execute")
    fn = schema["function"]
    props = fn["parameters"]["properties"]
    assert "command" in props
    assert "cwd" in props
    assert "timeoutMs" in props
    assert "command" in fn["parameters"]["required"]


def test_generated_schemas_flatten_nullable_anyof_and_null_defaults():
    all_schemas = {
        **generate_all_tool_schemas(),
        **generate_local_tool_schemas(),
    }
    for cap, tool in all_schemas.items():
        params = tool["function"]["parameters"]
        for node in _walk_schema_nodes(params):
            any_of = node.get("anyOf")
            if isinstance(any_of, list):
                assert {"type": "null"} not in any_of, (
                    f"{cap} schema still exposes null branch in anyOf: {node}"
                )
            if "default" in node:
                assert node["default"] is not None, (
                    f"{cap} schema still exposes default=null: {node}"
                )

    # 验证可选字段被扁平化为标准单类型
    term_props = generate_tool_schema("terminal_execute")["function"]["parameters"][
        "properties"
    ]
    assert term_props["cwd"]["type"] == "string"
    assert term_props["timeoutMs"]["type"] == "integer"
    assert "anyOf" not in term_props["cwd"]
    assert "anyOf" not in term_props["timeoutMs"]


def test_property_descriptions_are_all_strings():
    for cap, props in PROPERTY_DESCRIPTIONS.items():
        for field_name, desc in props.items():
            assert isinstance(desc, str) and desc.strip(), (
                f"PROPERTY_DESCRIPTIONS[{cap!r}][{field_name!r}] must be a non-empty str"
            )

    todo_props = LOCAL_TOOL_SCHEMAS["todo_update"]["function"]["parameters"][
        "properties"
    ]
    assert isinstance(todo_props["todos"]["description"], str)
