import { useEffect, useState } from 'react';
import { makeRoom, type Room } from '../../../logic';
import { nowIso } from '../../../lib/format';
import { studyRules } from '../../../lib/studyPrefs';
import type { PlannerInput, ScheduleResult } from '../../../types';

export type RoomState = { status: 'working' } | { status: 'failed' } | { status: 'ready'; room: Room };

/** The suggestions for this plan. Working them out plans the term several times, so it waits a beat
 *  for the "working" message to show first. */
export function useRoom(input: PlannerInput, schedule: ScheduleResult): RoomState {
  const [done, setDone] = useState<{ input: PlannerInput; schedule: ScheduleResult; state: RoomState } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      let state: RoomState;
      try {
        state = { status: 'ready', room: makeRoom(input, schedule, nowIso(), studyRules()) };
      } catch {
        state = { status: 'failed' };
      }
      setDone({ input, schedule, state });
    }, 50);
    return () => clearTimeout(t);
  }, [input, schedule]);
  return done && done.input === input && done.schedule === schedule ? done.state : { status: 'working' };
}
