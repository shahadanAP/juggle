import { KIND_LINE, KIND_TAG } from './dayLoadStyle';
import type { Tag } from './dayTagLayout';

const ROW = 44; // px from one tag row to the next
const HEIGHT = 36;

/** The names over the bars: each tag sits above its hours, with a line down to them. Decorative here. */
export function DayTags({ tags }: { tags: Tag[] }) {
  if (tags.length === 0) return null;
  const rows = Math.max(...tags.map((t) => t.lane)) + 1;
  const topOf = (t: Tag) => (rows - 1 - t.lane) * ROW;
  return (
    <div className="relative" style={{ height: rows * ROW + 4 }} aria-hidden="true">
      {/* Lines first, so they pass behind any tag in a lower row. */}
      {tags.map((t) => (
        <span key={t.span.key} className={`absolute bottom-1 w-0.5 -translate-x-1/2 ${KIND_LINE[t.span.kind]}`} style={{ left: `${t.at * 100}%`, top: topOf(t) + HEIGHT }}>
          <span className={`absolute -bottom-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full ${KIND_LINE[t.span.kind]}`} />
        </span>
      ))}
      {tags.map((t) => (
        <span
          key={t.span.key}
          title={t.span.title}
          className={`absolute flex flex-col justify-center rounded-xl px-1.5 text-center leading-tight ${KIND_TAG[t.span.kind]}`}
          style={{ top: topOf(t), height: HEIGHT, width: t.width, left: `clamp(0px, calc(${t.at * 100}% - ${t.width / 2}px), calc(100% - ${t.width}px))` }}
        >
          <span className="truncate text-xs font-bold">{t.span.name}</span>
          <span className="nums truncate text-[11px]">{t.detail}</span>
        </span>
      ))}
    </div>
  );
}
