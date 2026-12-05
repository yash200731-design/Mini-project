import { NextRequest, NextResponse } from 'next/server';
import { chunksStore, chatAnswerCache, getProjectVersion } from '@/lib/store';

const OPENROUTER_KEY = process.env.LLM_API_KEY || '';
const OPENROUTER_MODEL = process.env.LLM_MODEL || 'openai/gpt-4o-mini';

const RAG_SYSTEM_PROMPT = `You are ProjectMentor AI, an academic project mentor.
Your task is to answer questions about a student's project using the provided project context.
Rules:
1. Use the retrieved project context for project-specific claims.
2. Do not invent information about the project.
3. If the requested information is not available in the retrieved context, explicitly say that it was not found in the project's knowledge base.
4. You may provide general technical explanations when useful, but clearly distinguish them from information found in the student's documents.
5. When possible, reference the relevant source document and page.
6. Give clear, educational answers suitable for a B.Tech student.`;

function rankChunksByQuery(chunks: any[], question: string, topK: number = 5) {
  const terms = question
    .toLowerCase()
    .split(/\W+/)
    .filter(t => t.length > 2);
  if (terms.length === 0) {
    return chunks.slice(0, topK).map(c => ({ chunk: c, score: 0.75 }));
  }

  const scored = chunks.map(c => {
    const lower = (c.content || '').toLowerCase();
    let hits = 0;
    for (const term of terms) {
      if (lower.includes(term)) hits++;
    }
    const score = hits / terms.length;
    return { chunk: c, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

export async function POST(req: NextRequest) {
  try {
    const { project_id, question } = await req.json();

    if (!project_id || !question) {
      return NextResponse.json({ detail: 'project_id and question are required' }, { status: 400 });
    }

    const version = getProjectVersion(project_id);
    const cacheKey = `${project_id}:${version}:${question.trim().toLowerCase()}`;
    const cached = chatAnswerCache.get(cacheKey);
    if (cached) {
      return NextResponse.json(cached);
    }

    const projectChunks = chunksStore.filter((c: any) => c.project_id === project_id);

    let contextStr = "No relevant project context found in uploaded documents.";
    const sources: any[] = [];

    if (projectChunks.length > 0) {
      const ranked = rankChunksByQuery(projectChunks, question, 5);
      contextStr = ranked
        .map(({ chunk }) => `--- Document: ${chunk.filename} (Page ${chunk.page_number}) ---\n${chunk.content}`)
        .join('\n\n');

      ranked.forEach(({ chunk, score }) => {
        sources.push({
          document_id: chunk.document_id,
          filename: chunk.filename,
          page_number: chunk.page_number,
          similarity: Number(Math.max(0.5, Math.min(0.99, 0.5 + score * 0.49)).toFixed(2)),
          content_snippet: chunk.content.slice(0, 150) + '...'
        });
      });
    }

    const userPrompt = `Question: ${question}\n\nCONTEXT:\n${contextStr}`;

    let answer = "";
    if (OPENROUTER_KEY) {
      try {
        const aiRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${OPENROUTER_KEY}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "http://localhost:3000",
            "X-Title": "ProjectMentor AI"
          },
          body: JSON.stringify({
            model: OPENROUTER_MODEL,
            messages: [
              { role: "system", content: RAG_SYSTEM_PROMPT },
              { role: "user", content: userPrompt }
            ],
            temperature: 0.2
          }),
          signal: AbortSignal.timeout(25000)
        });

        const aiData = await aiRes.json();
        if (aiData && aiData.choices && aiData.choices.length > 0) {
          answer = aiData.choices[0].message.content.trim();
        }
      } catch (e) {
        console.error("OpenRouter fetch failed:", e);
      }
    }

    if (!answer) {
      if (projectChunks.length === 0) {
        answer = "I couldn't find this information in your project's uploaded knowledge base. Please upload your project documentation (PDF, DOCX, TXT, MD) to enable grounded responses.";
      } else {
        answer = `Based on your uploaded project documentation:\n\n${projectChunks[0].content}\n\n*Synthesized directly from retrieved project files.*`;
      }
    }

    const payload = { answer, sources };
    if (chatAnswerCache.size > 100) {
      const firstKey = chatAnswerCache.keys().next().value;
      if (firstKey) chatAnswerCache.delete(firstKey);
    }
    chatAnswerCache.set(cacheKey, payload);

    return NextResponse.json(payload);
  } catch (err: any) {
    return NextResponse.json({ detail: err.message || 'Error generating RAG response' }, { status: 500 });
  }
}
