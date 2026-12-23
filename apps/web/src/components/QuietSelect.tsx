import type { ReactNode } from "react";

/** A list that looks like its `children`: the device's own list opens from them. */
export function QuietSelect({
  label,
  value,
  onChange,
  options,
  className = "",
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={`relative inline-flex items-center focus-within:ring-2 ${className}`}>
      <span aria-hidden>{children}</span>
      {/* 16 px: under that, iOS zooms into the page. */}
      <select
        aria-label={label}
        title={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}
