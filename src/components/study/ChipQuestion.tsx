/** One question answered with a single tap. */
export function ChipQuestion<T extends string | number>({ question, options, value, onChange }: { question: string; options: [T, string][]; value: T; onChange: (value: T) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-bold text-ink">{question}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(([option, label]) => (
          <label
            key={String(option)}
            className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold transition-colors has-focus-visible:ring-2 has-focus-visible:ring-brand-700 ${
              value === option ? 'border-brand-700 bg-brand-700 text-white' : 'border-line bg-paper-raised text-ink-soft hover:bg-paper-sunk'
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
