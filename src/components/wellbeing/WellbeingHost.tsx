import { useCallback, useEffect, useState } from 'react';
import { onWellbeing } from '../../lib/wellbeing';
import { Button, buttonClasses, Icon } from '../ui';
import { Sheet } from '../week/Sheet';

/**
 * Listens for `onWellbeing` and shows the support-resources modal. Mounted once in Layout.
 * A signal that arrives while it's open changes nothing.
 */
export function WellbeingHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => onWellbeing(() => setOpen(true)), []);
  const close = useCallback(() => setOpen(false), []);
  return open ? <WellbeingModal onClose={close} /> : null;
}

interface Resource {
  name: string;
  text: string;
  actions: { label: string; href: string }[];
}

// Checked against ucalgary.ca/wellness-services, distresscentre.com and 988.ca on Nov 23, 2026.
const RESOURCES: Resource[] = [
  {
    name: '9-8-8 Suicide Crisis Helpline',
    text: 'Any time, anywhere in Canada. Free and confidential.',
    actions: [
      { label: 'Call 9-8-8', href: 'tel:988' },
      { label: 'Text 9-8-8', href: 'sms:988' },
    ],
  },
  {
    name: 'Distress Centre Calgary',
    text: 'Crisis support by phone, text or chat, 24 hours a day.',
    actions: [
      { label: 'Call 403-266-4357', href: 'tel:+14032664357' },
      { label: 'Text 403-266-4357', href: 'sms:+14032664357' },
    ],
  },
  {
    name: 'UCalgary Student Wellness Services',
    text: 'Health and counselling for UCalgary students, weekdays during office hours.',
    actions: [{ label: 'Call 403-210-9355', href: 'tel:+14032109355' }],
  },
];

function WellbeingModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    // Another sheet may be open underneath: Escape closes only this one.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      // If a sheet underneath closed first, make sure the page can scroll again.
      setTimeout(() => {
        if (!document.querySelector('[aria-modal="true"]')) document.body.style.overflow = '';
      }, 0);
    };
  }, [onClose]);

  return (
    <Sheet
      title="Support is here if you want it"
      description="Something you wrote made it sound like things might be heavy right now. If not, you can close this."
      onClose={onClose}
      returnFocusTo={() => document.getElementById('main')}
      footer={
        <Button variant="secondary" fullWidth onClick={onClose}>
          Back to Juggle
        </Button>
      }
    >
      <div className="space-y-4 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-over-line bg-over-bg/60 px-4 py-3">
          <p className="min-w-0 text-sm text-ink">
            <span className="font-semibold">If you or someone else is in danger right now,</span> call 911.
          </p>
          <a href="tel:911" className={buttonClasses('danger', 'sm')}>
            Call 911
          </a>
        </div>
        <p className="text-sm text-ink-soft">
          Juggle is a planner and can&apos;t give counselling. These people can, and you don&apos;t need to be in crisis to
          reach out.
        </p>
        <ul className="divide-y divide-line rounded-control border border-line">
          {RESOURCES.map((r) => (
            <li key={r.name} className="px-4 py-3">
              <h3 className="font-medium text-ink">{r.name}</h3>
              <p className="text-sm text-ink-soft">{r.text}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {r.actions.map((a) => (
                  <a key={a.href} href={a.href} className={buttonClasses('secondary', 'sm')}>
                    {a.label}
                  </a>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <p className="text-sm">
          <a
            href="https://www.ucalgary.ca/wellness-services"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 font-medium text-brand-800 underline underline-offset-2 transition-colors duration-150 hover:text-brand-900"
          >
            <Icon name="heart" size={18} />
            UCalgary wellness services (opens a new tab)
          </a>
        </p>
      </div>
    </Sheet>
  );
}
