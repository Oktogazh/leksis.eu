/** Two or three choices side by side, one of them held. */
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; name: string }[]; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex divide-x overflow-hidden rounded-xl border bg-surface text-sm rtl:divide-x-reverse">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-w-0 flex-1 break-words px-3 py-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset ${o.value === value ? "bg-primary/10 font-medium text-primary" : "text-content hover:bg-surface-muted"}`}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}
