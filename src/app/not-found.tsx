import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-md p-8 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-mist text-ink-2">
        <SearchX className="size-6" />
      </span>
      <h1 className="font-display mt-4 text-[22px] font-bold">Page not found</h1>
      <p className="mt-2 text-[14.5px] text-ink-2">This link doesn&apos;t go anywhere. A bill link may have been copied only in part.</p>
      <div className="mt-6 flex justify-center">
        <Button asChild>
          <Link href="/">Go to the dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
