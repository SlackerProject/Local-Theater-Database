import { versionLabel } from "@/lib/show-version";

// "Hamill version" with a show's title, as clear as the title itself; nothing when it has none
export function ShowVersion({ version, className = "" }: { version: string | null | undefined; className?: string }) {
  const label = versionLabel(version);
  if (!label) return null;
  return <span className={`font-semibold text-ink ${className}`}>{label}</span>;
}
