import asyncio
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest

from personal_agent.db.postgres import POSTGRES_ENV_KEYS
from personal_agent.knowledge import repository
from personal_agent.knowledge.library import KnowledgeLibrary
from personal_agent.knowledge.models import DocumentRecord
from personal_agent.protocol.models import (
    KnowledgeChunkItem,
    KnowledgeImportParams,
    KnowledgeSearchParams,
    KnowledgeSearchResult,
)


def test_auto_search_preserves_viking_when_other_backends_fail(tmp_path, monkeypatch):
    source = tmp_path / "guide.md"
    source.write_text("火星计划预算 120 万元", encoding="utf-8")
    library = KnowledgeLibrary(tmp_path / "store")
    asyncio.run(
        library.import_files(KnowledgeImportParams(paths=[str(source)], mode="viking"))
    )
    monkeypatch.setenv("POSTGRES_HOST", "127.0.0.1")
    pg = SimpleNamespace(search=AsyncMock(side_effect=RuntimeError("数据库离线")))
    monkeypatch.setattr(
        "personal_agent.knowledge.retriever.HybridRetriever", lambda: pg
    )
    result = asyncio.run(library.search(KnowledgeSearchParams(query="火星")))
    assert result.chunks and "120 万元" in result.chunks[0].rawText
    assert "数据库离线" in result.warnings[0]
    with pytest.raises(RuntimeError, match="数据库离线"):
        asyncio.run(
            library.search(KnowledgeSearchParams(query="火星", mode="traditional"))
        )


def test_traditional_never_skips_database_check(tmp_path, monkeypatch):
    source = tmp_path / "guide.txt"
    source.write_text("知识", encoding="utf-8")
    index = AsyncMock(
        return_value=SimpleNamespace(
            document_id="pg-doc", chunk_count=3, status="indexed"
        )
    )
    monkeypatch.setattr(
        "personal_agent.knowledge.library.KnowledgeIndexer",
        lambda: SimpleNamespace(index_file=index),
    )
    library = KnowledgeLibrary(tmp_path / "store")
    params = KnowledgeImportParams(paths=[str(source)], mode="traditional")
    asyncio.run(library.import_files(params))
    index.side_effect = RuntimeError("数据库已不可用")
    assert asyncio.run(library.import_files(params)).entries[0].status == "failed"
    assert index.await_count == 2
    assert library.list_documents().documents[0].chunkCount == 3


def test_replacement_transaction_rolls_back_on_chunk_failure(monkeypatch):
    events = []

    @asynccontextmanager
    async def transaction():
        events.append("begin")
        try:
            yield
        except RuntimeError:
            events.append("rollback")
            raise
        else:
            events.append("commit")

    connection = SimpleNamespace(transaction=transaction, execute=AsyncMock())

    @asynccontextmanager
    async def acquire():
        yield connection

    pool = SimpleNamespace(acquire=acquire)
    upsert = AsyncMock(return_value=uuid4())
    delete = AsyncMock()
    insert = AsyncMock(side_effect=RuntimeError("写入失败"))
    monkeypatch.setattr(repository, "upsert_document", upsert)
    monkeypatch.setattr(repository, "delete_chunks_by_document", delete)
    monkeypatch.setattr(repository, "batch_insert_chunks", insert)
    doc = DocumentRecord(
        source_path="guide.md",
        file_name="guide.md",
        file_type="markdown",
        file_size=1,
        file_hash="abc",
    )
    with pytest.raises(RuntimeError, match="写入失败"):
        asyncio.run(repository.replace_document_chunks(pool, doc, []))
    assert events == ["begin", "rollback"]
    assert upsert.await_args.kwargs["connection"] is connection
    assert delete.await_args.kwargs["connection"] is connection
    assert insert.await_args.kwargs["connection"] is connection


def test_auto_search_gracefully_ignores_unavailable_unconfigured_postgres(
    tmp_path, monkeypatch
):
    for key in POSTGRES_ENV_KEYS:
        monkeypatch.delenv(key, raising=False)

    async def slow_connect():
        await asyncio.Event().wait()

    connect = AsyncMock(side_effect=slow_connect)
    monkeypatch.setattr("personal_agent.knowledge.library.get_pg_pool", connect)
    monkeypatch.setattr(
        "personal_agent.knowledge.library._OPTIONAL_PG_CONNECT_TIMEOUT", 0.01
    )
    pg = SimpleNamespace(search=AsyncMock(side_effect=RuntimeError("数据库离线")))
    monkeypatch.setattr(
        "personal_agent.knowledge.retriever.HybridRetriever", lambda: pg
    )
    library = KnowledgeLibrary(tmp_path / "store")

    empty_result = asyncio.run(library.search(KnowledgeSearchParams(query="火星")))
    assert empty_result.ok is True
    assert empty_result.totalFound == 0
    assert empty_result.chunks == []
    assert empty_result.warnings is None

    source = tmp_path / "guide.md"
    source.write_text("火星计划预算 120 万元", encoding="utf-8")
    asyncio.run(
        library.import_files(KnowledgeImportParams(paths=[str(source)], mode="viking"))
    )
    local_result = asyncio.run(library.search(KnowledgeSearchParams(query="火星")))
    assert local_result.chunks and "120 万元" in local_result.chunks[0].rawText
    assert local_result.warnings is None
    assert connect.await_count == 2
    pg.search.assert_not_awaited()

    with pytest.raises(RuntimeError, match="数据库离线"):
        asyncio.run(
            library.search(KnowledgeSearchParams(query="火星", mode="traditional"))
        )
    assert connect.await_count == 2
    pg.search.assert_awaited_once()


def test_auto_search_keeps_legacy_default_postgres_without_env(tmp_path, monkeypatch):
    for key in POSTGRES_ENV_KEYS:
        monkeypatch.delenv(key, raising=False)
    legacy_result = KnowledgeSearchResult(
        ok=True,
        query="旧文档",
        totalFound=1,
        chunks=[
            KnowledgeChunkItem(
                id="legacy-1",
                documentId="pg-legacy-doc",
                fileName="legacy.pdf",
                sourcePath="/legacy.pdf",
                chunkIndex=0,
                pageNumbers=[1],
                headingPath=None,
                rawText="仅存于默认 PostgreSQL 中的旧文档内容",
                score=0.91,
            )
        ],
    )
    pool = object()
    connect = AsyncMock(return_value=pool)
    monkeypatch.setattr("personal_agent.knowledge.library.get_pg_pool", connect)
    pg = SimpleNamespace(search=AsyncMock(return_value=legacy_result))

    def retriever_for_pool(*, pool: object):
        assert pool is connect.return_value
        return pg

    monkeypatch.setattr(
        "personal_agent.knowledge.retriever.HybridRetriever", retriever_for_pool
    )
    library = KnowledgeLibrary(tmp_path / "store")

    result = asyncio.run(library.search(KnowledgeSearchParams(query="旧文档")))
    assert result.ok is True
    assert result.totalFound == 1
    assert result.chunks[0].documentId == "pg-legacy-doc"
    assert result.warnings is None
    pg.search.assert_awaited_once()
    connect.assert_awaited_once()
