"use client";

import { CheckCircle2Icon, CircleAlertIcon, ClockIcon, PauseCircleIcon } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { localePath } from "@/i18n/paths";
import { listingActions, readinessProblems, type OwnListing } from "@/lib/host-listings";
import { cn } from "@/lib/utils";
import { useListingCommand } from "./queries";

/** 7-qadam: moderatsiyaga yuborish (TZ 8.7). Nima yetishmasligi backend'dagi tekshiruv bilan bir xil ko'rsatiladi. */
export function PublishStep({ listing }: { listing: OwnListing }) {
  const { locale, dict } = useI18n();
  const t = dict.hostListing.publish;
  const command = useListingCommand();
  const can = listingActions(listing.status);
  const problems = readinessProblems(listing);
  const reason = listing.rejection_reason ?? "";

  const status = {
    PENDING_MODERATION: { icon: <ClockIcon />, tone: "bg-amber-50 text-amber-800", text: t.pending },
    ACTIVE: { icon: <CheckCircle2Icon />, tone: "bg-emerald-50 text-emerald-800", text: t.active },
    PAUSED: { icon: <PauseCircleIcon />, tone: "bg-sky-50 text-sky-800", text: t.paused },
    REJECTED: { icon: <CircleAlertIcon />, tone: "bg-rose-50 text-rose-800", text: formatMessage(t.rejected, { reason }) },
    HIDDEN: { icon: <CircleAlertIcon />, tone: "bg-rose-50 text-rose-800", text: formatMessage(t.hidden, { reason }) },
  } as const;
  const info = listing.status in status ? status[listing.status as keyof typeof status] : null;

  return (
    <div className="grid gap-5">
      {info && (
        <p className={cn("flex items-start gap-3 rounded-2xl p-4 text-sm [&_svg]:mt-0.5 [&_svg]:size-5 [&_svg]:shrink-0", info.tone)}>
          {info.icon}
          {info.text}
        </p>
      )}

      {can.submit &&
        (problems.length > 0 ? (
          <div className="rounded-2xl border bg-white p-4 text-sm">
            <p className="font-medium">{t.missing}</p>
            <ul className="mt-2 grid list-disc gap-1 pl-5 text-muted-foreground">
              {problems.map((p) => (
                <li key={p}>{t.problems[p]}</li>
              ))}
            </ul>
          </div>
        ) : (
          listing.status === "DRAFT" && <p className="rounded-2xl bg-primary/5 p-4 text-sm">{t.ready}</p>
        ))}

      <div className="flex flex-wrap gap-3">
        {can.submit && (
          <Button
            size="lg"
            disabled={problems.length > 0 || command.isPending}
            onClick={() => command.mutate({ id: listing.id, command: "submit" })}
          >
            {t.submit}
          </Button>
        )}
        {can.view && (
          <Link href={localePath(locale, `/listing/${listing.slug}`)} className={buttonVariants({ variant: "outline", size: "lg" })}>
            {t.viewPublic}
          </Link>
        )}
        <Link href={localePath(locale, "/host")} className={buttonVariants({ variant: "ghost", size: "lg" })}>
          {t.toDashboard}
        </Link>
      </div>
    </div>
  );
}
