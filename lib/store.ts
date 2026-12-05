// In-memory fallback stores for Vercel Serverless API routes

declare global {
  var _projectsStore: Map<string, any> | undefined;
  var _documentsStore: Map<string, any> | undefined;
  var _chunksStore: Array<any> | undefined;
  var _projectVersions: Map<string, number> | undefined;
  var _chatAnswerCache: Map<string, { answer: string; sources: any[] }> | undefined;
}

export const projectsStore = global._projectsStore || (global._projectsStore = new Map());
export const documentsStore = global._documentsStore || (global._documentsStore = new Map());
export const chunksStore = global._chunksStore || (global._chunksStore = []);
export const projectVersions = global._projectVersions || (global._projectVersions = new Map());
export const chatAnswerCache = global._chatAnswerCache || (global._chatAnswerCache = new Map());

export function getProjectVersion(projectId: string): number {
  return projectVersions.get(projectId) || 0;
}

export function bumpProjectVersion(projectId: string): void {
  const next = (projectVersions.get(projectId) || 0) + 1;
  projectVersions.set(projectId, next);
}
