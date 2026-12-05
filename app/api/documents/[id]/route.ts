import { NextRequest, NextResponse } from 'next/server';
import { documentsStore, chunksStore, bumpProjectVersion } from '@/lib/store';

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const existing = documentsStore.get(params.id);
  if (existing) {
    documentsStore.delete(params.id);
    for (let i = chunksStore.length - 1; i >= 0; i--) {
      if (chunksStore[i].document_id === params.id) {
        chunksStore.splice(i, 1);
      }
    }
    bumpProjectVersion(existing.project_id);
  }
  return new NextResponse(null, { status: 204 });
}
