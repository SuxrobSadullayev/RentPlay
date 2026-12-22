"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CheckIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { ApiError } from "@/lib/api/errors";
import {
  EMPTY_FORM,
  FORM_STEPS,
  STEPS,
  createPayload,
  firstInvalidStep,
  listingActions,
  stepPayload,
  toForm,
  validateStep,
  type Errors,
  type FormStep,
  type ListingForm,
  type OwnListing,
  type Step,
} from "@/lib/host-listings";
import { cn } from "@/lib/utils";
import { CalendarStep } from "./calendar-step";
import { FormStepFields, type CityOption } from "./form-steps";
import { ListingStatusBadge } from "./listing-status-badge";
import { PhotosStep } from "./photos-step";
import { PublishStep } from "./publish-step";
import { hostKeys } from "./queries";

const isFormStep = (s: Step): s is FormStep => (FORM_STEPS as readonly Step[]).includes(s);

/** Yangi e'lon yoki mavjudini tahrirlash (TZ 8). Mavjud e'lon brauzerda yuklanadi — doim eng yangi holati. */
export function ListingWizard({ listingId, initialStep, cities }: { listingId: string | null; initialStep: Step; cities: CityOption[] }) {
  const { dict } = useI18n();
  const errorMessage = useErrorMessage();
  const query = useQuery({
    queryKey: hostKeys.listing(listingId ?? "new"),
    queryFn: () => request<OwnListing>(backendUrl(`/host/listings/${listingId}`)),
    enabled: listingId !== null,
  });

  if (listingId === null) return <WizardBody listing={null} initialStep="console" cities={cities} />;
  if (query.isPending) return <Skeleton className="h-[32rem] rounded-3xl" />;
  if (query.isError) {
    const notFound = query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 422);
    return (
      <p role="alert" className="rounded-2xl bg-rose-50 p-4 text-rose-700">
        {notFound ? dict.hostListing.notFound : errorMessage(query.error)}
      </p>
    );
  }
  // key: forma holati e'londan BIR MARTA olinadi; keyingi saqlashlar (setQueryData) yozilayotgan matnni o'chirmaydi.
  return <WizardBody key={query.data.id} listing={query.data} initialStep={initialStep} cities={cities} />;
}

function WizardBody({ listing, initialStep, cities }: { listing: OwnListing | null; initialStep: Step; cities: CityOption[] }) {
  const { locale, dict } = useI18n();
  const t = dict.hostListing;
  const router = useRouter();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const [form, setForm] = useState<ListingForm>(() => (listing ? toForm(listing) : EMPTY_FORM));
  const [step, setStepState] = useState<Step>(initialStep);
  const [errors, setErrors] = useState<Errors>({});
  const currentYear = new Date().getFullYear();
  const index = STEPS.indexOf(step);
  const editable = listing === null || listingActions(listing.status).edit;

  const setStep = (next: Step) => {
    setErrors({});
    setStepState(next);
    // Sahifa yangilansa ham shu qadam ochilsin (faqat saqlangan e'lon uchun: yangi e'lonning URL'i hali yo'q).
    if (listing) window.history.replaceState(null, "", `?step=${next}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const set = <K extends keyof ListingForm>(key: K, value: ListingForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const saved = (updated: OwnListing) => {
    queryClient.setQueryData(hostKeys.listing(updated.id), updated);
    void queryClient.invalidateQueries({ queryKey: hostKeys.listings });
  };

  const save = useMutation({
    mutationFn: async (formStep: FormStep) => {
      if (listing) {
        return request<OwnListing>(backendUrl(`/listings/${listing.id}`), { method: "PATCH", json: stepPayload(formStep, form) });
      }
      return request<OwnListing>(backendUrl("/listings"), { method: "POST", json: createPayload(form) });
    },
    onSuccess: (updated) => {
      saved(updated);
      if (listing) {
        toast.success(t.saved);
        setStep(STEPS[index + 1]);
      } else {
        toast.success(t.created);
        router.replace(localePath(locale, `/host/listings/${updated.id}?step=photos`));
      }
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const submitFormStep = (e: FormEvent) => {
    e.preventDefault();
    if (!isFormStep(step)) return;
    const stepErrors = validateStep(step, form, currentYear);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) return;
    // Yangi e'lon: 1–3-qadamlar faqat brauzerda; 4-qadamda hammasi qayta tekshirilib, bitta so'rov bilan yaratiladi.
    if (!listing && step !== "location") {
      setStep(STEPS[index + 1]);
      return;
    }
    if (!listing) {
      const invalid = firstInvalidStep(form, currentYear);
      if (invalid) {
        setStep(invalid);
        setErrors(validateStep(invalid, form, currentYear));
        return;
      }
    }
    save.mutate(step);
  };

  // Yangi e'londa rasm/kalendar/e'lon qilish qadamlari qoralama yaratilgandan keyin ochiladi.
  const reachable = (s: Step) => listing !== null || (isFormStep(s) && STEPS.indexOf(s) <= index);

  return (
    <div className="grid gap-6">
      <Link href={localePath(locale, "/host")} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" />
        {t.back}
      </Link>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-extrabold">{listing ? t.editTitle : t.newTitle}</h1>
        {listing && <ListingStatusBadge status={listing.status} />}
      </div>

      <nav aria-label={formatMessage(t.stepOf, { current: index + 1, total: STEPS.length })} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:overflow-visible sm:px-0">
        <ol className="flex min-w-max gap-2 sm:min-w-0 sm:flex-wrap">
          {STEPS.map((s, i) => {
            const done = i < index;
            return (
              <li key={s}>
                <button
                  type="button"
                  disabled={!reachable(s)}
                  onClick={() => setStep(s)}
                  aria-current={s === step ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-45",
                    s === step ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:border-primary/40",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full text-[0.7rem]",
                      s === step ? "bg-white/20" : done ? "bg-primary/10 text-primary" : "bg-muted",
                    )}
                  >
                    {done ? <CheckIcon className="size-3" /> : i + 1}
                  </span>
                  {t.steps[s]}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <section className="rounded-3xl border bg-white p-5 shadow-sm sm:p-8">
        <p className="text-xs font-medium text-muted-foreground uppercase">
          {formatMessage(t.stepOf, { current: index + 1, total: STEPS.length })}
        </p>
        <h2 className="mt-1 mb-6 text-xl font-bold">{t.steps[step]}</h2>

        {listing && editable && (listing.status === "ACTIVE" || listing.status === "PAUSED") && (isFormStep(step) || step === "photos") && (
          <p className="mb-6 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">{t.moderationNote}</p>
        )}
        {!listing && isFormStep(step) && <p className="mb-6 rounded-2xl bg-primary/5 p-3 text-sm">{t.draftHint}</p>}

        {!editable && (isFormStep(step) || step === "photos") ? (
          <p className="rounded-2xl bg-muted p-4 text-sm">
            {formatMessage(t.readOnly, { status: listing ? dict.listingStatuses[listing.status] : "" })}
          </p>
        ) : isFormStep(step) ? (
          <form onSubmit={submitFormStep} noValidate className="grid gap-8">
            <FormStepFields step={step} form={form} set={set} errors={errors} cities={cities} />
            <div className="flex flex-wrap justify-between gap-3">
              <Button type="button" variant="ghost" disabled={index === 0} onClick={() => setStep(STEPS[index - 1])}>
                {t.prev}
              </Button>
              <Button type="submit" size="lg" disabled={save.isPending}>
                {listing ? t.saveNext : step === "location" ? t.create : t.next}
              </Button>
            </div>
          </form>
        ) : listing ? (
          <div className="grid gap-8">
            {step === "photos" && <PhotosStep listing={listing} />}
            {step === "calendar" && <CalendarStep listingId={listing.id} />}
            {step === "publish" && <PublishStep listing={listing} />}
            {step !== "publish" && (
              <div className="flex flex-wrap justify-between gap-3">
                <Button type="button" variant="ghost" onClick={() => setStep(STEPS[index - 1])}>
                  {t.prev}
                </Button>
                <Button type="button" size="lg" onClick={() => setStep(STEPS[index + 1])}>
                  {t.next}
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
