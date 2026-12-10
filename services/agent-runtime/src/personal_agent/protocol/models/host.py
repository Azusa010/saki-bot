from typing import Annotated, Any, Literal, Self

from pydantic import ConfigDict, Field, model_validator

from .common import JsonRpcError, ProtocolModel

# ---- host.execute_tool：Python → TS 的反向 RPC ----
HOST_EXECUTE_TOOL = "host.execute_tool"
HOST_CALL_ID_PATTERN = r"^call-[0-9]+$"

CapabilityId = Literal[
    "filesystem_list",
    "read_document",
    "filesystem_create_dir",
    "filesystem_move",
    "scheduler_create",
    "notification_send",
    "terminal_execute",
    "knowledge_search",
    "user_memory_search",
    "viking_read_l0",
    "viking_read_l1",
    "viking_read_l2",
    "viking_write_l2",
    "code_interpreter",
    "file_search",
    "skill_search",
    "skill_read",
    "web_search",
    "web_fetch",
    "file_read",
    "file_write",
    "file_edit",
]

CapabilityKind = Literal["READ", "WRITE"]
CapabilityExposure = Literal["direct", "deferred", "internal"]


class CapabilityDescriptor(ProtocolModel):
    name: CapabilityId
    kind: CapabilityKind
    description: str = Field(min_length=1)
    exposure: CapabilityExposure = "direct"


class HostExecuteToolParams(ProtocolModel):
    callId: str = Field(min_length=1)
    capability: CapabilityId
    arguments: dict[str, Any] = Field(default_factory=dict)


class HostExecuteToolResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: bool


class HostExecuteToolRequest(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(pattern=HOST_CALL_ID_PATTERN)
    method: Literal["host.execute_tool"]
    params: HostExecuteToolParams


class HostExecuteToolResponse(ProtocolModel):
    jsonrpc: Literal["2.0"]
    id: str = Field(pattern=HOST_CALL_ID_PATTERN)
    result: HostExecuteToolResult | None = None
    error: JsonRpcError | None = None

    @model_validator(mode="after")
    def check_exactly_one(self) -> Self:
        if (self.result is None) == (self.error is None):
            raise ValueError("result and error must not be present at the same time")
        return self


class CapabilityFailure(ProtocolModel):
    ok: Literal[False]
    code: str
    reason: str


# ---- PDF & Filesystem ----
class PdfEntry(ProtocolModel):
    name: str
    absolutePath: str
    modifiedAt: str
    sizeBytes: int = Field(ge=0)
    type: Literal["file", "directory"] = "file"


RootId = Literal["workspace"]


class FilesystemListParams(ProtocolModel):
    rootId: RootId
    path: str | None = None
    pattern: str | None = None


class FilesystemListResult(ProtocolModel):
    entries: list[PdfEntry]


class FilesystemCreateDirParams(ProtocolModel):
    path: str = Field(min_length=1)
    expected_parent_exists: bool | None = None


class FilesystemMoveParams(ProtocolModel):
    source: str = Field(min_length=1)
    target: str = Field(min_length=1)
    expected_source_exists: bool | None = None
    expected_source_is_file: bool | None = None
    expected_target_dir_exists: bool | None = None


class FilesystemCreateDirResult(ProtocolModel):
    ok: Literal[True]
    path: str = Field(min_length=1)
    created: bool


FilesystemCreateDirOutcome = Annotated[
    FilesystemCreateDirResult | CapabilityFailure, Field(discriminator="ok")
]


class FilesystemMoveResult(ProtocolModel):
    ok: Literal[True]
    source: str = Field(min_length=1)
    target: str = Field(min_length=1)


FilesystemMoveOutcome = Annotated[
    FilesystemMoveResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- read_document 统一文档读取规范 ----
DocumentFileType = Literal["auto", "pdf", "docx", "pptx", "xlsx", "text"]


class ReadDocumentParams(ProtocolModel):
    path: str = Field(min_length=1)
    fileType: DocumentFileType = "auto"
    pageStart: int = Field(default=1, ge=1)
    pageEnd: int | None = Field(default=None, ge=1)
    maxCharsPerPage: int = Field(default=4000, ge=1)


class DocumentPage(ProtocolModel):
    pageNumber: int = Field(ge=1)
    text: str
    truncated: bool = False


class ReadDocumentResult(ProtocolModel):
    ok: Literal[True]
    path: str | None = None
    totalPages: int = Field(ge=0)
    returnedPages: int = Field(ge=0)
    hasMore: bool
    nextPage: int | None = None
    pages: list[DocumentPage]


ReadDocumentOutcome = Annotated[
    ReadDocumentResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- scheduler.create（TASK-023）----
# Reminder 的四种状态，与 packages/protocol/schemas/scheduler.ts 的 ReminderStatus
# 及 reminders 表 CHECK 约束同源。scheduled=待触发；firing=触发中；fired=终态；
# failed=只允许显式重试。
ReminderStatus = Literal["scheduled", "firing", "fired", "failed"]


class SchedulerCreateParams(ProtocolModel):
    """remindAt 是模型把「今晚」解析后的具体时间（ISO-8601），message 是通知正文。

    契约层只钉形状；能否解析、是否在未来由 host 侧 binder 判定
    （REMINDER_TIME_IN_PAST），与 ReadDocumentParams 不校验路径越界同理。
    """

    model_config = ConfigDict(extra="allow")

    remindAt: str = Field(min_length=1)
    message: str = Field(min_length=1)
    expected_no_duplicate: bool | None = None


class SchedulerCreateResult(ProtocolModel):
    """created 区分「本次新建」与「命中同任务已有 Reminder 的幂等返回」。

    remindAt 是 binder 规范化后的 UTC ISO（毫秒三位 + Z），与 reminders.remind_at、
    批准面板展示的时间是同一个串。
    """

    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    reminderId: str = Field(min_length=1)
    remindAt: str = Field(min_length=1)
    status: ReminderStatus
    created: bool


SchedulerCreateOutcome = Annotated[
    SchedulerCreateResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- notification.send（TASK-024）----
# 与 packages/protocol/schemas/notification.ts 逐字段镜像。
class NotificationSendParams(ProtocolModel):
    """仅由持久化 Reminder 触发（PRD 3.2）：参数只有 reminderId 引用。

    通知正文来自落库的 reminders.message，模型传不进自由文本。存在性、归属、
    可触发状态、是否到点由 host 侧执行体判定（REMINDER_NOT_FOUND /
    REMINDER_NOT_DUE），与 SchedulerCreateParams 不校验时间语义同理。
    """

    model_config = ConfigDict(extra="allow")

    reminderId: str = Field(min_length=1)


class NotificationSendResult(ProtocolModel):
    """sent 区分「本次真的发送了」与「幂等命中已 fired 的 Reminder」。

    sentAt 是翻到 fired 的时刻（reminders.fired_at）。status 在 ok:true 时
    只会是 fired——发送失败走 CapabilityFailure（NOTIFICATION_SEND_FAILED），
    不伪造成功（US-06）。
    """

    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    reminderId: str = Field(min_length=1)
    status: ReminderStatus
    sentAt: str = Field(min_length=1)
    sent: bool


NotificationSendOutcome = Annotated[
    NotificationSendResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- terminal.execute ----
class TerminalExecuteParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    command: str = Field(min_length=1)
    cwd: str | None = None
    timeoutMs: int | None = Field(default=None, gt=0)
    expected_cwd_exists: bool | None = None


class TerminalExecuteResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    exitCode: int
    stdout: str
    stderr: str


TerminalExecuteOutcome = Annotated[
    TerminalExecuteResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- code_interpreter (Phase 4) ----
class CodeInterpreterParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    code: str = Field(min_length=1, description="待执行的 Python 代码")
    timeoutMs: int = Field(default=30000, gt=0, description="超时毫秒数，默认 30s")
    saveArtifacts: bool = Field(default=False, description="是否持久化产生的图表或文件")


class CodeInterpreterResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    exitCode: int
    stdout: str
    stderr: str
    artifacts: list[str] = Field(default_factory=list)
    truncated: bool | None = None


CodeInterpreterOutcome = Annotated[
    CodeInterpreterResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- file_search (Phase 4) ----
FileSearchMode = Literal["filename", "content_plain", "content_regex"]


class FileSearchParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    pattern: str = Field(min_length=1, description="检索模式（通配符或文本）")
    searchMode: FileSearchMode = Field(default="filename", description="搜索模式")
    relativeRoot: str | None = Field(default=None, description="搜索子路径，默认根目录")
    maxMatches: int = Field(default=50, gt=0, description="最多匹配结果数")


class FileSearchMatch(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    path: str
    lineNumber: int | None = None
    lineContent: str | None = None
    matchPreview: str | None = None


class FileSearchResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    totalMatches: int
    truncated: bool
    matches: list[FileSearchMatch]


FileSearchOutcome = Annotated[
    FileSearchResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- skill_search & skill_read (Phase 5) ----
class SkillMetadata(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    name: str = Field(min_length=1)
    description: str = Field(min_length=1)
    tags: list[str] = Field(default_factory=list)
    path: str | None = None


class SkillSearchParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    query: str = Field(min_length=1, description="搜索关键词或 '*'（名称或描述）")
    tag: str | None = Field(default=None, description="按标签过滤")
    maxResults: int = Field(default=20, gt=0, description="最多返回数量")


class SkillSearchResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    total: int = Field(ge=0)
    skills: list[SkillMetadata]


SkillSearchOutcome = Annotated[
    SkillSearchResult | CapabilityFailure, Field(discriminator="ok")
]


class SkillReadParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    name: str = Field(min_length=1, description="待加载指令的 Skill 唯一名称")


class SkillReadResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    name: str
    description: str
    tags: list[str] = Field(default_factory=list)
    content: str
    path: str


SkillReadOutcome = Annotated[
    SkillReadResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- web_search (Tavily) ----
class WebSearchParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    query: str = Field(min_length=1, description="搜索关键词或问题")
    maxResults: int = Field(default=5, ge=1, le=20, description="最多返回结果数")
    searchDepth: Literal["basic", "advanced"] = Field(
        default="basic", description="搜索深度"
    )
    includeAnswer: bool = Field(
        default=False, description="是否包含直接答案"
    )


class WebSearchResultItem(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    title: str
    url: str
    content: str
    score: float | None = None
    publishedDate: str | None = None


class WebSearchResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True] = True
    query: str
    results: list[WebSearchResultItem]
    answer: str | None = None


WebSearchOutcome = Annotated[
    WebSearchResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- web_fetch ----
class WebFetchParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    url: str = Field(min_length=1, description="要抓取的公开网页 URL（仅 http/https）")
    maxChars: int = Field(
        default=32_000, ge=500, le=200_000, description="返回正文最大字符数"
    )
    extract: Literal["readable", "raw"] = Field(
        default="readable", description="readable：提取 HTML 正文；raw：原样返回"
    )
    timeoutMs: int = Field(
        default=30_000, ge=1_000, le=120_000, description="请求超时（毫秒）"
    )


class WebFetchResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True] = True
    url: str
    finalUrl: str
    title: str
    content: str
    contentType: str | None = None
    statusCode: int | None = None
    truncated: bool | None = None
    extract: Literal["readable", "raw"]


WebFetchOutcome = Annotated[
    WebFetchResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- file_read ----
class FileReadParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    path: str = Field(min_length=1, description="目标文件相对路径")
    startLine: int | None = Field(
        default=None, gt=0, description="起始行号（从 1 开始，包含）"
    )
    endLine: int | None = Field(default=None, gt=0, description="结束行号（包含）")


class FileReadResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    path: str = Field(min_length=1)
    content: str
    totalLines: int = Field(ge=0)
    startLine: int | None = Field(default=None, gt=0)
    endLine: int | None = Field(default=None, gt=0)


FileReadOutcome = Annotated[
    FileReadResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- file_write ----
class FileWriteParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    path: str = Field(min_length=1, description="目标文件相对路径")
    content: str = Field(description="写入的文件内容")
    expected_file_exists: bool | None = None


class FileWriteResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    path: str = Field(min_length=1)
    bytesWritten: int = Field(ge=0)
    diagnostics: list[str] | None = None


FileWriteOutcome = Annotated[
    FileWriteResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- file_edit ----
class FileEditParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    path: str = Field(min_length=1, description="目标文件相对路径")
    oldString: str = Field(
        min_length=1, description="待替换的原文本，必须在文件中全局唯一"
    )
    newString: str = Field(description="替换后的新文本")
    expected_file_line_count: int | None = Field(default=None, gt=0)
    expected_old_string_line: int | None = Field(default=None, gt=0)


class FileEditResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    path: str = Field(min_length=1)
    replacements: int = Field(default=1, gt=0)
    diagnostics: list[str] | None = None


FileEditOutcome = Annotated[
    FileEditResult | CapabilityFailure, Field(discriminator="ok")
]
