from typing import Annotated, Any, Literal, Self
from uuid import UUID

from pydantic import ConfigDict, Field, StringConstraints, model_validator

from .common import ProtocolModel
from .host import CapabilityFailure

# ---- knowledge.search (Phase 3) ----
KnowledgeMode = Literal["traditional", "raptor", "viking"]


class KnowledgeImportParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    paths: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]] = Field(min_length=1, max_length=100)
    mode: KnowledgeMode
    force: bool = False


class KnowledgeDocument(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    id: str = Field(min_length=1)
    sourcePath: str = Field(min_length=1)
    fileName: str = Field(min_length=1)
    mode: KnowledgeMode
    chunkCount: int = Field(ge=0)
    updatedAt: str


class KnowledgeImportEntry(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    sourcePath: str
    mode: KnowledgeMode
    status: Literal["indexed", "updated", "skipped_unchanged", "failed"]
    chunkCount: int = Field(ge=0)
    message: str | None = None


class KnowledgeImportResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    ok: Literal[True] = True
    entries: list[KnowledgeImportEntry]


class KnowledgeListResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    ok: Literal[True] = True
    documents: list[KnowledgeDocument]


class KnowledgeSearchParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    query: str = Field(min_length=1)
    mode: KnowledgeMode | None = None
    topK: int = Field(default=5, ge=1, le=50)
    denseLimit: int | None = Field(default=None, ge=1, le=100)
    sparseLimit: int | None = Field(default=None, ge=1, le=100)
    fileTypes: list[str] | None = None
    documentIds: list[str] | None = None
    minScore: float | None = None

    @model_validator(mode="after")
    def require_query_text(self) -> Self:
        if not self.query.strip():
            raise ValueError("query 不能为空白")
        return self


class KnowledgeChunkItem(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    id: str = Field(min_length=1)
    documentId: str = Field(min_length=1)
    fileName: str = Field(min_length=1)
    sourcePath: str = Field(min_length=1)
    chunkIndex: int = Field(ge=0)
    pageNumbers: list[int] = Field(default_factory=list)
    headingPath: str | None = None
    contextPrefix: str | None = None
    rawText: str
    score: float
    denseRank: int | None = Field(default=None, ge=1)
    sparseRank: int | None = Field(default=None, ge=1)


class KnowledgeSearchResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    query: str
    totalFound: int = Field(ge=0)
    chunks: list[KnowledgeChunkItem]
    warnings: list[str] | None = None


KnowledgeSearchOutcome = Annotated[
    KnowledgeSearchResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- user_memory (Phase 5) ----
MemoryEntryFormat = Literal["card", "note"]
MemoryType = Literal["semantic", "episodic", "procedural"]
MemoryCategory = Literal[
    "preference",
    "identity",
    "relationship",
    "work",
    "routine",
    "general",
]


class UserMemoryCard(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    entryFormat: Literal["card"] = "card"
    id: str = Field(min_length=1)
    memoryType: MemoryType
    category: MemoryCategory
    subject: str = Field(min_length=1)
    person: str | None = None
    relationship: str | None = None
    content: dict[str, Any] = Field(default_factory=dict)
    backstory: str | None = None
    sourceTaskId: str | None = None
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    occurredAt: str | None = None
    validFrom: str
    supersededBy: str | None = None
    supersedeReason: str | None = None
    accessCount: int = Field(default=0, ge=0)
    lastAccessedAt: str | None = None
    isSanitized: bool = False
    createdAt: str
    updatedAt: str


class UserMemoryNote(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    entryFormat: Literal["note"] = "note"
    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    noteText: str = Field(min_length=1)
    tags: list[str] = Field(default_factory=list)
    sourceTaskId: str | None = None
    confidence: float = Field(default=0.8, ge=0.0, le=1.0)
    occurredAt: str | None = None
    validFrom: str
    accessCount: int = Field(default=0, ge=0)
    lastAccessedAt: str | None = None
    isSanitized: bool = False
    createdAt: str
    updatedAt: str


UserMemoryItem = Annotated[
    UserMemoryCard | UserMemoryNote, Field(discriminator="entryFormat")
]


class UserMemorySearchParams(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    query: str = Field(min_length=1)
    entryFormat: MemoryEntryFormat | None = None
    memoryType: MemoryType | None = None
    category: MemoryCategory | None = None
    subject: str | None = None
    person: str | None = None
    relationship: str | None = None
    occurredAfter: str | None = None
    occurredBefore: str | None = None
    topK: int = Field(default=5, ge=1, le=50)
    includeSuperseded: bool = False
    minScore: float | None = None


class UserMemorySearchItem(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    card: UserMemoryCard | None = None
    note: UserMemoryNote | None = None
    item: UserMemoryItem | None = None
    score: float
    denseRank: int | None = Field(default=None, ge=1)
    sparseRank: int | None = Field(default=None, ge=1)
    matchedText: str


class UserMemorySearchResult(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    ok: Literal[True]
    query: str
    totalFound: int = Field(ge=0)
    items: list[UserMemorySearchItem]


UserMemorySearchOutcome = Annotated[
    UserMemorySearchResult | CapabilityFailure, Field(discriminator="ok")
]


# ---- OpenViking Wiki Storage (Phase 5) ----
class VikingReadL0Params(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    uri: str = Field(min_length=1)


class VikingReadL0Result(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    ok: Literal[True] = True
    uri: str
    abstractText: str
    isValid: bool


class VikingReadL1Params(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    uri: str = Field(min_length=1)


class VikingReadL1Result(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    ok: Literal[True] = True
    uri: str
    overviewText: str


class VikingReadL2Params(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    uri: str = Field(min_length=1)


class VikingReadL2Result(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    ok: Literal[True] = True
    uri: str
    content: str


class VikingWriteL2Params(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    uri: str = Field(min_length=1)
    content: str
    expected_article_exists: bool | None = None


class VikingWriteL2Result(ProtocolModel):
    model_config = ConfigDict(extra="allow")
    ok: Literal[True] = True
    uri: str
    bytesWritten: int = Field(ge=0)


# ---- Knowledge Update & PR (Phase 6) ----

KnowledgeDiffOpType = Literal["ADD", "UPDATE", "INVALIDATE", "QUALIFY"]
KnowledgeTargetType = Literal["user_memory", "document_chunk", "viking_wiki"]
KnowledgePrStatus = Literal["pending", "approved", "rejected", "revision_requested"]
ReviewVerdict = Literal["approved", "rejected", "revision_requested"]
CritiqueVerdict = Literal["pass", "reject", "revise"]
CritiqueIssueType = Literal[
    "lacks_evidence", "over_broad_deletion", "missing_qualification", "format_error"
]


class KnowledgeDiffOp(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    op: KnowledgeDiffOpType
    targetType: KnowledgeTargetType
    targetId: UUID | None = None
    payload: dict[str, Any] = Field(default_factory=dict)
    evidenceRefs: list[UUID] = Field(min_length=1)
    qualification: str | None = None


class KnowledgeProposal(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    id: UUID
    title: str = Field(min_length=1)
    targetLayer: KnowledgeTargetType
    proposerModel: str = Field(min_length=1)
    operations: list[KnowledgeDiffOp] = Field(min_length=1)
    evidenceIds: list[UUID] = Field(min_length=1)
    status: KnowledgePrStatus = "pending"
    iterationCount: int = Field(default=1, ge=1)
    createdAt: str
    updatedAt: str


class KnowledgeReviewCritique(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    opIndex: int = Field(ge=0)
    verdict: CritiqueVerdict
    issueType: CritiqueIssueType | None = None
    explanation: str = Field(min_length=1)
    requiredCorrection: str | None = None
    evidenceRef: UUID | None = None


class KnowledgeReviewOutcome(ProtocolModel):
    model_config = ConfigDict(extra="allow")

    proposalId: UUID
    reviewerModel: str = Field(min_length=1)
    verdict: ReviewVerdict
    critiques: list[KnowledgeReviewCritique] = Field(default_factory=list)
    reviewComments: str
    reviewedAt: str
