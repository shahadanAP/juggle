import { ButtonLink, EmptyState } from '../components/ui';

export function NotFound() {
  return (
    <EmptyState
      icon="info"
      title="Page not found"
      description="That link doesn't go anywhere in Juggle."
      action={<ButtonLink to="/">Back to the start</ButtonLink>}
    />
  );
}
