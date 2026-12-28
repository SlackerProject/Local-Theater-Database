import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { AlphaSection, ListPage, type AlphaItem } from "@/components/AlphaList";

export const metadata: Metadata = { title: "People" };

export default function PeoplePage({ searchParams }: PageProps<"/people">) {
  return (
    <>
      <SiteHeader />
      <ListPage title="People" intro="Everyone credited on stage or behind the scenes, by last name.">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <People searchParams={searchParams} />
        </Suspense>
      </ListPage>
      <SiteFooter />
    </>
  );
}

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const NOT_A_LETTER = "^[^A-Za-z]"; // listed under "#"

// One letter at a time: there are thousands of people, too many for one page
async function People({ searchParams }: Pick<PageProps<"/people">, "searchParams">) {
  const asked = (await searchParams).letter;
  const wanted = typeof asked === "string" ? asked.toUpperCase() : "";
  const letter = LETTERS.includes(wanted) || wanted === "#" ? wanted : "A";
  const supabase = await createClient();

  const [people, { count: others }] = await Promise.all([
    peopleUnder(supabase, letter),
    supabase.from("people").select("id", { count: "exact", head: true }).eq("is_hidden", false).filter("sort_name", "match", NOT_A_LETTER),
  ]);

  return (
    <>
      <nav aria-label="Choose a letter" className="flex flex-wrap gap-1">
        {[...LETTERS, ...(others ? ["#"] : [])].map((l) => (
          <Link
            key={l}
            href={`/people?letter=${encodeURIComponent(l)}`}
            aria-current={l === letter ? "page" : undefined}
            className={`link-quiet flex h-11 w-11 items-center justify-center rounded-lg font-bold ${l === letter ? "bg-ink text-white" : "bg-soft"}`}
          >
            {l}
          </Link>
        ))}
      </nav>
      {people.length ? <AlphaSection letter={letter} group={people} /> : <p className="m-0 text-muted">No one under {letter} yet.</p>}
    </>
  );
}

// The database answers with at most 1,000 rows at a time
const PAGE = 1000;

async function peopleUnder(supabase: Awaited<ReturnType<typeof createClient>>, letter: string): Promise<AlphaItem[]> {
  const items: AlphaItem[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data } = await supabase
      .from("people")
      .select("id, slug, display_name, sort_name, credits(production_id)")
      .eq("is_hidden", false)
      .filter("sort_name", letter === "#" ? "match" : "ilike", letter === "#" ? NOT_A_LETTER : `${letter}%`)
      .order("sort_name")
      .order("id")
      .range(from, from + PAGE - 1);
    for (const p of data ?? []) {
      // One credit per production, however many roles they had in it
      const n = new Set(p.credits.map((c) => c.production_id)).size;
      items.push({
        key: p.id,
        href: `/person/${p.slug}`,
        label: p.display_name,
        sortKey: p.sort_name,
        detail: `${n} ${n === 1 ? "credit" : "credits"}`,
      });
    }
    if ((data?.length ?? 0) < PAGE) break;
  }
  return items.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
}
