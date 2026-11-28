import io
from pathlib import Path
import docx
import pymupdf


class TextExtractionError(Exception):
    """Raised when text cannot be extracted from a document."""


def extract_text_from_pdf(content: bytes) -> str:
    """Extract text from PDF file bytes using PyMuPDF."""
    try:
        doc = pymupdf.open(stream=content, filetype="pdf")
        text_parts: list[str] = []
        for page in doc:
            text_parts.append(page.get_text())
        doc.close()
        return "\n".join(text_parts).strip()
    except Exception as exc:
        raise TextExtractionError(f"Failed to extract text from PDF: {exc}") from exc


def extract_text_from_docx(content: bytes) -> str:
    """Extract text from DOCX file bytes using python-docx."""
    try:
        file_stream = io.BytesIO(content)
        doc = docx.Document(file_stream)
        text_parts = [para.text for para in doc.paragraphs if para.text.strip()]
        return "\n".join(text_parts).strip()
    except Exception as exc:
        raise TextExtractionError(f"Failed to extract text from DOCX: {exc}") from exc


def extract_text_from_txt(content: bytes) -> str:
    """Extract text from TXT file bytes with UTF-8 and fallback encoding."""
    try:
        return content.decode("utf-8").strip()
    except UnicodeDecodeError:
        try:
            return content.decode("latin-1").strip()
        except Exception as exc:
            raise TextExtractionError(f"Failed to decode TXT file: {exc}") from exc


def extract_text(filename: str, content: bytes) -> str:
    """
    Extract readable text content from supported file types (.pdf, .docx, .txt).
    """
    suffix = Path(filename).suffix.lower()
    if suffix == ".pdf":
        return extract_text_from_pdf(content)
    elif suffix == ".docx":
        return extract_text_from_docx(content)
    elif suffix == ".txt":
        return extract_text_from_txt(content)
    else:
        raise TextExtractionError(f"Unsupported file format: {suffix}")


def extract_pages_text(filename: str, content: bytes) -> list[tuple[int | None, str]]:
    """
    Extract text divided by page where applicable (e.g. PDF).
    Returns a list of tuples: [(page_number, page_text), ...]
    For non-paginated files (DOCX, TXT), page_number is 1.
    """
    suffix = Path(filename).suffix.lower()
    if suffix == ".pdf":
        try:
            doc = pymupdf.open(stream=content, filetype="pdf")
            pages: list[tuple[int | None, str]] = []
            for idx, page in enumerate(doc):
                text = page.get_text().strip()
                if text:
                    pages.append((idx + 1, text))
            doc.close()
            return pages
        except Exception as exc:
            raise TextExtractionError(f"Failed to extract pages from PDF: {exc}") from exc
    elif suffix in (".docx", ".txt"):
        full_text = extract_text(filename, content)
        return [(1, full_text)] if full_text.strip() else []
    else:
        raise TextExtractionError(f"Unsupported file format: {suffix}")

