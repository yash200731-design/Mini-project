import re
from dataclasses import dataclass
from typing import Optional


@dataclass
class DocumentChunk:
    """Represents an overlapping text chunk with metadata."""

    chunk_index: int
    content: str
    page_number: Optional[int]
    document_id: str
    project_id: str
    user_id: str


def split_text_into_chunks(
    text: str,
    chunk_size: int = 500,
    chunk_overlap: int = 100,
) -> list[str]:
    """
    Split a block of text into overlapping chunks using natural boundaries
    (paragraphs -> sentences -> words) to preserve readability and context.
    """
    cleaned = text.strip()
    if not cleaned:
        return []

    if len(cleaned) <= chunk_size:
        return [cleaned]

    # Split into paragraphs first
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", cleaned) if p.strip()]
    if not paragraphs:
        paragraphs = [cleaned]

    chunks: list[str] = []
    current_chunk: list[str] = []
    current_len = 0

    for para in paragraphs:
        # If the paragraph itself exceeds chunk_size, split by sentences
        if len(para) > chunk_size:
            sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", para) if s.strip()]
            for sentence in sentences:
                if current_len + len(sentence) + 1 > chunk_size and current_chunk:
                    chunk_text = " ".join(current_chunk).strip()
                    if chunk_text:
                        chunks.append(chunk_text)
                    # Keep overlap from the end of previous chunk
                    overlap_chars = 0
                    overlap_units: list[str] = []
                    for item in reversed(current_chunk):
                        if overlap_chars + len(item) <= chunk_overlap:
                            overlap_units.insert(0, item)
                            overlap_chars += len(item)
                        else:
                            break
                    current_chunk = overlap_units
                    current_len = sum(len(x) + 1 for x in current_chunk)

                current_chunk.append(sentence)
                current_len += len(sentence) + 1
        else:
            if current_len + len(para) + 1 > chunk_size and current_chunk:
                chunk_text = "\n\n".join(current_chunk).strip()
                if chunk_text:
                    chunks.append(chunk_text)
                # Overlap
                overlap_chars = 0
                overlap_units = []
                for item in reversed(current_chunk):
                    if overlap_chars + len(item) <= chunk_overlap:
                        overlap_units.insert(0, item)
                        overlap_chars += len(item)
                    else:
                        break
                current_chunk = overlap_units
                current_len = sum(len(x) + 1 for x in current_chunk)

            current_chunk.append(para)
            current_len += len(para) + 1

    if current_chunk:
        final_chunk = "\n\n".join(current_chunk).strip()
        if final_chunk and (not chunks or final_chunk != chunks[-1]):
            chunks.append(final_chunk)

    return chunks


def chunk_document_pages(
    pages: list[tuple[Optional[int], str]],
    document_id: str,
    project_id: str,
    user_id: str,
    chunk_size: int = 500,
    chunk_overlap: int = 100,
) -> list[DocumentChunk]:
    """
    Produce structured DocumentChunk objects from page-separated text.
    Maintains page_number references for citations.
    """
    result: list[DocumentChunk] = []
    chunk_counter = 0

    for page_num, page_text in pages:
        raw_chunks = split_text_into_chunks(
            page_text, chunk_size=chunk_size, chunk_overlap=chunk_overlap
        )
        for chunk_text in raw_chunks:
            # Filter out trivial noise
            if len(chunk_text) < 15:
                continue

            result.append(
                DocumentChunk(
                    chunk_index=chunk_counter,
                    content=chunk_text,
                    page_number=page_num,
                    document_id=document_id,
                    project_id=project_id,
                    user_id=user_id,
                )
            )
            chunk_counter += 1

    return result
