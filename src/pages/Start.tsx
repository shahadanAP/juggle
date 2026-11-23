import { ButtonLink, EmptyState, PageHeader } from '../components/ui';
import { useApp } from '../lib/appState';

/**
 * Onboarding `/start` (Phase 1 Task 2). PLACEHOLDER: the onboarding agent replaces this file,
 * with components in src/components/onboarding/.
 */
export function Start() {
  const { hasPlan } = useApp();
  return (
    <div className="animate-rise">
      <PageHeader kicker="Set up" title="Build your plan" lead="Goals, courses, work, life and recruiting, in about 10 minutes." />
      <EmptyState
        title="Setup is coming soon"
        description="You'll be able to add your syllabi, shifts and applications here."
        action={
          <ButtonLink to="/" variant="secondary">
            {hasPlan ? 'Back to your plan' : 'Back to the start'}
          </ButtonLink>
        }
      />
    </div>
  );
}
