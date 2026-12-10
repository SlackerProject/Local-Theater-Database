import { Suspense } from "react";
import { redirect } from "next/navigation";

// The team now lives on Company Home; older links still arrive here
export default function CompanyTeamRedirect({ params }: PageProps<"/company/[slug]/team">) {
  return (
    <Suspense>
      <Go params={params} />
    </Suspense>
  );
}

async function Go({ params }: Pick<PageProps<"/company/[slug]/team">, "params">): Promise<null> {
  const { slug } = await params;
  redirect(`/company/${slug}/home`);
  return null;
}
