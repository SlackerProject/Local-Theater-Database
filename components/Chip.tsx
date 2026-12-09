"use client";

// A choice drawn as a pill; ink when chosen. Pick-any by default
// (checkbox); give `name` and type="radio" for pick-one.
export function Chip({
  checked,
  onChange,
  children,
  type = "checkbox",
  name,
  small = false,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  children: React.ReactNode;
  type?: "checkbox" | "radio";
  name?: string;
  small?: boolean;
}) {
  return (
    <label
      className={`inline-flex cursor-pointer select-none items-center gap-2 rounded-full border-[1.5px] border-field font-semibold has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${small ? "min-h-10 px-3.5 text-[15px]" : "min-h-11 px-4"}`}
    >
      <input type={type} name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only" />
      {checked && (
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
      {children}
    </label>
  );
}
