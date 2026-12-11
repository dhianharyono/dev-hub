import { NextResponse } from 'next/server';
import { z } from 'zod';
import { errorResponse } from '@/lib/http';
import {
  clearDeploymentMark,
  clearDeploymentMarks,
  getDeploymentMark,
  listDeploymentMarks,
  saveDeploymentMark,
  saveDeploymentMarks,
} from '@/lib/release-note/deployment-store';
import { parseNoteRef } from '@/lib/release-note/deployment-mark';

export const dynamic = 'force-dynamic';

const Body = z.object({
  noteRef: z.number().int().positive(),
  status: z.enum(['terisi', 'selesai']),
  filled: z.number().int().nonnegative().optional(),
  total: z.number().int().nonnegative().optional(),
});

/** Penanda form deployment: semua sekaligus, atau satu bila ada ?ref=. */
export async function GET(request: Request) {
  try {
    const ref = new URL(request.url).searchParams.get('ref');
    if (ref === null) {
      return NextResponse.json({ marks: listDeploymentMarks() });
    }
    const noteRef = parseNoteRef(ref);
    if (noteRef === null) {
      return NextResponse.json(
        { error: 'Nomor release note tidak valid.' },
        { status: 400 },
      );
    }
    return NextResponse.json({ mark: getDeploymentMark(noteRef) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Tandai form deployment sudah terisi atau sudah dikirim. */
export async function POST(request: Request) {
  try {
    const body = Body.parse(await request.json());
    return NextResponse.json({ mark: saveDeploymentMark(body) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Data status form deployment tidak lengkap atau tidak sah.' },
        { status: 400 },
      );
    }
    return errorResponse(error);
  }
}

const BulkBody = z.object({
  noteRefs: z.array(z.number().int().positive()).min(1),
  status: z.enum(['terisi', 'selesai']).nullable(),
});

/** Tandai atau batalkan penanda banyak release note sekaligus. */
export async function PUT(request: Request) {
  try {
    const body = BulkBody.parse(await request.json());
    if (body.status === null) {
      return NextResponse.json({
        cleared: clearDeploymentMarks(body.noteRefs),
        marks: [] as unknown[],
      });
    }
    return NextResponse.json({
      cleared: 0,
      marks: saveDeploymentMarks(body.noteRefs, body.status),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Pilih minimal satu release note yang sah.' },
        { status: 400 },
      );
    }
    return errorResponse(error);
  }
}

/** Batalkan penanda, misalnya saat form salah dibuat. */
export async function DELETE(request: Request) {
  try {
    const noteRef = parseNoteRef(
      new URL(request.url).searchParams.get('ref') ?? '',
    );
    if (noteRef === null) {
      return NextResponse.json(
        { error: 'Nomor release note tidak valid.' },
        { status: 400 },
      );
    }
    return NextResponse.json({ cleared: clearDeploymentMark(noteRef) });
  } catch (error) {
    return errorResponse(error);
  }
}
