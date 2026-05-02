from __future__ import annotations

import asyncio
import os
import re
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4


DATA_STORAGE_PROVIDER = os.getenv("DATA_STORAGE_PROVIDER", "").strip().lower()
DATA_STORAGE_ROOT = os.getenv("DATA_STORAGE_ROOT", "storage")
AZURE_STORAGE_CONNECTION_STRING = os.getenv("AZURE_STORAGE_CONNECTION_STRING")
AZURE_STORAGE_CONTAINER = os.getenv("AZURE_STORAGE_CONTAINER", "atlas-data")

SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]")


@dataclass(frozen=True)
class StorageResult:
    storage_key: str
    storage_provider: str
    encryption: str


def sanitize_filename(filename: str | None) -> str:
    safe_name = os.path.basename(filename or "upload")
    safe_name = SAFE_FILENAME_RE.sub("_", safe_name)
    return safe_name or "upload"


def build_storage_key(scientist_id: int, kind: str, filename: str | None) -> str:
    safe_name = sanitize_filename(filename)
    return f"{scientist_id}/{kind}/{uuid4().hex}_{safe_name}"


def get_storage_provider() -> str:
    if DATA_STORAGE_PROVIDER:
        return DATA_STORAGE_PROVIDER
    if AZURE_STORAGE_CONNECTION_STRING:
        return "azure-blob"
    return "local"


async def store_file(temp_path: Path, storage_key: str) -> StorageResult:
    provider = get_storage_provider()
    if provider in {"azure", "azure-blob"}:
        await _store_azure_blob(temp_path, storage_key)
        return StorageResult(
            storage_key=storage_key,
            storage_provider="azure-blob",
            encryption="azure-sse",
        )

    _store_local_file(temp_path, storage_key)
    return StorageResult(
        storage_key=storage_key,
        storage_provider="local",
        encryption="none",
    )


async def delete_file(storage_provider: str, storage_key: str) -> None:
    if storage_provider == "azure-blob":
        await _delete_azure_blob(storage_key)
        return

    _delete_local_file(storage_key)


def _store_local_file(temp_path: Path, storage_key: str) -> None:
    root = Path(DATA_STORAGE_ROOT)
    destination = root / storage_key
    destination.parent.mkdir(parents=True, exist_ok=True)
    temp_path.replace(destination)


def _delete_local_file(storage_key: str) -> None:
    root = Path(DATA_STORAGE_ROOT)
    target = root / storage_key
    if target.exists():
        target.unlink()


async def _store_azure_blob(temp_path: Path, storage_key: str) -> None:
    if not AZURE_STORAGE_CONNECTION_STRING:
        raise ValueError("AZURE_STORAGE_CONNECTION_STRING is not set")

    def _upload() -> None:
        service_client = BlobServiceClient.from_connection_string(AZURE_STORAGE_CONNECTION_STRING)
        container_client = service_client.get_container_client(AZURE_STORAGE_CONTAINER)
        try:
            container_client.create_container()
        except ResourceExistsError:
            pass

        blob_client = container_client.get_blob_client(storage_key)
        with temp_path.open("rb") as file_handle:
            blob_client.upload_blob(file_handle, overwrite=False)

    await asyncio.to_thread(_upload)


async def _delete_azure_blob(storage_key: str) -> None:
    if not AZURE_STORAGE_CONNECTION_STRING:
        raise ValueError("AZURE_STORAGE_CONNECTION_STRING is not set")

    def _delete() -> None:
        service_client = BlobServiceClient.from_connection_string(AZURE_STORAGE_CONNECTION_STRING)
        container_client = service_client.get_container_client(AZURE_STORAGE_CONTAINER)
        blob_client = container_client.get_blob_client(storage_key)
        blob_client.delete_blob()

    await asyncio.to_thread(_delete)
