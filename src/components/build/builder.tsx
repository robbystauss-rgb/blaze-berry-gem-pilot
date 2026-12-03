import { DEFAULT_ANCHORS, isFrontPlacement } from "@/lib/crown-geometry";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { HatPreview, ShapeMark } from "@/components/hat/hat-preview";
import { CheckoutPanel } from "@/components/build/checkout-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  FAMILIES,
  FAMILY_ORDER,
  LEATHERETTES,
  PATCH_SHAPES,
  PLACEMENTS,
  colorsForFamily,
  estimateTotal,
  getLeatherette,
  type FamilyId,
  type PatchShape,
  type PatchSize,
  type Placement,
} from "@/lib/catalog";
import { resizeImage, useOrder } from "@/lib/order-store";
import type { PaymentBuild } from "@/lib/payments";
import { familyHero, stageThumb } from "@/lib/stage-photos";
import { MASTER } from "@/lib/studio-store";
import { cn } from "@/lib/utils";
import { inspectArtworkFile } from "@/lib/artwork-intake";
import { assessArtwork, type ArtworkMetadata } from "@/lib/artwork-readiness";
import { ArtworkReadiness } from "./artwork-readiness";
import { dimensionLabel, physicalPatch } from "@/lib/patch-physical";
import { quoteBuilder } from "@/lib/commerce/owner-api";
import { usePriceBook, minimumPrice } from "@/lib/commerce/use-pricebook";
import { MAX_NEW_UPLOAD_BYTES } from "@/lib/upload-limits";
import { REC_MAMA_EMAIL } from "@/lib/rec-contact";

type StepId = "hat" | "color" | "material" | "shape" | "design" | "position" | "review";

const STEP_LABEL: Record<StepId, string> = {
  hat: "Hat",
  color: "Color",
  material: "Material",
  shape: "Shape",
  design: "Design",
  position: "Place",
  review: "Review",
};

function stepsFor(patchOnly: boolean): StepId[] {
  return patchOnly
    ? ["material", "shape", "design", "review"]
    : ["hat", "color", "material", "shape", "design", "position", "review"];
}

function isReadyFamily(id: FamilyId) {
  return MASTER.models.find((model) => model.id === id)?.bucket === "ready";
}

function tooLarge(size: PatchSize, placement: Placement) {
  return size === "large" && (placement === "side" || placement === "rear");
}

const SHAPE_DETAILS: Record<PatchShape, string> = {
  Rectangle: "Clean straight edges for logos and nameplates.",
  "Rounded Rectangle": "Classic patch shape with softer corners.",
  Circle: "A balanced, traditional badge shape.",
  Oval: "A wider badge shape with a softer profile.",
  Hexagon: "A modern geometric shape with six clean sides.",
  Shield: "A heritage-style badge with a pointed base.",
  "Custom Die-Cut": "Cut to the outline of your design.",
};

const PATCH_DIMENSIONS = Object.fromEntries(
  PATCH_SHAPES.map((shape) => [
    shape,
    Object.fromEntries(
      (["small", "medium", "large"] as const).map((size) => [size, dimensionLabel(shape, size)]),
    ),
  ]),
) as Record<PatchShape, Record<PatchSize, string>>;

function shapeName(shape: PatchShape) {
  return shape === "Custom Die-Cut" ? "Custom Shape" : shape;
}

export function Builder({
  focus,
  initialOrderType,
  initialFamily,
  initialColor,
  initialMaterial,
  initialShape,
  initialSize,
  fromExample,
  paymentState,
  stripeSessionId,
}: {
  focus?: StepId;
  initialOrderType?: "hat" | "patch";
  initialFamily?: FamilyId;
  initialColor?: string;
  initialMaterial?: string;
  initialShape?: PatchShape;
  initialSize?: PatchSize;
  fromExample?: boolean;
  paymentState?: "stripe-success" | "stripe-canceled";
  stripeSessionId?: string;
}) {
  const draft = useOrder();
  const galleryKey = fromExample
    ? JSON.stringify([initialFamily, initialColor, initialMaterial, initialShape, initialSize])
    : undefined;
  const resumeExample = !!galleryKey && draft.galleryPrefillKey === galleryKey;
  const [prefillPending, setPrefillPending] = useState(
    () => Boolean(initialOrderType || initialFamily || initialColor) && !resumeExample,
  );
  const orderType = prefillPending && initialOrderType ? initialOrderType : draft.orderType;
  const familyId = prefillPending && initialFamily ? initialFamily : draft.family;
  const colorway = prefillPending
    ? initialColor !== undefined
      ? initialColor
      : initialFamily
        ? ""
        : draft.colorway
    : draft.colorway;
  const patchOnly = orderType === "patch";
  const steps = stepsFor(patchOnly);
  const [step, setStep] = useState<StepId>(
    focus ?? (draft.reorderNotice ? "review" : patchOnly ? "material" : "hat"),
  );
  const uploadGeneration = useRef(0);
  const [uploading, setUploading] = useState(false);
  const [warn, setWarn] = useState("");
  const [colorFilter, setColorFilter] = useState("");
  useEffect(() => setColorFilter(""), [familyId]);
  const [drawer, setDrawer] = useState(false);
  const [materialOpen, setMaterialOpen] = useState(false);
  const active: StepId = steps.includes(step) ? step : (steps[0] ?? "hat");
  const index = steps.indexOf(active);
  const family = FAMILIES[familyId];
  const colors = colorsForFamily(familyId);
  const leather = getLeatherette(draft.leatherette);
  const qty = Math.max(1, Number(draft.quantity) || 1);
  const legacyEstimate = estimateTotal({
    orderType,
    tier: family.tier,
    quantity: qty,
    family: familyId,
    promo: draft.promo,
  });
  const shape: PatchShape = PATCH_SHAPES.includes(draft.patchShape as PatchShape)
    ? (draft.patchShape as PatchShape)
    : "Rounded Rectangle";
  const book = usePriceBook();
  const [priced, setPriced] = useState<{
      key: string;
      value: Awaited<ReturnType<typeof quoteBuilder>>;
    } | null>(null),
    [quoteError, setQuoteError] = useState("");
  const [quoteRefresh, setQuoteRefresh] = useState(0);
  useEffect(() => {
    const refresh = () => setQuoteRefresh((v) => v + 1);
    window.addEventListener("rec-quote-refresh", refresh);
    return () => window.removeEventListener("rec-quote-refresh", refresh);
  }, []);
  const quoteInput = useMemo(
    () => ({
      orderType,
      family: familyId,
      colorway,
      leatherette: draft.leatherette,
      patchShape: shape,
      patchSize: draft.patchSize,
      quantity: qty,
      promo: draft.promo,
      email: draft.customerEmail,
    }),
    [
      orderType,
      familyId,
      colorway,
      draft.leatherette,
      shape,
      draft.patchSize,
      qty,
      draft.promo,
      draft.customerEmail,
    ],
  );
  const quoteKey = JSON.stringify(quoteInput),
    serverQuote = priced?.key === quoteKey ? priced.value : null;
  const quoteLoading = !serverQuote && !quoteError;
  useEffect(() => {
    let active = true;
    setQuoteError("");
    if (!patchOnly && !colorway) {
      setPriced(null);
      return;
    }
    const timer = setTimeout(() => {
      void quoteBuilder({ data: quoteInput })
        .then((value) => {
          if (active) {
            setPriced({ key: quoteKey, value });
            setQuoteError("");
          }
        })
        .catch((e) => {
          if (active) {
            setPriced(null);
            setQuoteError(e instanceof Error ? e.message : "Quote unavailable.");
          }
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [quoteKey, quoteRefresh, quoteInput, patchOnly, colorway]);
  const est = serverQuote
    ? {
        unit: serverQuote.unitCents / 100,
        total: serverQuote.totalCents / 100,
        bonus: serverQuote.bonus,
        fulfilled: serverQuote.fulfilled,
        purchased: qty,
        zaddy: serverQuote.discountLabel === "ZADDY",
      }
    : { ...legacyEstimate, zaddy: false };
  const totalLabel = serverQuote
    ? `$${est.total.toFixed(2)}`
    : !patchOnly && !colorway
      ? "Choose color for quote"
      : quoteError
        ? "Quote unavailable"
        : "Updating quote…";

  useEffect(() => {
    const current = useOrder.getState();
    // Hydration's first React snapshot may still be the SSR defaults. Read the
    // already restored browser store before applying an example a second time.
    if (galleryKey && useOrder.getState().galleryPrefillKey === galleryKey) {
      setPrefillPending(false);
      return;
    }
    if (initialFamily && current.family !== initialFamily) current.setFamily(initialFamily);
    if (initialOrderType && current.orderType !== initialOrderType)
      current.set("orderType", initialOrderType);
    if (initialColor !== undefined && current.colorway !== initialColor)
      current.set("colorway", initialColor);
    if (fromExample)
      current.patch({
        galleryPrefillKey: galleryKey,
        leatherette: initialMaterial!,
        patchShape: initialShape!,
        patchSize: initialSize!,
        artworkDataUrl: "",
        patchText: "",
        patchPosition: undefined,
        previewIdentity: undefined,
        patchOffsetX: 0,
        patchOffsetY: 0,
        patchScale: 1,
        placement: "front-center",
        quantity: 1,
        promo: "",
        reorderNotice:
          "Example product choices loaded. Add your own artwork; customer logos and previous discounts are not included.",
      });
    setPrefillPending(false);
  }, [
    initialColor,
    initialFamily,
    initialOrderType,
    initialMaterial,
    initialShape,
    initialSize,
    fromExample,
    resumeExample,
    galleryKey,
  ]);

  useEffect(() => {
    if (!PATCH_SHAPES.includes(draft.patchShape as PatchShape))
      draft.set("patchShape", "Rounded Rectangle");
  }, [draft.patchShape, draft]);

  useEffect(() => {
    if (!patchOnly && !isReadyFamily(familyId)) useOrder.getState().setFamily("112");
  }, [familyId, patchOnly]);

  useEffect(() => {
    if (focus) setStep(focus);
  }, [focus]);

  useEffect(() => {
    setStep((current) =>
      stepsFor(patchOnly).includes(current) ? current : stepsFor(patchOnly)[0],
    );
  }, [patchOnly]);

  useEffect(() => {
    if (active !== "color" || !colorway) return;
    document
      .getElementById(`swatch-${colorway}`)
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [active, colorway]);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.customerEmail.trim());
  const missingDesign = !draft.patchText.trim() && !draft.artworkDataUrl;
  const missingColor = !patchOnly && !colorway;
  const continueLabel =
    active === "review"
      ? missingColor
        ? "Choose a hat color"
        : !draft.customerName.trim()
          ? "Add your name"
          : !emailOk
            ? "Add your email"
            : missingDesign
              ? "Add a design"
              : "Payment options"
      : active === "hat"
        ? "Choose color"
        : active === "color" && !colorway
          ? "Choose color"
          : active === "design" && missingDesign
            ? "Add a design"
            : "Continue";

  const summary = useMemo(() => {
    return [
      "REC Mama Made custom order",
      `Name: ${draft.customerName || "(not provided)"}`,
      `Email: ${draft.customerEmail || "(not provided)"}`,
      `Type: ${patchOnly ? "Patch only" : "Custom patch hat"}`,
      patchOnly ? "" : `Hat: Richardson ${family.id} ${family.label}`,
      patchOnly ? "" : `Color: ${colorway || "(not selected)"}`,
      patchOnly
        ? ""
        : `Placement: ${PLACEMENTS.find((item) => item.id === draft.placement)?.label}`,
      `Material: ${leather.name} · ${leather.engrave}`,
      `Shape: ${shapeName(shape)}`,
      `Size: ${PATCH_DIMENSIONS[shape][draft.patchSize]} (${draft.patchSize})`,
      `Quantity: ${qty}`,
      `Design: ${draft.patchText || (draft.artworkDataUrl ? "Uploaded artwork" : "(none)")}`,
      `Notes: ${draft.notes || "(none)"}`,
      draft.promo ? `Promo: ${draft.promo}` : "",
      serverQuote?.discountLabel
        ? `Offer: ${serverQuote.discountLabel} · total $${est.total.toFixed(2)}`
        : "",
      "Proof included before production.",
    ]
      .filter(Boolean)
      .join("\n");
  }, [
    colorway,
    draft,
    family,
    leather,
    patchOnly,
    qty,
    shape,
    est.total,
    serverQuote?.discountLabel,
  ]);

  function go(next: number) {
    const target = steps[Math.min(steps.length - 1, Math.max(0, next))];
    if (target) setStep(target);
    setDrawer(false);
  }

  const [artworkCheck, setArtworkCheck] = useState<{
    source: string;
    metadata: ArtworkMetadata;
  } | null>(null);
  async function onUpload(file: File | undefined) {
    if (!file) return;
    const generation = ++uploadGeneration.current;
    setUploading(false);
    if (file.size > MAX_NEW_UPLOAD_BYTES) {
      setWarn("Please choose a file up to 3 MB. Original bytes and transparency are preserved.");
      return;
    }
    const allowed = ["image/png", "image/jpeg", "image/webp", "image/svg+xml", "application/pdf"];
    if (file.type && !allowed.includes(file.type)) {
      setWarn("Use a PNG, JPG, SVG, or PDF.");
      return;
    }
    try {
      setUploading(true);
      const metadata = await inspectArtworkFile(file);
      const result = await resizeImage(file);
      if (generation !== uploadGeneration.current) return;
      setArtworkCheck({ source: result.url, metadata });
      draft.set("artworkDataUrl", result.url);
      const longest = Math.max(result.width, result.height);
      setWarn(
        longest > 0 && longest < 600
          ? "This image may be too small for clean engraving. We’ll review it before production."
          : "",
      );
    } catch (error) {
      if (generation !== uploadGeneration.current) return;
      setWarn(
        error instanceof Error
          ? error.message
          : "Could not read that file. Your previous artwork is preserved.",
      );
    } finally {
      if (generation === uploadGeneration.current) setUploading(false);
    }
  }

  function choosePlacement(id: Placement) {
    if (tooLarge(draft.patchSize, id)) {
      setWarn("This patch size is too large for this position.");
      return;
    }
    setWarn("");
    draft.patch({
      placement: id,
      patchOffsetX: 0,
      patchOffsetY: 0,
      patchScale: 1,
      patchPosition: isFrontPlacement(id) ? { version: 2, anchor: DEFAULT_ANCHORS[id] } : undefined,
    });
  }

  const next = steps[index + 1];
  const previewReady =
    patchOnly ||
    draft.placement === "side" ||
    draft.placement === "rear" ||
    (draft.previewIdentity?.family === familyId && draft.previewIdentity?.colorway === colorway);
  const ready =
    !uploading &&
    !missingColor &&
    Boolean(draft.customerName.trim()) &&
    emailOk &&
    !missingDesign &&
    !!serverQuote &&
    !quoteError &&
    previewReady;
  const canAdvance = !(active === "color" && !colorway) && !(active === "design" && missingDesign);
  const paymentBuild: PaymentBuild = {
    customerName: draft.customerName,
    customerEmail: draft.customerEmail,
    orderType,
    family: familyId,
    colorway,
    leatherette: draft.leatherette,
    patchShape: shape,
    patchSize: draft.patchSize,
    placement: draft.placement,
    quantity: qty,
    patchText: draft.patchText,
    hasArtwork: Boolean(draft.artworkDataUrl),
    artworkDataUrl: draft.artworkDataUrl || undefined,
    previewPlacement: {
      offsetX: draft.patchOffsetX,
      offsetY: draft.patchOffsetY,
      scale: draft.patchScale,
      position: draft.patchPosition as unknown as Record<string, unknown> | undefined,
    },
    notes: draft.notes,
    promo: draft.promo,
    expectedTotalCents: serverQuote?.totalCents,
    previewVersion: 3,
    expectedPreview: draft.previewIdentity,
  };

  function focusPayment() {
    document
      .getElementById("checkout-payment")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="safe-grid lg:grid lg:min-h-[calc(100dvh-5.5rem)] lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)]">
      <h1 className="sr-only">Design your custom hat or patch</h1>
      <div className="relative min-h-[52vh] overflow-hidden bg-[radial-gradient(90%_70%_at_50%_32%,#fff_0%,#f6f1ea_58%,#e8e0d4_100%)] lg:sticky lg:top-[5.5rem] lg:h-[calc(100dvh-5.5rem)]">
        <p className="absolute left-5 top-4 z-20 text-[10px] font-semibold tracking-[0.15em] text-stage-muted uppercase sm:text-[11px]">
          Customization preview
        </p>
        <p className="absolute right-5 top-4 z-20 hidden max-w-[240px] text-right text-[11px] leading-snug text-stage-muted sm:block">
          Final engraving and placement are confirmed in your digital proof.
        </p>
        <div className="h-[52vh] min-h-[360px] sm:h-[58vh] lg:h-full lg:min-h-0">
          <HatPreview
            family={familyId}
            colorway={colorway}
            leatherette={draft.leatherette}
            shape={shape}
            size={draft.patchSize}
            placement={draft.placement}
            patchText={draft.patchText}
            artworkUrl={draft.artworkDataUrl || undefined}
            patchOnly={patchOnly}
            placementMode={active === "position"}
          />
        </div>
      </div>

      <section className="flex min-w-0 flex-col border-t border-stage-line bg-white/92 pb-28 lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-hidden lg:border-l lg:border-t-0 lg:pb-0">
        <div className="sticky top-0 z-20 flex items-center gap-2 overflow-x-auto border-b border-stage-line bg-white/94 px-5 py-3 backdrop-blur-xl sm:px-6">
          <div className="flex shrink-0 rounded-full bg-stage p-1 ring-1 ring-stage-line">
            <button
              type="button"
              onClick={() => {
                draft.set("orderType", "hat");
                setStep("hat");
              }}
              className={cn(
                "min-h-11 rounded-full px-3 text-sm font-semibold",
                !patchOnly ? "bg-primary text-primary-fg" : "text-stage-ink",
              )}
            >
              Hat
            </button>
            <button
              type="button"
              onClick={() => {
                draft.set("orderType", "patch");
                setStep("material");
              }}
              className={cn(
                "min-h-11 rounded-full px-3 text-sm font-semibold",
                patchOnly ? "bg-primary text-primary-fg" : "text-stage-ink",
              )}
            >
              Patch only
            </button>
          </div>
          {steps.map((id, stepIndex) => (
            <button
              key={id}
              type="button"
              onClick={() => setStep(id)}
              aria-current={active === id ? "step" : undefined}
              className={cn(
                "min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold",
                id === active ? "bg-primary text-primary-fg" : "text-stage-muted",
              )}
            >
              {String(stepIndex + 1).padStart(2, "0")} {STEP_LABEL[id]}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {draft.reorderNotice && (
            <div
              role="status"
              className="m-5 rounded-xl border border-stage-line bg-stage p-4 text-sm leading-6 text-stage-ink"
            >
              <p>{draft.reorderNotice}</p>
              <button
                type="button"
                className="mt-2 min-h-11 font-semibold underline"
                onClick={() => draft.set("reorderNotice", undefined)}
              >
                Dismiss reminder
              </button>
            </div>
          )}
          <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
            <p className="min-w-0 flex-1 text-sm font-semibold leading-5 text-stage-ink">
              {patchOnly
                ? "Patch only"
                : `${family.id} ${family.label}${colorway ? ` · ${colorway}` : ""}`}
              {` · ${leather.name}`}
            </p>
            <p key={est.total} className="price-tick shrink-0 text-lg font-semibold tabular-nums">
              {totalLabel}
            </p>
          </div>
          {patchOnly && (
            <p className="px-5 pt-1 text-xs leading-5 text-stage-muted sm:px-6">
              Patch only means a finished loose patch — no hat and no stitching/application.
            </p>
          )}

          {active === "hat" && (
            <div className="grid grid-cols-2 gap-3 px-5 py-4 sm:flex sm:overflow-x-auto sm:px-6">
              {FAMILY_ORDER.filter(isReadyFamily).map((id) => {
                const item = FAMILIES[id];
                const photo = familyHero(id);
                const count = colorsForFamily(id).length;
                const on = familyId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => draft.setFamily(id)}
                    aria-pressed={on}
                    className={cn(
                      "w-full min-w-0 shrink-0 overflow-hidden rounded-2xl sm:w-44 bg-white text-left shadow-[0_10px_28px_rgba(45,38,30,0.05)] ring-1 transition-transform duration-150",
                      on ? "ring-2 ring-primary" : "ring-stage-line hover:-translate-y-0.5",
                    )}
                  >
                    <span className="product-card-stage grid aspect-[4/3] place-items-center p-3">
                      {photo ? (
                        <img
                          src={photo}
                          alt=""
                          className="h-auto max-h-[82%] w-auto max-w-[90%] object-contain"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <span className="grid h-full place-items-center text-xs text-stage-muted">
                          Photos coming
                        </span>
                      )}
                    </span>
                    <span className="flex min-h-[74px] items-start justify-between gap-2 px-3 py-3">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold leading-5">
                          {id} {item.label}
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-stage-muted">
                          {count ? `${count} colors` : "Colors later"} ·{" "}
                          {book
                            ? `From $${(minimumPrice(book, id) / 100).toFixed(2)}`
                            : "Price loading…"}
                        </span>
                      </span>
                      {on && <Check className="mt-0.5 size-4 shrink-0 text-primary" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {active === "color" && (
            <div>
              <p className="px-5 pt-4 text-sm leading-6 text-stage-muted sm:px-6">
                {colors.length ? `${colors.length} colors` : "No colors listed yet"} · tap one and
                the hat changes
              </p>
              <label className="mx-5 block text-sm font-semibold sm:mx-6">
                Find exact color
                <input
                  type="search"
                  value={colorFilter}
                  onChange={(e) => setColorFilter(e.target.value)}
                  placeholder="Search this model’s colors"
                  className="mt-2 w-full rounded-xl bg-stage px-3 py-3 text-base ring-1 ring-stage-line"
                />
              </label>
              <div className="flex gap-3 overflow-x-auto px-5 py-4 sm:px-6">
                {colors
                  .filter((name) => name.toLowerCase().includes(colorFilter.trim().toLowerCase()))
                  .map((name) => {
                    const thumb = stageThumb(familyId, name);
                    const on = colorway === name;
                    return (
                      <button
                        key={name}
                        id={`swatch-${name}`}
                        type="button"
                        onClick={() => draft.set("colorway", name)}
                        className={cn(
                          "w-36 shrink-0 overflow-hidden rounded-2xl bg-white text-left shadow-[0_10px_28px_rgba(45,38,30,0.05)] ring-1",
                          on ? "ring-2 ring-primary" : "ring-stage-line",
                        )}
                      >
                        <span className="product-card-stage grid aspect-[4/3] place-items-center p-2.5">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt=""
                              className="h-auto max-h-[84%] w-auto max-w-[92%] object-contain"
                              loading="lazy"
                              decoding="async"
                            />
                          ) : (
                            <span className="grid h-full place-items-center text-xs text-stage-muted">
                              No photo yet
                            </span>
                          )}
                        </span>
                        <span className="flex min-h-14 items-start justify-between gap-1 px-3 py-2.5 text-xs font-semibold leading-5">
                          <span>{name}</span>
                          {on && <Check className="size-3.5 shrink-0 text-primary" />}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {active === "material" && (
            <div className="flex gap-3 overflow-x-auto px-5 py-4 sm:px-6">
              {LEATHERETTES.map((item) => {
                const on = draft.leatherette === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (on) setMaterialOpen(true);
                      else draft.set("leatherette", item.id);
                    }}
                    className={cn(
                      "w-44 shrink-0 overflow-hidden rounded-2xl bg-white text-left shadow-[0_10px_28px_rgba(45,38,30,0.05)] ring-1 transition-transform duration-150",
                      on ? "ring-2 ring-primary" : "ring-stage-line hover:-translate-y-0.5",
                    )}
                  >
                    <div className="aspect-[4/3] overflow-hidden bg-stage">
                      <img
                        src={item.texture}
                        alt={`${item.name} material`}
                        className="h-full w-full object-cover object-center"
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                    <span className="flex min-h-[74px] items-start justify-between gap-2 px-3 py-3">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold leading-5">{item.name}</span>
                        <span className="mt-1 block text-xs leading-5 text-stage-muted">
                          {on ? "Tap again to inspect" : item.engrave}
                        </span>
                      </span>
                      {on && <Check className="size-4 shrink-0 text-primary" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {active === "shape" && (
            <div className="px-5 py-5 sm:px-6">
              <div className="mb-4 max-w-2xl">
                <p className="text-sm font-semibold text-stage-ink">Choose the patch shape</p>
                <p className="mt-1 text-xs leading-5 text-stage-muted">
                  Custom Shape follows the outside edge of your artwork. Standard shapes use the
                  dimensions shown below.
                </p>
              </div>
              <div className="grid gap-2 min-[460px]:grid-cols-2 xl:grid-cols-3">
                {PATCH_SHAPES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => draft.set("patchShape", item)}
                    className={cn(
                      "rounded-2xl bg-stage p-3 text-left ring-1 transition",
                      shape === item ? "ring-2 ring-primary" : "ring-stage-line hover:bg-white",
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <ShapeMark shape={item} texture={leather.texture} className="w-12 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-sm font-semibold leading-5">
                          {shapeName(item)}{" "}
                          {shape === item && <Check className="size-3.5 shrink-0 text-primary" />}
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-stage-muted">
                          {SHAPE_DETAILS[item]}
                        </span>
                      </span>
                    </div>
                  </button>
                ))}
              </div>
              <div className="mt-6">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-stage-ink">Choose the size</p>
                    <p className="mt-1 text-xs text-stage-muted">
                      Approx. finished size · final proof confirms fit.
                    </p>
                  </div>
                  <p className="text-xs font-semibold text-primary">
                    Medium is the common starting point
                  </p>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {(["small", "medium", "large"] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        if (tooLarge(item, draft.placement)) {
                          setWarn("This patch size is too large for this position.");
                          return;
                        }
                        setWarn("");
                        draft.set("patchSize", item);
                      }}
                      className={cn(
                        "min-h-[74px] rounded-2xl px-4 py-3 text-left ring-1",
                        draft.patchSize === item
                          ? "bg-primary text-primary-fg ring-primary"
                          : "bg-stage text-stage-ink ring-stage-line",
                      )}
                    >
                      <span className="block text-sm font-semibold capitalize">
                        {item}
                        {item === "medium" ? " · common" : ""}
                      </span>
                      <span
                        className={cn(
                          "mt-1 block text-xs",
                          draft.patchSize === item ? "text-white/80" : "text-stage-muted",
                        )}
                      >
                        {PATCH_DIMENSIONS[shape][item]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {active === "design" && (
            <div className="grid gap-4 px-5 py-4 sm:px-6 md:grid-cols-2">
              <label className="block min-w-0">
                <span className="text-sm font-semibold">Text on the patch</span>
                <input
                  value={draft.patchText}
                  onChange={(event) => draft.set("patchText", event.target.value)}
                  placeholder="Type it. It shows on the hat."
                  className="mt-2 w-full rounded-xl bg-stage px-3 py-3 text-base ring-1 ring-stage-line"
                />
              </label>
              <label className="block min-w-0 rounded-xl bg-stage px-3 py-3 ring-1 ring-stage-line">
                <span className="text-sm font-semibold">Upload artwork</span>
                {uploading && (
                  <span className="block text-xs" role="status">
                    Checking the original file…
                  </span>
                )}
                <span className="mt-1 block text-xs leading-5 text-stage-muted">
                  PNG, JPG, WEBP, SVG, or PDF
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,application/pdf"
                  className="mt-2 block w-full max-w-full text-sm"
                  onChange={(event) => void onUpload(event.target.files?.[0])}
                />
              </label>
              {draft.artworkDataUrl && (
                <div className="md:col-span-2">
                  {artworkCheck?.source === draft.artworkDataUrl ? (
                    <ArtworkReadiness
                      result={assessArtwork(
                        artworkCheck.metadata,
                        physicalPatch(shape, draft.patchSize),
                      )}
                    />
                  ) : (
                    <p className="text-sm leading-6 text-stage-muted">
                      Saved original retained. The owner will review this artwork; upload again to
                      run current intake checks.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {active === "position" && (
            <div className="px-5 py-5 sm:px-6">
              <div
                className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
                role="group"
                aria-label="Patch placement"
              >
                {PLACEMENTS.map((option) => (
                  <button
                    type="button"
                    key={option.id}
                    aria-pressed={draft.placement === option.id}
                    disabled={tooLarge(draft.patchSize, option.id)}
                    onClick={() => choosePlacement(option.id)}
                    className={cn(
                      "min-h-11 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-stage-line disabled:opacity-40",
                      draft.placement === option.id
                        ? "bg-primary text-primary-fg"
                        : "bg-stage text-stage-ink",
                    )}
                  >
                    {option.label}
                    {option.id === "side" || option.id === "rear" ? " patch" : ""}
                  </button>
                ))}
              </div>
              <p className="max-w-xl text-sm leading-6 text-stage-ink">
                Drag the patch on the front photo, or focus it and use arrow keys. Use Reset to
                center it and Guides to check the usable area. Size controls select actual patch
                dimensions. Side and rear photos are reference views awaiting calibration.
                {draft.placement
                  ? ` Now: ${PLACEMENTS.find((item) => item.id === draft.placement)?.label}.`
                  : ""}
              </p>
            </div>
          )}

          {active === "review" && (
            <div className="px-5 py-4 sm:px-6">
              <ul className="grid gap-2 text-sm md:grid-cols-2">
                <ReviewRow
                  label={patchOnly ? "Patch only" : `Richardson ${family.id}`}
                  value={
                    patchOnly ? "Loose patch" : `${family.label}${colorway ? ` · ${colorway}` : ""}`
                  }
                  onEdit={() => setStep(patchOnly ? "material" : "hat")}
                />
                <ReviewRow
                  label="Material"
                  value={`${leather.name} · ${leather.engrave}`}
                  onEdit={() => setStep("material")}
                />
                <ReviewRow
                  label="Shape & size"
                  value={`${shapeName(shape)} · ${PATCH_DIMENSIONS[shape][draft.patchSize]}`}
                  onEdit={() => setStep("shape")}
                />
                <ReviewRow
                  label="Design"
                  value={
                    draft.patchText || (draft.artworkDataUrl ? "Uploaded artwork" : "Not added")
                  }
                  onEdit={() => setStep("design")}
                />
                {!patchOnly && (
                  <ReviewRow
                    label="Position"
                    value={PLACEMENTS.find((item) => item.id === draft.placement)?.label ?? ""}
                    onEdit={() => setStep("position")}
                  />
                )}
              </ul>
              <p className="mt-4 rounded-xl bg-stage px-4 py-3 text-sm leading-6 text-stage-ink">
                <strong>What happens next:</strong> Check your price and payment options here. We’ll
                send a digital proof to the email you enter below. You approve it before your build
                goes into production.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_6rem]">
                <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
                  Name
                  <input
                    value={draft.customerName}
                    onChange={(event) => draft.set("customerName", event.target.value)}
                    autoComplete="name"
                    className="min-w-0 rounded-xl bg-stage px-3 py-3 font-normal ring-1 ring-stage-line"
                  />
                </label>
                <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
                  Proof email
                  <input
                    value={draft.customerEmail}
                    onChange={(event) => draft.set("customerEmail", event.target.value)}
                    type="email"
                    autoComplete="email"
                    className="min-w-0 rounded-xl bg-stage px-3 py-3 font-normal ring-1 ring-stage-line"
                  />
                </label>
                <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
                  Quantity
                  <input
                    type="number"
                    min={1}
                    value={draft.quantity}
                    onChange={(event) => draft.set("quantity", Number(event.target.value) || 1)}
                    className="min-w-0 rounded-xl bg-stage px-3 py-3 font-normal ring-1 ring-stage-line"
                  />
                </label>
              </div>
              <p className="mt-3 text-sm leading-6 text-stage-muted">
                {patchOnly
                  ? "Patch only"
                  : family.tier === "premium"
                    ? "Premium hat + patch"
                    : "Standard hat + patch"}{" "}
                ·{" "}
                {serverQuote ? `$${est.unit.toFixed(2)} each` : "Choose options for current price"}
                {est.bonus ? ` · ${est.bonus} bonus hat${est.bonus === 1 ? "" : "s"}` : ""} · Proof
                included before engraving.
              </p>
              <input
                value={draft.promo}
                onChange={(event) => draft.set("promo", event.target.value)}
                placeholder="Promo code"
                aria-label="Promo code"
                className="mt-3 w-full rounded-xl bg-stage px-3 py-3 text-sm ring-1 ring-stage-line"
              />
              {serverQuote?.discountCents ? (
                <p role="status" className="mt-2 text-sm text-stage-ink">
                  {serverQuote.discountLabel} applied · −$
                  {(serverQuote.discountCents / 100).toFixed(2)}
                </p>
              ) : null}
              {quoteError && (
                <p role="alert" className="cc-error">
                  {quoteError}
                </p>
              )}
              {quoteLoading && (
                <p role="status" className="cc-help">
                  Checking current price and promotion…
                </p>
              )}
              <textarea
                value={draft.notes}
                onChange={(event) => draft.set("notes", event.target.value)}
                rows={3}
                placeholder="Notes for the proof"
                aria-label="Notes for the proof"
                className="mt-3 w-full resize-y rounded-xl bg-stage px-3 py-3 text-sm ring-1 ring-stage-line"
              />
              <div className="mt-4 flex flex-wrap gap-2">
                {ready ? (
                  <Button type="button" onClick={focusPayment}>
                    Payment options
                  </Button>
                ) : (
                  <Button type="button" disabled>
                    {continueLabel}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void navigator.clipboard.writeText(summary)}
                >
                  Copy build
                </Button>
                <a
                  className={buttonVariants({ variant: "outline" })}
                  href={`mailto:${REC_MAMA_EMAIL}?subject=${encodeURIComponent("REC Mama Made order")}&body=${encodeURIComponent(summary)}`}
                >
                  Email this build
                </a>
              </div>
              {ready && (
                <CheckoutPanel
                  build={paymentBuild}
                  total={est.total}
                  paymentState={paymentState}
                  stripeSessionId={stripeSessionId}
                />
              )}
            </div>
          )}

          {warn && <p className="px-5 pb-3 text-sm leading-6 text-stage-ink sm:px-6">{warn}</p>}
        </div>

        <div className="hidden items-center justify-between gap-3 border-t border-stage-line bg-white px-5 py-4 sm:px-6 lg:flex">
          <p className="text-lg font-semibold tabular-nums">{totalLabel}</p>
          <Button
            type="button"
            disabled={next ? !canAdvance : !ready}
            onClick={() => {
              if (next && canAdvance) go(index + 1);
              else if (!next && ready) focusPayment();
            }}
          >
            {next && canAdvance ? `Continue · ${STEP_LABEL[next]}` : continueLabel}
          </Button>
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-stage-line bg-white/94 px-5 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] shadow-[0_-12px_34px_rgba(45,38,30,0.08)] backdrop-blur-xl lg:hidden">
        <button
          type="button"
          className="mb-1 min-h-6 text-xs font-semibold text-stage-muted"
          onClick={() => setDrawer((value) => !value)}
        >
          Your build
        </button>
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-stage-photo ring-1 ring-stage-line">
            {patchOnly ? (
              <span className="grid h-full place-items-center text-[0.6rem]">Patch</span>
            ) : (
              <img
                src={stageThumb(familyId, colorway) ?? familyHero(familyId) ?? ""}
                alt=""
                className="h-auto max-h-[90%] w-auto max-w-[92%] object-contain"
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{totalLabel}</p>
            <p className="truncate text-xs text-stage-muted">
              {STEP_LABEL[active]} · {index + 1} of {steps.length}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={active === "review" ? !ready : !canAdvance}
            onClick={() => {
              if (active !== "review" && canAdvance) go(index + 1);
              else if (active === "review" && ready) focusPayment();
            }}
          >
            {continueLabel}
          </Button>
        </div>
      </div>

      {drawer && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-bg/50 p-0 lg:hidden"
          onClick={() => setDrawer(false)}
        >
          <div
            className="max-h-[82dvh] w-full overflow-auto rounded-t-3xl bg-white p-5 pb-24 text-stage-ink shadow-[0_-18px_50px_rgba(45,38,30,0.14)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="font-display text-3xl">Your build</h2>
            <div className="mt-4 space-y-1 text-sm leading-6">
              <p>{patchOnly ? "Patch only" : `${family.id} ${family.label}`}</p>
              <p>{colorway || "Color not chosen"}</p>
              <p>
                {leather.name} · {leather.engrave}
              </p>
              <p>
                {shapeName(shape)} · {PATCH_DIMENSIONS[shape][draft.patchSize]}
              </p>
              {!patchOnly && <p>{PLACEMENTS.find((item) => item.id === draft.placement)?.label}</p>}
              <p>
                {draft.patchText || (draft.artworkDataUrl ? "Uploaded artwork" : "No design yet")}
              </p>
            </div>
            <p className="mt-3 text-lg font-semibold">{totalLabel}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {!patchOnly && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setStep("color");
                    setDrawer(false);
                  }}
                >
                  Edit color
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setStep("material");
                  setDrawer(false);
                }}
              >
                Edit material
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setStep("design");
                  setDrawer(false);
                }}
              >
                Edit design
              </Button>
            </div>
          </div>
        </div>
      )}

      {materialOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-bg/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90dvh] w-[min(560px,100%)] overflow-auto rounded-3xl bg-white text-stage-ink shadow-[0_24px_70px_rgba(45,38,30,0.18)]">
            <div className="aspect-[4/3] overflow-hidden bg-stage">
              <img
                src={leather.detail}
                alt={`${leather.name} material detail`}
                className="h-full w-full object-cover object-center"
              />
            </div>
            <div className="p-5 sm:p-6">
              <h2 className="font-display text-[clamp(2rem,8vw,3rem)] leading-tight">
                {leather.name}
              </h2>
              <p className="mt-2 text-sm leading-6">{leather.engrave}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button type="button" onClick={() => setMaterialOpen(false)}>
                  Use this material
                </Button>
                <Button type="button" variant="outline" onClick={() => setMaterialOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ReviewRow({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <li className="flex min-w-0 items-center justify-between gap-3 rounded-xl bg-stage px-3 py-3 ring-1 ring-stage-line/70">
      <span className="min-w-0">
        <span className="block text-xs text-stage-muted">{label}</span>
        <span className="mt-0.5 block break-words font-medium leading-5">{value}</span>
      </span>
      <button
        type="button"
        className="min-h-11 shrink-0 px-2 text-sm font-semibold text-primary"
        onClick={onEdit}
      >
        Edit
      </button>
    </li>
  );
}
