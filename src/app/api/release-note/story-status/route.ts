import { NextResponse } from 'next/server';
import { z } from 'zod';
import { errorResponse } from '@/lib/http';
import { closeReleaseNoteStory } from '@/lib/release-note/story-status';

export const dynamic = 'force-dynamic';

const Body = z.object({
  ref: z.number().int().positive(),
});

/** Tutup user story release note dengan mengubah statusnya menjadi Done. */
export async function POST(request: Request) {
  try {
    const body = Body.parse(await request.json());
    return NextResponse.json(await closeReleaseNoteStory(body.ref));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Nomor release note tidak valid.' },
        { status: 400 },
      );
    }
    return errorResponse(error);
  }
}
