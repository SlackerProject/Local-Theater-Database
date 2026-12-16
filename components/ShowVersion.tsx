import { versionLabel } from "@/lib/show-version";

// The quiet "Hamill version" after a show's title; nothing when it has none
export function ShowVersion({ version, className = "" }: { version: string | null | undefined; className?: string }) {
  const label = versionLabel(version);
  if (!label) return null;
  return <span className={`font-normal text-muted ${className}`}>{label}</span>;
}
