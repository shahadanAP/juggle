import { ButtonLink, Card, EmptyState, Icon, PageHeader } from '../components/ui';
import { useApp } from '../lib/appState';
import { formatDate } from '../lib/format';

/**
 * Crunch Radar (Phase 1 Task 3). PLACEHOLDER: the radar agent replaces this file.
 * Build it from `computeWeeklyLoad`, `suggestFixes` and `workCapMessages` in src/lib/engine.ts,
 * with components in src/components/radar/.
 */
export function Radar() {
  const { state } = useApp();
  if (!state) return null;
  const { input } = state;
  const tz = input.profile.timezone;

  return (
    <div className="animate-rise">
      <PageHeader
        kicker="Crunch Radar"
        title="Your semester, week by week"
        lead={`${formatDate(input.semesterStart, tz, { year: true })} to ${formatDate(input.semesterEnd, tz, { year: true })}`}
      />
      {input.courses.length === 0 ? (
        <EmptyState
          title="No weeks to forecast yet"
          description="Add your courses and usual shifts, and Juggle will show how full each week looks."
          action={<ButtonLink to="/start">Add courses</ButtonLink>}
        />
      ) : (
        <Card title="Coming soon" description="The week-by-week radar is being built.">
          <p className="text-ink-soft">
            Your plan has {input.courses.length} {input.courses.length === 1 ? 'course' : 'courses'} and{' '}
            {input.applications.length} {input.applications.length === 1 ? 'application' : 'applications'}.
          </p>
          <div className="mt-4">
            <ButtonLink to="/week" variant="secondary" icon={<Icon name="calendar" size={18} />}>
              See this week
            </ButtonLink>
          </div>
        </Card>
      )}
    </div>
  );
}
