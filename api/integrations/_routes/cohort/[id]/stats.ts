// GET /api/integrations/cohort/:id/stats → CohortStats (FR-16). Owner only.
// For each opted-in member: on track this week (≥ 65% of last week's blocks done and no missed
// deadline) and their red weeks, aggregated by Prajnya's cohortStats(). Only the group numbers leave
// this endpoint (and none at all for groups under 10): no names, ids or per-student values.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { cohortStats } from '../../../../../src/playbooks/index.js';
import type { CohortStats } from '../../../../../src/types/index.js';
import { requireUser } from '../../../_lib/auth.js';
import { isUuid } from '../../../_lib/cohorts.js';
import { getCohort, getUserStates, listOptedInMembers } from '../../../_lib/db.js';
import { allowMethods, handleError, HttpError, sendJson } from '../../../_lib/http.js';
import { memberSummary } from '../../../_lib/progress.js';

/** PRD: career-centre numbers only for groups of 10 or more. */
const MIN_GROUP = 10;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET'])) return;
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const userId = await requireUser(req);
    const id = req.query.id;
    // Unknown, malformed or someone else's cohort all look the same.
    if (!isUuid(id)) throw new HttpError(404, 'Group not found.');
    const cohort = await getCohort(id);
    if (!cohort || cohort.owner_id !== userId) throw new HttpError(404, 'Group not found.');

    const memberIds = await listOptedInMembers(cohort.id);
    const states = await getUserStates(memberIds);
    const now = Date.now();
    const members = states.filter((r) => r.state?.input).map((r) => memberSummary(r.state, now));

    let stats: CohortStats;
    try {
      stats = cohortStats(cohort.id, members);
    } catch (err) {
      if (String(err).includes('not implemented')) throw new HttpError(501, 'Group numbers are not ready yet.');
      throw err;
    }
    // Copy only the contract fields, so nothing else can ever slip out, and never show numbers for
    // a group under 10 (checked here too, in case the aggregate ever changes).
    const small = members.length < MIN_GROUP;
    sendJson(res, 200, {
      cohortId: cohort.id,
      members: members.length,
      onTrackPct: small ? null : stats.onTrackPct,
      crunchWeeks: small ? [] : stats.crunchWeeks,
    } satisfies CohortStats);
  } catch (err) {
    handleError(res, err);
  }
}
