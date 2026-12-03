import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, Box, Layers3, ScanLine, Sparkles } from "lucide-react";
import { useState } from "react";
import { brandLogo } from "@/lib/brand-images";
import { buttonVariants } from "@/components/ui/button";
import { type FamilyId } from "@/lib/catalog";
import { HAT_MODEL_LABELS, hatModelPath } from "@/lib/hat-models";
import { familyHero, galleryWork } from "@/lib/stage-photos";
import { drivePhoto, useStudio } from "@/lib/studio-store";
import { useOrder } from "@/lib/order-store";
import {
  getPublicDocument,
  getPublicGallery,
  getStorefrontPreview,
} from "@/lib/commerce/owner-api";
import { DEFAULT_STOREFRONT, storefrontSchema } from "@/lib/commerce/owner-schemas";
import { usePriceBook, minimumPrice } from "@/lib/commerce/use-pricebook";
import { PublishedGallery } from "@/components/layout/published-gallery";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): { ownerPreview?: boolean } => ({
    ownerPreview: s.ownerPreview === true || s.ownerPreview === "true" ? true : undefined,
  }),
  loaderDeps: ({ search }) => ({ ownerPreview: search.ownerPreview ?? false }),
  loader: async ({ deps }) => {
    const value = deps.ownerPreview
      ? await getStorefrontPreview()
      : await getPublicDocument({ data: { scope: "storefront", key: "main" } });
    return {
      content: storefrontSchema.parse(value ?? DEFAULT_STOREFRONT),
      projects: await getPublicGallery(),
      preview: deps.ownerPreview,
    };
  },
  head: ({ loaderData }) => ({
    meta: [
      ...(loaderData?.content.seoTitle ? [{ title: loaderData.content.seoTitle }] : []),
      ...(loaderData?.content.seoDescription
        ? [{ name: "description", content: loaderData.content.seoDescription }]
        : []),
      ...(loaderData?.preview ? [{ name: "robots", content: "noindex, nofollow" }] : []),
    ],
  }),
  component: Home,
});

const FEATURED: { id: FamilyId; kicker: string }[] = [
  { id: "112", kicker: "Classic mesh-back" },
  { id: "112P", kicker: "Printed trucker" },
  { id: "256", kicker: "Umpqua Gramps Cap" },
  { id: "112PFP", kicker: "Printed five-panel" },
];

const FLOW = [
  {
    label: "Build it",
    detail: "Pick your hat and patch, then upload a logo or add your own text.",
  },
  {
    label: "Review your order",
    detail: "Check your design, quantity and current price before choosing a payment option.",
  },
  {
    label: "Approve your proof",
    detail: "Review the final engraving and placement before we start making it.",
  },
];

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function Home() {
  const { content, projects, preview } = Route.useLoaderData();
  const book = usePriceBook();
  const work = useStudio((state) => state.work);
  const photos = galleryWork(work);
  const featured112 =
    projects.find((project) => project.published.featured && project.published.family === "112") ??
    projects.find((project) => project.published.family === "112");
  const cover = featured112?.media.find((item) => item.id === featured112.published.coverId);
  const existingWork = photos.find((entry) => entry.decision.modelId === "112") ?? photos[0];
  const sources = [
    content.heroMediaId
      ? {
          url: "/api/media/" + content.heroMediaId,
          alt: "Finished custom work from REC Mama Made",
          label: "Actual REC Mama Made work",
          position: `${content.focalX}% ${content.focalY}%`,
        }
      : null,
    cover
      ? {
          url: `/api/media/${cover.id}?v=${cover.version}`,
          alt: cover.alt || featured112?.published.title || "Finished Richardson 112 custom hat",
          label: "Finished Richardson 112",
        }
      : null,
    existingWork && drivePhoto(existingWork.item.driveId, 900)
      ? {
          url: drivePhoto(existingWork.item.driveId, 900)!,
          srcSet: existingWork.item.driveId.startsWith("/")
            ? undefined
            : `${drivePhoto(existingWork.item.driveId, 480)} 480w, ${drivePhoto(existingWork.item.driveId, 720)} 720w, ${drivePhoto(existingWork.item.driveId, 900)} 900w`,
          alt: "Finished custom hat made by REC Mama Made",
          label:
            existingWork.decision.modelId === "112"
              ? "Finished Richardson 112"
              : "Actual REC Mama Made work",
        }
      : null,
  ];
  const [failedPhotoUrls, setFailedPhotoUrls] = useState<string[]>([]);
  const hero = sources.find((source) => source && !failedPhotoUrls.includes(source.url));
  const headline =
    content.heroTitle === DEFAULT_STOREFRONT.heroTitle
      ? "Custom patch hats, made for you."
      : content.heroTitle;
  const intro =
    content.heroText === DEFAULT_STOREFRONT.heroText
      ? "Pick a Richardson hat, add your logo or text, and approve a digital proof before we make it."
      : content.heroText;
  const heroPrice = book ? minimumPrice(book, "112") : null;
  const ctaLabel =
    content.ctaLabel === DEFAULT_STOREFRONT.ctaLabel ? "Build my hat" : content.ctaLabel;

  return (
    <>
      {preview && (
        <div className="cc-notice" role="status">
          Private draft preview · Customers see the published version.
        </div>
      )}
      <section className="home-reveal">
        <div className="site-container relative z-10 grid items-center gap-6 py-6 sm:gap-10 sm:py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:py-14">
          <div className="min-w-0">
            <div className="mb-4 flex items-center gap-3 sm:mb-5">
              <img
                src={brandLogo.src}
                srcSet={brandLogo.srcSet}
                sizes="(min-width: 640px) 64px, 48px"
                alt=""
                width={1536}
                height={1536}
                className="size-12 rounded-xl sm:size-16"
              />
              <p className="tech-label">REC Mama Made · Custom hats &amp; patches</p>
            </div>
            <h1 className="max-w-[14ch] font-display text-[clamp(2.55rem,6.3vw,5.8rem)] font-bold leading-[0.99] tracking-[-0.05em] text-ink">
              {headline}
            </h1>
            <p className="mt-4 max-w-[48ch] text-base leading-7 text-bark sm:text-lg">{intro}</p>
            <p className="mt-3 text-sm font-bold text-ink sm:text-base">
              {heroPrice !== null && Number.isFinite(heroPrice)
                ? `Richardson 112 + custom patch from ${usd.format(heroPrice / 100)}`
                : "See current hat and patch pricing in the builder"}
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5 sm:gap-3">
              <Link
                to={content.ctaPath}
                search={content.ctaPath === "/order" ? { type: "hat" } : undefined}
                onClick={() => useOrder.getState().set("orderType", "hat")}
                className={buttonVariants({ size: "lg" })}
              >
                {ctaLabel} <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                to="/quote-request"
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                Get a bulk quote
              </Link>
            </div>
            <Link
              to="/actual-work"
              className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink underline underline-offset-4"
            >
              See finished work <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>

          {hero ? (
            <figure className="relative isolate overflow-hidden rounded-[1.65rem] border border-border bg-stage-photo shadow-[0_18px_48px_rgba(45,38,30,0.12)]">
              <img
                src={hero.url}
                alt={hero.alt}
                srcSet={hero.srcSet}
                sizes="(min-width: 1024px) min(50vw, 620px), calc(100vw - 32px)"
                className={`aspect-[4/3] w-full sm:aspect-[5/4] ${hero.position ? "object-cover" : "bg-white object-contain"}`}
                style={{ objectPosition: hero.position ?? "center" }}
                fetchPriority="high"
                onError={() => setFailedPhotoUrls((urls) => [...urls, hero.url])}
              />
              <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-5 pb-4 pt-10 text-sm font-semibold text-white">
                {hero.label}
              </figcaption>
            </figure>
          ) : (
            <Link
              to="/actual-work"
              className="grid min-h-40 place-content-center rounded-[1.65rem] border border-border bg-stage-photo p-6 text-center text-sm font-semibold text-ink underline underline-offset-4"
            >
              Explore finished work from our shop
            </Link>
          )}
        </div>
      </section>

      <div className="site-container">
        <div className="metal-line" />
      </div>

      <section className="site-container section-space">
        <div className="safe-grid grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(240px,0.42fr)] md:items-end">
          <div>
            <p className="tech-label">WHAT TO EXPECT</p>
            <h2 className="mt-3 max-w-3xl font-display text-[clamp(2.35rem,7vw,4.8rem)] font-bold leading-[0.98] tracking-[-0.05em] text-ink">
              From your design to a finished hat.
            </h2>
          </div>
          <p className="max-w-[48ch] text-sm leading-7 text-bark md:justify-self-end">
            The builder shows an estimate and a live preview. Your digital proof is what you approve
            before production.
          </p>
        </div>

        <ol className="mt-7 grid gap-3 sm:grid-cols-3">
          {FLOW.map((step, index) => (
            <li key={step.label} className="hairline-card lift-card rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <span className="font-display text-2xl font-semibold text-primary/80">
                  {String(index + 1).padStart(2, "0")}
                </span>
                {index < FLOW.length - 1 ? (
                  <ArrowRight className="size-4 text-subtle" />
                ) : (
                  <BadgeCheck className="size-4 text-accent" />
                )}
              </div>
              <h3 className="mt-3 text-xl font-bold text-ink">{step.label}</h3>
              <p className="mt-2 text-sm leading-6 text-bark">{step.detail}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="site-container section-space pt-0">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="tech-label">VERIFIED CATALOG / 03</p>
            <h2 className="mt-3 font-display text-[clamp(2.3rem,6vw,4rem)] font-bold leading-tight text-ink">
              Start with the right hat.
            </h2>
          </div>
          <Link
            to="/hats"
            className="flex min-h-11 items-center gap-2 self-start text-sm font-bold text-primary transition-colors hover:text-primary-2 sm:self-auto"
          >
            Explore all ready models <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {FEATURED.map(({ id, kicker }) => {
            const photo = familyHero(id);
            return (
              <Link
                key={id}
                to={hatModelPath(id)}
                className="premium-card group overflow-hidden rounded-[1.6rem] bg-white"
              >
                <div className="product-card-stage relative grid aspect-[4/3] min-h-56 place-items-center border-b border-border/80 p-5">
                  <div className="absolute left-4 top-4 z-20 rounded-full border border-border bg-white/88 px-2.5 py-1 text-[0.6rem] font-extrabold tracking-[0.11em] text-bark uppercase backdrop-blur-md">
                    Richardson {id}
                  </div>
                  {photo ? (
                    <img
                      src={photo}
                      alt={`${id} ${HAT_MODEL_LABELS[id]}`}
                      className="relative z-10 h-auto max-h-[78%] w-auto max-w-[86%] object-contain transition-transform duration-300 group-hover:scale-[1.03]"
                      loading="lazy"
                      fetchPriority="low"
                      decoding="async"
                    />
                  ) : (
                    <p className="text-sm text-bark">Verified photo unavailable</p>
                  )}
                </div>
                <div className="px-5 py-5">
                  <p className="tech-label">{kicker}</p>
                  <h3 className="mt-2 text-lg font-bold leading-snug text-ink">
                    {id} {HAT_MODEL_LABELS[id]}
                  </h3>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <p className="text-sm text-bark">
                      {book
                        ? `From $${(minimumPrice(book, id) / 100).toFixed(2)}`
                        : "Choose options for current price"}
                    </p>
                    <ArrowRight className="size-4 shrink-0 text-primary transition-transform duration-200 group-hover:translate-x-1" />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="site-container section-space pt-0">
        <div className="safe-grid grid gap-4 lg:grid-cols-[0.82fr_1.18fr]">
          <div className="tech-panel rounded-[1.8rem] p-6 sm:p-8">
            <div className="flex size-11 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.07]">
              <Layers3 className="size-5 text-primary" />
            </div>
            <p className="mt-8 tech-label">REAL MATERIAL LIBRARY / 04</p>
            <h2 className="mt-3 font-display text-[clamp(2.15rem,5vw,3.4rem)] font-bold leading-[1.02] text-ink">
              Actual material samples. No fake swatches.
            </h2>
            <p className="mt-5 max-w-[58ch] text-sm leading-7 text-bark">
              Explore 31 named material swatches from our photographed sample sheet. The finish and
              engraving contrast are confirmed in your proof.
            </p>
            <Link
              to="/order"
              search={{ type: "hat" }}
              className={`${buttonVariants({ variant: "outline" })} mt-7`}
            >
              Open material builder <ArrowRight className="size-4" />
            </Link>
          </div>

          <div className="tech-panel rounded-[1.8rem] p-6 sm:p-8">
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                {
                  icon: ScanLine,
                  title: "Live preview",
                  copy: "See the selected hat, material, shape, artwork, and placement update as you build.",
                },
                {
                  icon: BadgeCheck,
                  title: "Digital proof",
                  copy: "Final engraving and placement are confirmed before production begins.",
                },
                {
                  icon: Box,
                  title: "Two product paths",
                  copy: "Build a complete custom hat or order the finished patch by itself.",
                },
              ].map(({ icon: Icon, title, copy }) => (
                <div key={title} className="hairline-card rounded-2xl p-5">
                  <Icon className="size-5 text-accent" />
                  <h3 className="mt-7 text-lg font-bold text-ink">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-bark">{copy}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-2xl border border-primary/15 bg-primary/[0.045] p-5">
              <div className="flex items-center gap-2 text-primary">
                <Sparkles className="size-4" />
                <span className="text-xs font-extrabold tracking-[0.12em] uppercase">
                  REC standard
                </span>
              </div>
              <p className="mt-3 text-sm leading-6 text-bark">
                Real product photography stays the source of truth. Missing product angles are shown
                as unavailable instead of being generated or substituted.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="site-container section-space pt-0">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="tech-label">ACTUAL WORK / 05</p>
            <h2 className="mt-3 font-display text-[clamp(2.3rem,6vw,4rem)] font-bold leading-tight text-ink">
              Built in the real world.
            </h2>
          </div>
          <Link
            to="/actual-work"
            className="flex min-h-11 items-center gap-2 self-start text-sm font-bold text-primary hover:text-primary-2 sm:self-auto"
          >
            Open full gallery <ArrowRight className="size-4" />
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {photos.slice(0, 4).map((entry, index) => (
            <Link
              key={entry.item.id}
              to="/actual-work"
              className="group relative overflow-hidden rounded-[24px] border border-border bg-white shadow-[0_14px_38px_rgba(45,38,30,0.07)]"
            >
              <div className="aspect-[4/5] overflow-hidden bg-stage-photo">
                <img
                  src={drivePhoto(entry.item.driveId, 900) ?? ""}
                  alt="Finished REC Mama Made work"
                  className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.025]"
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/78 via-black/22 to-transparent px-4 pb-4 pt-16">
                <span className="text-[0.62rem] font-extrabold tracking-[0.13em] text-white/85 uppercase">
                  Build {String(index + 1).padStart(2, "0")}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="site-container page-bottom-space">
        <div className="tech-panel tech-grid rounded-[2rem] px-6 py-12 text-center sm:px-12 sm:py-16 lg:px-16 lg:py-20">
          <p className="tech-label">READY / 06</p>
          <h2 className="hero-title mx-auto mt-4 max-w-4xl font-display text-[clamp(2.7rem,8vw,5.8rem)] font-bold leading-[0.94] tracking-[-0.055em]">
            Build something worth wearing.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-bark sm:text-base">
            Start with a real hat, pick your actual material, add your design, and see the build
            take shape before it goes to production.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 min-[420px]:flex-row min-[420px]:flex-wrap">
            <Link to="/order" search={{ type: "hat" }} className={buttonVariants({ size: "lg" })}>
              Launch builder <ArrowRight className="size-4" />
            </Link>
            <Link to="/actual-work" className={buttonVariants({ variant: "outline", size: "lg" })}>
              See finished work
            </Link>
          </div>
        </div>
      </section>
      {content.showFeaturedWork && (
        <div className="site-container section-space">
          <PublishedGallery projects={projects} featured />
        </div>
      )}
      {content.leadTime && content.leadTime !== DEFAULT_STOREFRONT.leadTime && (
        <p className="site-container page-bottom-space text-center text-bark">{content.leadTime}</p>
      )}
    </>
  );
}
