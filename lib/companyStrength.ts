// Company Home's page strength: what a company page and its upcoming shows
// have, and for anything missing, the exact place to add it.

export type StrengthItem = { label: string; done: boolean; href: string };
export type StrengthGroup = { title: string; href?: string; items: StrengthItem[] };

type Org = {
  id: string;
  slug: string;
  description: string | null;
  website_url: string | null;
  home_location_id: string | null;
  season_start_month: number | null;
  ticket_price: number | null;
  ticket_prices: string | null;
  tickets_url: string | null;
  founded_year: number | null;
  facebook_url: string | null;
  instagram_url: string | null;
  youtube_url: string | null;
};

export type UpcomingShow = {
  id: string;
  slug: string;
  title: string;
  hasPoster: boolean;
  hasDates: boolean;
  performances: number;
  credits: number;
  ticketUrl: string | null;
};

export function companyStrength(org: Org, upcoming: UpcomingShow[]): StrengthGroup[] {
  const field = (key: string) => `/edit/company/${org.slug}?field=${key}`;
  const company: StrengthGroup = {
    title: "Company Details",
    items: [
      { label: "About", done: !!org.description?.trim(), href: field("description") },
      { label: "Website", done: !!org.website_url, href: field("website_url") },
      { label: "Primary venue", done: !!org.home_location_id, href: field("home_location_id") },
      { label: "Season months", done: org.season_start_month != null, href: field("season_start_month") },
      { label: "Ticket prices", done: org.ticket_price != null || !!org.ticket_prices?.trim(), href: field("ticket_price") },
      { label: "Tickets link", done: !!org.tickets_url, href: field("tickets_url") },
      { label: "Year founded", done: org.founded_year != null, href: field("founded_year") },
      { label: "A social media link", done: !!(org.facebook_url || org.instagram_url || org.youtube_url), href: field("facebook_url") },
      { label: "An upcoming show", done: upcoming.length > 0, href: `/add?company=${org.id}` },
    ],
  };
  const shows = upcoming.map((p) => {
    const edit = `/edit/production/${p.slug}`;
    return {
      title: p.title,
      href: `/production/${p.slug}`,
      items: [
        { label: "Poster", done: p.hasPoster, href: `${edit}#poster-h` },
        { label: "Opening and closing dates", done: p.hasDates, href: `${edit}?field=opening_date` },
        { label: "Performance times", done: p.performances > 0, href: `${edit}#performances` },
        { label: "Cast and crew", done: p.credits > 0, href: `/add?to=${p.id}` },
        { label: "Tickets link", done: !!(p.ticketUrl || org.tickets_url), href: `${edit}?field=ticket_url` },
      ],
    };
  });
  // The soonest show first: its gaps matter most right now
  return [...shows, company];
}
