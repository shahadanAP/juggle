import { Button, ButtonLink, Icon } from '../ui';

/** The focus card once nothing is left today (or nothing was planned): calm, with at most one action. */
export function DayDone({ planned, allDone, toCheckIn, onCheckIn }: { planned: boolean; allDone: boolean; toCheckIn: number; onCheckIn?: () => void }) {
  const title = !planned ? 'Nothing planned today' : allDone ? 'All done for today' : "That's today's plan";
  const line = !planned
    ? 'A free day. Add something if you want to use it.'
    : toCheckIn > 0
      ? `${toCheckIn === 1 ? 'One block has' : `${toCheckIn} blocks have`} no check-in yet. Tell Juggle how it went and it replans the rest.`
      : 'Everything on it is over. Tap any part of the day above to look back.';
  return (
    <article className="rounded-card border border-line bg-paper-raised p-4 shadow-card sm:p-5">
      <span aria-hidden="true" className={`grid size-10 place-items-center rounded-full ${allDone ? 'bg-highlight text-ink' : 'bg-brand-50 text-brand-800'}`}>
        <Icon name={allDone ? 'check-circle' : planned ? 'heart' : 'calendar'} size={20} />
      </span>
      <h2 className="mt-3 font-display text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink">{title}</h2>
      <p className="mt-1 text-sm text-ink-soft">{line}</p>
      {!planned ? (
        <ButtonLink to="/import" size="sm" variant="secondary" className="mt-4" icon={<Icon name="plus" size={16} />}>
          Add something
        </ButtonLink>
      ) : toCheckIn > 0 && onCheckIn ? (
        <Button size="sm" className="mt-4" onClick={onCheckIn} aria-haspopup="dialog" icon={<Icon name="check-circle" size={16} />}>
          Check in
        </Button>
      ) : null}
    </article>
  );
}
