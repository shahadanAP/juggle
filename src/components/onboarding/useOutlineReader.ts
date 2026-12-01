import { useEffect, useRef, useState } from 'react';
import { extractSyllabus, isApiError } from '../../lib/api';
import { aiLocked } from '../../lib/aiLock';
import { getCourseFile, type FileError } from '../../lib/d2l/extension';
import { track } from '../../lib/store';
import type { D2lSnapshot } from '../../types';
import { termHint, type Draft } from './model';
import { findOutline, withOutline, type D2lUnit, type OutlineState } from './outlines';

const FILE_REASONS: Record<FileError, string> = {
  'no-extension': "Juggle for D2L didn't answer.",
  slow: 'D2L took too long to send it.',
  'signed-out': 'D2L asked you to sign in again.',
  'too-big': "It's too big to read (over 3 MB).",
  'not-pdf': "It isn't a PDF Juggle can read.",
  'no-tab': "Juggle couldn't open D2L to fetch it.",
  failed: "Juggle couldn't download it from D2L.",
};

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Finds a course's outline in D2L, downloads it through the extension, and reads it. Never throws. */
export async function readOutline(snapshot: D2lSnapshot, unit: D2lUnit, hint: string): Promise<OutlineState> {
  const file = findOutline(snapshot.files, unit.orgUnitId);
  if (!file) return { status: 'none' };
  if (aiLocked()) return { status: 'failed', file: file.title, reason: 'Reading outlines with AI comes with a paid plan.' };
  const got = await getCourseFile(unit.orgUnitId, file.topicId);
  if (!got.ok) return { status: 'failed', file: file.title, reason: FILE_REASONS[got.error] };
  return readOutlineFile(toBase64(got.bytes), file.title, hint);
}

/** Reads an outline PDF (from D2L or uploaded by the student). Never throws. */
export async function readOutlineFile(base64: string, name: string, hint: string): Promise<OutlineState> {
  try {
    const extracted = await extractSyllabus({ fileBase64: base64, termHint: hint });
    if (!extracted || !Array.isArray(extracted.class_meetings)) return { status: 'failed', file: name, reason: "Juggle couldn't read it." };
    return { status: 'read', file: name, extracted };
  } catch (err) {
    return { status: 'failed', file: name, reason: isApiError(err) ? err.message : "Juggle couldn't read it." };
  }
}

/**
 * After D2L brought the courses in: reads each course's outline from D2L, one at a time, in the
 * background while the student carries on with setup. Returns the course being read.
 */
export function useOutlineReader(draft: Draft, setDraft: (fn: (d: Draft) => Draft) => void, snapshot: D2lSnapshot | null, enabled: boolean): string | null {
  const [reading, setReading] = useState<string | null>(null);
  const busy = useRef(false);
  const units = draft.fromD2l?.units;
  const next = enabled && snapshot && units ? (draft.courses.find((c) => units[c.code] && !draft.outlines?.[c.code])?.code ?? null) : null;
  const tz = draft.profile.timezone;
  const hint = termHint(draft.term, tz);

  useEffect(() => {
    if (!next || !snapshot || !units || busy.current) return;
    busy.current = true;
    setReading(next);
    void readOutline(snapshot, units[next], hint).then((state) => {
      busy.current = false;
      setReading(null);
      void track('outline_read', { status: state.status });
      setDraft((d) => (d.outlines?.[next] ? d : withOutline(d, next, state, tz)));
    });
  }, [next, snapshot, units, hint, tz, setDraft]);

  return reading;
}
