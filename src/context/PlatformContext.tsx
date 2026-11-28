"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { QuoteCartDrawer } from "@/components/home/QuoteCartDrawer";
import { DOOR_CATALOG } from "@/data/catalog";
import type { AnySindeanRoleKey } from "@/domain/auth/roles";
import { calculateCartSummary } from "@/domain/wpc/pricing-engine";
import type {
  CartItem,
  CartSummary,
  CoreOptionId,
  CustomerMode,
  CustomerTrack,
  DimensionOptionId,
  FrameOptionId,
  HandleOptionId,
  Locale,
  WallThicknessOptionId,
} from "@/domain/wpc/types";

export interface AddCartPayload {
  doorId: string;
  finishId: string;
  coreId: CoreOptionId;
  dimensionId: DimensionOptionId;
  frameId: FrameOptionId;
  handleId?: HandleOptionId;
  wallThicknessId?: WallThicknessOptionId;
  includeInstallation: boolean;
  quantity: number;
}

export interface RfqPrefillState {
  doorId: string;
  quantity: number;
  customerTrack: CustomerTrack;
  includeInstallation: boolean;
  notes: string;
}

export interface AuthenticatedUserView {
  id: string;
  iamUserId?: string | null;
  email: string;
  fullName: string;
  organization: string | null;
  role: AnySindeanRoleKey;
  roleTitle: { ar: string; en: string };
  isDemoSession: boolean;
  salesScopeId?: string | null;
  assignedStationCode?: string | null;
  linkedDistributorId?: string | null;
  linkedCustomerId?: string | null;
  mustChangePassword?: boolean;
}

interface PlatformContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  mode: CustomerMode;
  setMode: (mode: CustomerMode) => void;
  authUser: AuthenticatedUserView | null;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  cartItems: CartItem[];
  cartSummary: CartSummary;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addCartItem: (payload: AddCartPayload) => void;
  updateCartQty: (itemKey: string, nextQty: number) => void;
  removeCartItem: (itemKey: string) => void;
  clearCart: () => void;
  rfqPrefill: RfqPrefillState;
  setRfqPrefill: React.Dispatch<React.SetStateAction<RfqPrefillState>>;
  proceedToRfq: (override?: Partial<RfqPrefillState>) => void;
  /** Unified cross-screen ERP/MES visual preferences */
  uiTheme: "light" | "dark";
  setUiTheme: (theme: "light" | "dark") => void;
  toggleUiTheme: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
}

const STORAGE_CART_KEY = "sindean_quote_cart_v1";
const STORAGE_PREFS_KEY = "sindean_prefs_v1";
export const STORAGE_UI_THEME_KEY = "sindean_ui_theme_v1";
export const STORAGE_SIDEBAR_COLLAPSED_KEY = "sindean_sidebar_collapsed_v1";

const DEFAULT_RFQ_PREFILL: RfqPrefillState = {
  doorId: DOOR_CATALOG[0]!.id,
  quantity: 6,
  customerTrack: "homeowner",
  includeInstallation: true,
  notes: "",
};

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>("ar");
  const [mode, setModeState] = useState<CustomerMode>("b2c");
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState<boolean>(false);
  const [rfqPrefill, setRfqPrefill] =
    useState<RfqPrefillState>(DEFAULT_RFQ_PREFILL);
  const [authUser, setAuthUser] = useState<AuthenticatedUserView | null>(null);
  const [uiTheme, setUiThemeState] = useState<"light" | "dark">("light");
  const [sidebarCollapsed, setSidebarCollapsedState] = useState<boolean>(false);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setAuthUser(data.authenticated ? (data.user as AuthenticatedUserView) : null);
    } catch {
      // Ignore offline/test fetch failures gracefully
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      setAuthUser(null);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  // Hydrate persisted state safely on client mount
  useEffect(() => {
    try {
      const savedPrefs = window.localStorage.getItem(STORAGE_PREFS_KEY);
      if (savedPrefs) {
        const parsed = JSON.parse(savedPrefs) as {
          locale?: Locale;
          mode?: CustomerMode;
        };
        if (parsed.locale === "ar" || parsed.locale === "en") {
          setLocaleState(parsed.locale);
        }
        if (parsed.mode === "b2c" || parsed.mode === "b2b") {
          setModeState(parsed.mode);
        }
      }

      const savedCart = window.localStorage.getItem(STORAGE_CART_KEY);
      if (savedCart) {
        const parsedCart = JSON.parse(savedCart);
        if (Array.isArray(parsedCart)) {
          const validDoorIds = new Set(DOOR_CATALOG.map((d) => d.id));
          const safeItems = parsedCart.filter(
            (item: CartItem) =>
              item &&
              typeof item.itemKey === "string" &&
              validDoorIds.has(item.doorId) &&
              typeof item.quantity === "number" &&
              item.quantity > 0
          );
          setCartItems(safeItems);
        }
      }

      const savedTheme = window.localStorage.getItem(STORAGE_UI_THEME_KEY);
      if (savedTheme === "dark" || savedTheme === "light") {
        setUiThemeState(savedTheme);
      }

      const savedCollapsed = window.localStorage.getItem(
        STORAGE_SIDEBAR_COLLAPSED_KEY
      );
      if (savedCollapsed === "1") {
        setSidebarCollapsedState(true);
      } else if (savedCollapsed === "0") {
        setSidebarCollapsedState(false);
      }
    } catch {
      // Ignore malformed storage entries gracefully
    } finally {
      setHydrated(true);
    }
  }, []);

  // Sync HTML dir/lang & persist preferences
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    if (hydrated) {
      try {
        window.localStorage.setItem(
          STORAGE_PREFS_KEY,
          JSON.stringify({ locale, mode })
        );
      } catch {
        // Ignore quota errors
      }
    }
  }, [locale, mode, hydrated]);

  // Persist quote cart
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore quota errors
    }
  }, [cartItems, hydrated]);

  // Persist unified UI theme & sidebar collapse preference across all screens
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_UI_THEME_KEY, uiTheme);
    } catch {
      // Ignore quota errors
    }
  }, [uiTheme, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_SIDEBAR_COLLAPSED_KEY,
        sidebarCollapsed ? "1" : "0"
      );
    } catch {
      // Ignore quota errors
    }
  }, [sidebarCollapsed, hydrated]);

  const setUiTheme = useCallback((next: "light" | "dark") => {
    setUiThemeState(next);
  }, []);

  const toggleUiTheme = useCallback(() => {
    setUiThemeState((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const setSidebarCollapsed = useCallback((next: boolean) => {
    setSidebarCollapsedState(next);
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsedState((prev) => !prev);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => (prev === "ar" ? "en" : "ar"));
  }, []);

  const setMode = useCallback((next: CustomerMode) => {
    setModeState(next);
  }, []);

  const addCartItem = useCallback((payload: AddCartPayload) => {
    const handlePart = payload.handleId ?? "matte-black-mag";
    const wallPart = payload.wallThicknessId ?? "10-14cm";
    const itemKey = `${payload.doorId}__${payload.finishId}__${payload.coreId}__${payload.dimensionId}__${payload.frameId}__${handlePart}__${wallPart}__${payload.includeInstallation ? "inst" : "sup"}`;

    setCartItems((prev) => {
      const existing = prev.find((i) => i.itemKey === itemKey);
      if (existing) {
        return prev.map((i) =>
          i.itemKey === itemKey
            ? { ...i, quantity: Math.min(5000, i.quantity + payload.quantity) }
            : i
        );
      }
      return [
        ...prev,
        {
          ...payload,
          handleId: handlePart,
          wallThicknessId: wallPart,
          itemKey,
        },
      ];
    });
  }, []);

  const updateCartQty = useCallback((itemKey: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCartItems((prev) => prev.filter((i) => i.itemKey !== itemKey));
      return;
    }
    setCartItems((prev) =>
      prev.map((i) =>
        i.itemKey === itemKey ? { ...i, quantity: Math.min(5000, nextQty) } : i
      )
    );
  }, []);

  const removeCartItem = useCallback((itemKey: string) => {
    setCartItems((prev) => prev.filter((i) => i.itemKey !== itemKey));
  }, []);

  const clearCart = useCallback(() => {
    setCartItems([]);
  }, []);

  const cartSummary = useMemo(
    () => calculateCartSummary(cartItems),
    [cartItems]
  );

  const proceedToRfq = useCallback(
    (override?: Partial<RfqPrefillState>) => {
      setCartOpen(false);
      if (override) {
        setRfqPrefill((prev) => ({ ...prev, ...override }));
      } else if (cartSummary.items.length > 0) {
        const summaryText = cartSummary.items
          .map(
            (item) =>
              `${item.door.name[locale]} (${item.finish.name[locale]}) × ${item.quantity}`
          )
          .join(" | ");
        setRfqPrefill((prev) => ({
          ...prev,
          quantity: cartSummary.totalDoors,
          customerTrack:
            cartSummary.totalDoors >= 200
              ? "distributor"
              : cartSummary.totalDoors >= 10
                ? "contractor"
                : prev.customerTrack,
          notes:
            locale === "ar"
              ? `قائمة تسعير مجمعة (${cartSummary.totalDoors} باب — شريحة ${cartSummary.appliedTier.name.ar}): ${summaryText}`
              : `Combined Quote List (${cartSummary.totalDoors} doors — ${cartSummary.appliedTier.name.en}): ${summaryText}`,
        }));
      }

      const rfqEl = document.getElementById("rfq-section");
      if (rfqEl) {
        rfqEl.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        router.push("/#rfq-section");
      }
    },
    [cartSummary, locale, router]
  );

  const value = useMemo<PlatformContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      mode,
      setMode,
      authUser,
      refreshAuth,
      logout,
      cartItems,
      cartSummary,
      cartOpen,
      setCartOpen,
      addCartItem,
      updateCartQty,
      removeCartItem,
      clearCart,
      rfqPrefill,
      setRfqPrefill,
      proceedToRfq,
      uiTheme,
      setUiTheme,
      toggleUiTheme,
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
    }),
    [
      locale,
      setLocale,
      toggleLocale,
      mode,
      setMode,
      authUser,
      refreshAuth,
      logout,
      cartItems,
      cartSummary,
      cartOpen,
      addCartItem,
      updateCartQty,
      removeCartItem,
      clearCart,
      rfqPrefill,
      proceedToRfq,
      uiTheme,
      setUiTheme,
      toggleUiTheme,
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
    ]
  );

  return (
    <PlatformContext.Provider value={value}>
      <div
        dir={locale === "ar" ? "rtl" : "ltr"}
        className="min-h-screen flex flex-col bg-stone-alabaster text-oak-ink"
      >
        {children}
        <QuoteCartDrawer
          open={cartOpen}
          locale={locale}
          summary={cartSummary}
          onClose={() => setCartOpen(false)}
          onUpdateQty={updateCartQty}
          onRemoveItem={removeCartItem}
          onClearAll={clearCart}
          onProceedToRfq={() => proceedToRfq()}
        />
      </div>
    </PlatformContext.Provider>
  );
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    throw new Error("usePlatform must be used within a PlatformProvider");
  }
  return ctx;
}

export function useOptionalPlatform(): PlatformContextValue | null {
  return useContext(PlatformContext);
}
