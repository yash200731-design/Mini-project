from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from postgrest.exceptions import APIError

from app.core.config import settings
from app.core.security import AuthenticatedUser, get_current_user
from app.database.supabase_client import (
    get_authenticated_supabase_client,
    get_supabase_admin_client,
)
from app.schemas import (
    DocumentResponse,
    ProjectCreate,
    ProjectDetailResponse,
    ProjectResponse,
    ProjectUpdate,
    format_description_with_tech_stack,
    parse_description_and_tech_stack,
)

router = APIRouter(prefix="/api/projects", tags=["Projects"])


@router.get("", response_model=list[ProjectResponse])
def list_projects(current_user: AuthenticatedUser = Depends(get_current_user)):
    """
    List all projects belonging to the logged-in student.
    Enforces user isolation via Supabase RLS and user token.
    """
    try:
        client = get_authenticated_supabase_client(current_user.access_token)
        proj_res = (
            client.table("projects")
            .select("id, user_id, title, description, created_at, updated_at")
            .eq("user_id", current_user.id)
            .order("created_at", desc=True)
            .execute()
        )
        projects_data = proj_res.data or []

        # Get document counts per project for the user
        doc_res = (
            client.table("documents")
            .select("project_id")
            .eq("user_id", current_user.id)
            .execute()
        )
        doc_counts: dict[str, int] = {}
        for doc in doc_res.data or []:
            p_id = str(doc.get("project_id"))
            doc_counts[p_id] = doc_counts.get(p_id, 0) + 1

        results: list[ProjectResponse] = []
        for p in projects_data:
            clean_desc, tech_stack = parse_description_and_tech_stack(p.get("description"))
            results.append(
                ProjectResponse(
                    id=str(p["id"]),
                    user_id=str(p["user_id"]),
                    title=p["title"],
                    description=clean_desc,
                    tech_stack=tech_stack,
                    created_at=p.get("created_at"),
                    updated_at=p.get("updated_at"),
                    document_count=doc_counts.get(str(p["id"]), 0),
                )
            )
        return results
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while listing projects: {exc.message}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to list projects: {exc}",
        ) from exc


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Create a new project belonging to the authenticated student.
    Derives user_id from the verified authentication token.
    """
    formatted_desc = format_description_with_tech_stack(
        payload.description, payload.tech_stack
    )
    insert_data = {
        "user_id": current_user.id,
        "title": payload.title.strip(),
        "description": formatted_desc,
    }

    try:
        client = get_authenticated_supabase_client(current_user.access_token)
        res = client.table("projects").insert(insert_data).execute()
        if not res.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Failed to create project record.",
            )
        created = res.data[0]
        clean_desc, tech_stack = parse_description_and_tech_stack(created.get("description"))
        return ProjectResponse(
            id=str(created["id"]),
            user_id=str(created["user_id"]),
            title=created["title"],
            description=clean_desc,
            tech_stack=tech_stack,
            created_at=created.get("created_at"),
            updated_at=created.get("updated_at"),
            document_count=0,
        )
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error during project creation: {exc.message}",
        ) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create project: {exc}",
        ) from exc


@router.get("/{project_id}", response_model=ProjectDetailResponse)
def get_project(
    project_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Retrieve project details and attached document metadata.
    Enforces that users can only access their own projects.
    """
    try:
        client = get_authenticated_supabase_client(current_user.access_token)
        proj_res = (
            client.table("projects")
            .select("id, user_id, title, description, created_at, updated_at")
            .eq("id", project_id)
            .eq("user_id", current_user.id)
            .limit(1)
            .execute()
        )
        if not proj_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found or you do not have permission to access it.",
            )
        project = proj_res.data[0]

        # Fetch attached documents for this project
        docs_res = (
            client.table("documents")
            .select("id, user_id, project_id, filename, storage_path, file_type, status, created_at")
            .eq("project_id", project_id)
            .eq("user_id", current_user.id)
            .order("created_at", desc=True)
            .execute()
        )
        documents = [
            DocumentResponse(
                id=str(d["id"]),
                user_id=str(d["user_id"]),
                project_id=str(d["project_id"]),
                filename=d["filename"],
                storage_path=d["storage_path"],
                file_type=d.get("file_type") or "unknown",
                status=d.get("status") or "uploaded",
                created_at=d.get("created_at"),
            )
            for d in docs_res.data or []
        ]

        clean_desc, tech_stack = parse_description_and_tech_stack(project.get("description"))
        return ProjectDetailResponse(
            id=str(project["id"]),
            user_id=str(project["user_id"]),
            title=project["title"],
            description=clean_desc,
            tech_stack=tech_stack,
            created_at=project.get("created_at"),
            updated_at=project.get("updated_at"),
            documents=documents,
        )
    except HTTPException:
        raise
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error: {exc.message}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to retrieve project: {exc}",
        ) from exc


@router.put("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Update a project title and description/tech stack.
    Only the project owner can update it.
    """
    try:
        client = get_authenticated_supabase_client(current_user.access_token)
        # Verify existence and ownership
        existing = (
            client.table("projects")
            .select("id, description")
            .eq("id", project_id)
            .eq("user_id", current_user.id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found or you do not have permission to modify it.",
            )

        current_record = existing.data[0]
        curr_clean_desc, curr_ts = parse_description_and_tech_stack(
            current_record.get("description")
        )

        new_desc = payload.description if payload.description is not None else curr_clean_desc
        new_ts = payload.tech_stack if payload.tech_stack is not None else curr_ts
        formatted_desc = format_description_with_tech_stack(new_desc, new_ts)

        update_data: dict = {
            "description": formatted_desc,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        if payload.title is not None:
            update_data["title"] = payload.title.strip()

        res = (
            client.table("projects")
            .update(update_data)
            .eq("id", project_id)
            .eq("user_id", current_user.id)
            .execute()
        )
        if not res.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Failed to update project.",
            )
        updated = res.data[0]
        clean_desc, tech_stack = parse_description_and_tech_stack(updated.get("description"))

        # Count documents
        doc_count_res = (
            client.table("documents")
            .select("id")
            .eq("project_id", project_id)
            .execute()
        )
        doc_count = len(doc_count_res.data or [])

        return ProjectResponse(
            id=str(updated["id"]),
            user_id=str(updated["user_id"]),
            title=updated["title"],
            description=clean_desc,
            tech_stack=tech_stack,
            created_at=updated.get("created_at"),
            updated_at=updated.get("updated_at"),
            document_count=doc_count,
        )
    except HTTPException:
        raise
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error during update: {exc.message}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update project: {exc}",
        ) from exc


@router.delete("/{project_id}", status_code=status.HTTP_200_OK)
def delete_project(
    project_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Delete a project along with its documents from storage and database.
    """
    try:
        client = get_authenticated_supabase_client(current_user.access_token)
        # Verify ownership
        existing = (
            client.table("projects")
            .select("id")
            .eq("id", project_id)
            .eq("user_id", current_user.id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found or you do not have permission to delete it.",
            )

        # Retrieve documents to clean up storage files
        docs_res = (
            client.table("documents")
            .select("storage_path")
            .eq("project_id", project_id)
            .eq("user_id", current_user.id)
            .execute()
        )
        paths_to_delete = [
            d["storage_path"] for d in (docs_res.data or []) if d.get("storage_path")
        ]

        if paths_to_delete:
            try:
                admin_client = get_supabase_admin_client()
                admin_client.storage.from_(settings.storage_bucket).remove(paths_to_delete)
            except Exception:
                # Proceed even if some files were already removed
                pass

        # Delete documents table rows
        client.table("documents").delete().eq("project_id", project_id).eq(
            "user_id", current_user.id
        ).execute()

        # Delete project row
        client.table("projects").delete().eq("id", project_id).eq(
            "user_id", current_user.id
        ).execute()

        return {"message": "Project and associated documents deleted successfully."}
    except HTTPException:
        raise
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error during project deletion: {exc.message}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete project: {exc}",
        ) from exc
