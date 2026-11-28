"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useOptionalPlatform } from "@/context/PlatformContext";
import { DOOR_CATALOG } from "@/data/catalog";
import { calculateCartSummary } from "@/domain/wpc/pricing-engine";
import type {
  CartItem,
  CoreOptionId,
  CustomerMode,
  CustomerTrack,
  DimensionOptionId,
  DoorModel,
  FrameOptionId,
  Locale,
} from "@/domain/wpc/types";
import { CollectionsSection } from "./CollectionsSection";
import { DoorQuickViewModal } from "./DoorQuickViewModal";
import { FactoryTrustSection } from "./FactoryTrustSection";
import { HeroSection } from "./HeroSection";
import { QuickRfqSection } from "./QuickRfqSection";
import { QuoteCartDrawer } from "./QuoteCartDrawer";
import { SegmentsSplitSection } from "./SegmentsSplitSection";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import { TieredPricingStudio } from "./TieredPricingStudio";
import { WpcEngineeringSection } from "./WpcEngineeringSection";

export function HomePlatformClient() {
  const platform = useOptionalPlatform();

  // Standalone fallbacks when rendered in isolated unit tests without PlatformProvider
  const [localLocale, setLocalLocale] = useState<Locale>("ar");
  const [localMode, setLocalMode] = useState<CustomerMode>("b2c");
  const [localCartOpen, setLocalCartOpen] = useState<boolean>(false);
  const [localCartItems, setLocalCartItems] = useState<CartItem[]>([]);

  const locale = platform ? platform.locale : localLocale;
  const mode = platform ? platform.mode : localMode;
  const cartItems = platform ? platform.cartItems : localCartItems;

  // Studio shared state
  const [selectedDoorId, setSelectedDoorId] = useState<string>(
    platform?.rfqPrefill.doorId ?? DOOR_CATALOG[0]!.id
  );
  const [selectedFinishId, setSelectedFinishId] = useState<string>(
    DOOR_CATALOG[0]!.defaultFinishId
  );
  const [customerTrack, setCustomerTrack] = useState<CustomerTrack>(
    platform?.rfqPrefill.customerTrack ?? (mode === "b2b" ? "contractor" : "homeowner")
  );
  const [studioQuantity, setStudioQuantity] = useState<number>(
    platform?.rfqPrefill.quantity ?? (mode === "b2b" ? 50 : 6)
  );

  const [quickViewDoor, setQuickViewDoor] = useState<DoorModel | null>(null);
  const [rfqNotes, setRfqNotes] = useState<string>(
    platform?.rfqPrefill.notes ?? ""
  );
  const [rfqIncludeInstall, setRfqIncludeInstall] = useState<boolean>(
    platform?.rfqPrefill.includeInstallation ?? true
  );

  // Sync context-based RFQ prefill (e.g. when returning from /catalog or /products/[slug])
  useEffect(() => {
    if (!platform) return;
    if (platform.rfqPrefill.notes) {
      setRfqNotes(platform.rfqPrefill.notes);
    }
    if (platform.rfqPrefill.doorId) {
      setSelectedDoorId(platform.rfqPrefill.doorId);
    }
    if (platform.rfqPrefill.quantity) {
      setStudioQuantity(platform.rfqPrefill.quantity);
    }
    if (platform.rfqPrefill.customerTrack) {
      setCustomerTrack(platform.rfqPrefill.customerTrack);
    }
    setRfqIncludeInstall(platform.rfqPrefill.includeInstallation);
  }, [platform]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    document.title =
      locale === "ar"
        ? "سنديان SINDEAN | مصنع أبواب WPC السعودي — تسعير متدرج للأفراد والمشاريع"
        : "SINDEAN | Saudi WPC Doors Factory — Tiered B2C & B2B Pricing";
  }, [locale]);

  const localCartSummary = useMemo(
    () => calculateCartSummary(localCartItems),
    [localCartItems]
  );
  const cartSummary = platform ? platform.cartSummary : localCartSummary;

  const scrollToElement = (elementId: string) => {
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleToggleLocale = () => {
    if (platform) {
      platform.toggleLocale();
    } else {
      setLocalLocale((prev) => (prev === "ar" ? "en" : "ar"));
    }
  };

  const handleChangeMode = (nextMode: CustomerMode) => {
    if (platform) {
      platform.setMode(nextMode);
    } else {
      setLocalMode(nextMode);
    }
    if (nextMode === "b2b") {
      if (customerTrack === "homeowner") setCustomerTrack("contractor");
      if (studioQuantity < 10) setStudioQuantity(50);
    } else {
      setCustomerTrack("homeowner");
      if (studioQuantity >= 10) setStudioQuantity(6);
    }
  };

  const handleChangeTrack = (track: CustomerTrack) => {
    setCustomerTrack(track);
    if (track === "homeowner") {
      if (platform) platform.setMode("b2c");
      else setLocalMode("b2c");
    } else {
      if (platform) platform.setMode("b2b");
      else setLocalMode("b2b");
      if (track === "distributor" && studioQuantity < 200) {
        setStudioQuantity(200);
      } else if (
        (track === "contractor" || track === "developer") &&
        studioQuantity < 50
      ) {
        setStudioQuantity(50);
      }
    }
  };

  const handleConfigureInStudio = (doorId: string, finishId: string) => {
    setSelectedDoorId(doorId);
    setSelectedFinishId(finishId);
    scrollToElement("pricing-studio");
  };

  const addItemToCart = (payload: {
    doorId: string;
    finishId: string;
    coreId: CoreOptionId;
    dimensionId: DimensionOptionId;
    frameId: FrameOptionId;
    includeInstallation: boolean;
    quantity: number;
  }) => {
    if (platform) {
      platform.addCartItem(payload);
      return;
    }

    const itemKey = `${payload.doorId}__${payload.finishId}__${payload.coreId}__${payload.dimensionId}__${payload.frameId}__${payload.includeInstallation ? "inst" : "sup"}`;
    setLocalCartItems((prev) => {
      const existing = prev.find((i) => i.itemKey === itemKey);
      if (existing) {
        return prev.map((i) =>
          i.itemKey === itemKey
            ? { ...i, quantity: Math.min(5000, i.quantity + payload.quantity) }
            : i
        );
      }
      return [...prev, { ...payload, itemKey }];
    });
  };

  const handleQuickAddFromCatalog = (
    doorId: string,
    finishId: string,
    defaultQty: number
  ) => {
    addItemToCart({
      doorId,
      finishId,
      coreId: "standard-45",
      dimensionId: "90x210",
      frameId: "wpc-standard",
      includeInstallation: mode === "b2c",
      quantity: defaultQty,
    });
  };

  const handleLockQuoteForRfq = (payload: {
    doorId: string;
    quantity: number;
    customerTrack: CustomerTrack;
    includeInstallation: boolean;
    noteSummary: string;
  }) => {
    setSelectedDoorId(payload.doorId);
    setStudioQuantity(payload.quantity);
    setCustomerTrack(payload.customerTrack);
    setRfqIncludeInstall(payload.includeInstallation);
    setRfqNotes(payload.noteSummary);
    scrollToElement("rfq-section");
  };

  const handleOpenCart = () => {
    if (platform) {
      platform.setCartOpen(true);
    } else {
      setLocalCartOpen(true);
    }
  };

  const handleProceedLocalCartToRfq = () => {
    setLocalCartOpen(false);
    const summaryText = localCartSummary.items
      .map(
        (item) =>
          `${item.door.name[locale]} (${item.finish.name[locale]}) × ${item.quantity}`
      )
      .join(" | ");
    setRfqNotes(
      locale === "ar"
        ? `قائمة تسعير مجمعة (${localCartSummary.totalDoors} باب — شريحة ${localCartSummary.appliedTier.name.ar}): ${summaryText}`
        : `Combined Quote List (${localCartSummary.totalDoors} doors — ${localCartSummary.appliedTier.name.en}): ${summaryText}`
    );
    scrollToElement("rfq-section");
  };

  return (
    <div
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="min-h-screen flex flex-col bg-stone-alabaster text-oak-ink"
    >
      <SiteHeader
        locale={locale}
        onToggleLocale={handleToggleLocale}
        mode={mode}
        onChangeMode={handleChangeMode}
        cartDoorCount={cartSummary.totalDoors}
        cartDiscountPct={Math.round(cartSummary.appliedTier.discountRate * 100)}
        onOpenCart={handleOpenCart}
        onJumpToRfq={() => scrollToElement("rfq-section")}
      />

      <main className="flex-1">
        <HeroSection
          locale={locale}
          mode={mode}
          onChangeMode={handleChangeMode}
          onJumpToStudio={() => scrollToElement("pricing-studio")}
          onJumpToRfq={() => scrollToElement("rfq-section")}
        />

        <CollectionsSection
          locale={locale}
          mode={mode}
          onConfigureInStudio={handleConfigureInStudio}
          onQuickAddToCart={handleQuickAddFromCatalog}
          onOpenQuickView={(door) => setQuickViewDoor(door)}
        />

        <TieredPricingStudio
          locale={locale}
          selectedDoorId={selectedDoorId}
          selectedFinishId={selectedFinishId}
          customerTrack={customerTrack}
          quantity={studioQuantity}
          onChangeDoor={(doorId, finishId) => {
            setSelectedDoorId(doorId);
            setSelectedFinishId(finishId);
          }}
          onChangeTrack={handleChangeTrack}
          onChangeQuantity={setStudioQuantity}
          onAddConfiguredToCart={addItemToCart}
          onLockQuoteForRfq={handleLockQuoteForRfq}
        />

        <WpcEngineeringSection locale={locale} />

        <SegmentsSplitSection
          locale={locale}
          onActivateTrack={(nextMode) => {
            handleChangeMode(nextMode);
            scrollToElement(
              nextMode === "b2b" ? "pricing-studio" : "collections"
            );
          }}
        />

        <FactoryTrustSection locale={locale} />

        <QuickRfqSection
          locale={locale}
          prefillTrack={customerTrack}
          prefillQuantity={studioQuantity}
          prefillDoorId={selectedDoorId}
          prefillNotes={rfqNotes}
          prefillIncludeInstallation={rfqIncludeInstall}
          cartItems={cartItems}
        />
      </main>

      <SiteFooter locale={locale} />

      <DoorQuickViewModal
        door={quickViewDoor}
        locale={locale}
        onClose={() => setQuickViewDoor(null)}
        onConfigureInStudio={handleConfigureInStudio}
      />

      {/* Only mount local drawer when rendered outside PlatformProvider (isolated unit tests) */}
      {!platform && (
        <QuoteCartDrawer
          open={localCartOpen}
          locale={locale}
          summary={localCartSummary}
          onClose={() => setLocalCartOpen(false)}
          onUpdateQty={(itemKey, nextQty) => {
            if (nextQty <= 0) {
              setLocalCartItems((prev) =>
                prev.filter((i) => i.itemKey !== itemKey)
              );
            } else {
              setLocalCartItems((prev) =>
                prev.map((i) =>
                  i.itemKey === itemKey
                    ? { ...i, quantity: Math.min(5000, nextQty) }
                    : i
                )
              );
            }
          }}
          onRemoveItem={(itemKey) =>
            setLocalCartItems((prev) =>
              prev.filter((i) => i.itemKey !== itemKey)
            )
          }
          onClearAll={() => setLocalCartItems([])}
          onProceedToRfq={handleProceedLocalCartToRfq}
        />
      )}
    </div>
  );
}
