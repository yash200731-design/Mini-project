import {
  Project,
  DocumentItem,
  ChatResponse,
  VivaResponse,
  RequirementAnalysis,
  DocumentReview,
  HealthStatus
} from '../types';

const getApiBaseUrl = () => {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    return '/api';
  }
  return 'http://localhost:8000';
};

const API_BASE_URL = getApiBaseUrl();
const DEFAULT_TIMEOUT_MS = 30000;
const LONG_TIMEOUT_MS = 60000;
const GET_CACHE_TTL_MS = 15000;

const inflightGets = new Map<string, Promise<unknown>>();
const getCache = new Map<string, { data: unknown; expiresAt: number }>();

function invalidateCache(prefix?: string) {
  if (!prefix) {
    getCache.clear();
    return;
  }
  for (const key of Array.from(getCache.keys())) {
    if (key.startsWith(prefix)) {
      getCache.delete(key);
    }
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let errorMsg = `HTTP Error ${response.status}: ${response.statusText}`;
    try {
      const errorJson = await response.json();
      if (errorJson && errorJson.detail) {
        errorMsg = typeof errorJson.detail === 'string' ? errorJson.detail : JSON.stringify(errorJson.detail);
      }
    } catch {
      // Ignore json parse error
    }
    throw new Error(errorMsg);
  }
  return response.json();
}

async function dedupedGet<T>(cacheKey: string, url: string, forceRefresh: boolean = false): Promise<T> {
  if (!forceRefresh) {
    const cached = getCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
  } else {
    getCache.delete(cacheKey);
  }

  const inflight = inflightGets.get(cacheKey);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const reqPromise = (async () => {
    try {
      const res = await fetchWithTimeout(url, { method: 'GET' });
      const data = await handleResponse<T>(res);
      getCache.set(cacheKey, { data, expiresAt: Date.now() + GET_CACHE_TTL_MS });
      return data;
    } finally {
      inflightGets.delete(cacheKey);
    }
  })();

  inflightGets.set(cacheKey, reqPromise);
  return reqPromise;
}

export const api = {
  async checkHealth(): Promise<HealthStatus> {
    const res = await fetchWithTimeout(`${API_BASE_URL}/health`, {}, 10000);
    return handleResponse<HealthStatus>(res);
  },

  async getProjects(forceRefresh: boolean = false): Promise<Project[]> {
    return dedupedGet<Project[]>('projects:list', `${API_BASE_URL}/projects`, forceRefresh);
  },

  async getProject(id: string, forceRefresh: boolean = false): Promise<Project> {
    return dedupedGet<Project>(`projects:${id}`, `${API_BASE_URL}/projects/${id}`, forceRefresh);
  },

  async createProject(name: string, description?: string): Promise<Project> {
    const res = await fetchWithTimeout(`${API_BASE_URL}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    });
    const created = await handleResponse<Project>(res);
    invalidateCache('projects:');
    return created;
  },

  async deleteProject(id: string): Promise<void> {
    const res = await fetchWithTimeout(`${API_BASE_URL}/projects/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 204) {
      await handleResponse(res);
    }
    invalidateCache('projects:');
    invalidateCache(`documents:${id}`);
  },

  async getDocuments(projectId: string, forceRefresh: boolean = false): Promise<DocumentItem[]> {
    return dedupedGet<DocumentItem[]>(
      `documents:${projectId}`,
      `${API_BASE_URL}/documents?project_id=${encodeURIComponent(projectId)}`,
      forceRefresh
    );
  },

  async uploadDocument(projectId: string, file: File): Promise<{ message: string; document: DocumentItem }> {
    const formData = new FormData();
    formData.append('project_id', projectId);
    formData.append('file', file);

    const res = await fetchWithTimeout(
      `${API_BASE_URL}/documents/upload`,
      { method: 'POST', body: formData },
      LONG_TIMEOUT_MS
    );
    const uploaded = await handleResponse<{ message: string; document: DocumentItem }>(res);
    invalidateCache(`documents:${projectId}`);
    invalidateCache('projects:');
    return uploaded;
  },

  async deleteDocument(documentId: string, projectId?: string): Promise<void> {
    const res = await fetchWithTimeout(`${API_BASE_URL}/documents/${documentId}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 204) {
      await handleResponse(res);
    }
    if (projectId) {
      invalidateCache(`documents:${projectId}`);
    } else {
      invalidateCache('documents:');
    }
    invalidateCache('projects:');
  },

  async sendChatMessage(projectId: string, question: string): Promise<ChatResponse> {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projectId, question }),
      },
      LONG_TIMEOUT_MS
    );
    return handleResponse<ChatResponse>(res);
  },

  async generateViva(projectId: string, difficulty: string = 'medium', count: number = 10): Promise<VivaResponse> {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/viva/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projectId, difficulty, count }),
      },
      LONG_TIMEOUT_MS
    );
    return handleResponse<VivaResponse>(res);
  },

  async analyzeRequirements(projectId: string, documentId?: string): Promise<RequirementAnalysis> {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/requirements/analyze`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projectId, document_id: documentId }),
      },
      LONG_TIMEOUT_MS
    );
    return handleResponse<RequirementAnalysis>(res);
  },

  async reviewDocument(projectId: string, documentId: string): Promise<DocumentReview> {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/review/document`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projectId, document_id: documentId }),
      },
      LONG_TIMEOUT_MS
    );
    return handleResponse<DocumentReview>(res);
  }
};
