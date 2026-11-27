/** One question answered with a single tap, as a segmented control. */
export function ChipQuestion<T extends string | number>({ question, options, value, onChange }: { question: string; options: [T, string][]; value: T; onChange: (value: T) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-bold text-ink">{question}</legend>
      <div className="mt-2 inline-flex max-w-full flex-wrap gap-1 rounded-control border border-line bg-paper-sunk p-1">
        {options.map(([option, label]) => (
          <label
            key={String(option)}
            className={`inline-flex min-h-10 cursor-pointer items-center rounded-[10px] px-3 text-sm font-semibold transition-colors has-focus-visible:ring-2 has-focus-visible:ring-brand-700 ${
              value === option ? 'bg-brand-50 text-brand-900 shadow-card ring-1 ring-brand-700' : 'text-ink-soft hover:bg-paper-raised'
            }`}
          >
            <input type="radio" className="sr-only" name={question} checked={value === option} onChange={() => onChange(option)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
