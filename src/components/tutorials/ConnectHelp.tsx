import { EXTENSION_ZIP } from './links';
import { TutorialVideo } from './TutorialVideo';
import { CONNECT_D2L } from './tutorials';
import { Icon, buttonClasses } from '../ui';

/**
 * "How to connect D2L": the one-minute video, the download, and the steps as text. Open where the
 * extension isn't added yet; one quiet line where it is.
 */
export function ConnectHelp({ open = false, note }: { open?: boolean; note?: string }) {
  return (
    <details open={open} className="group rounded-card border-2 border-brand-200 bg-brand-50/60 px-4">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 text-sm font-semibold text-brand-800">
        <Icon name="chevron-right" size={16} className="transition-transform group-open:rotate-90" />
        <Icon name="sparkle" size={16} className="text-brand-700" />
        How to connect D2L · 1-minute video
      </summary>
      <div className="space-y-4 pb-4">
        {note ? <p className="text-sm text-ink-soft">{note}</p> : null}
        <a href={EXTENSION_ZIP} download className={`${buttonClasses('primary', 'md')} w-full sm:w-auto`}>
          <Icon name="download" size={18} />
          Download Juggle for D2L
        </a>
        <TutorialVideo tutorial={CONNECT_D2L} />
      </div>
    </details>
  );
}
