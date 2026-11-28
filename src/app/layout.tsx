import type { Metadata } from "next";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@fontsource/readex-pro/500.css";
import "@fontsource/readex-pro/600.css";
import "@fontsource/readex-pro/700.css";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import { PlatformProvider } from "@/context/PlatformContext";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "سنديان SINDEAN | مصنع أبواب WPC السعودي — تسعير متدرج للأفراد والمشاريع",
    template: "%s | سنديان SINDEAN",
  },
  description:
    "منصة مصنع سنديان السعودي لإنتاج وتوريد أبواب WPC المقاومة للماء والنمل الأبيض 100% — حلول متكاملة للأفراد B2C وشركات المقاولات والمطورين والموزعين B2B مع تسعير مصنعي متدرج وضمان 15 سنة.",
  keywords: [
    "أبواب WPC",
    "مصنع أبواب WPC السعودية",
    "سنديان",
    "SINDEAN",
    "أبواب مقاومة للماء الرياض",
    "أبواب مشاريع B2B السعودية",
    "أسعار أبواب WPC بالجملة",
  ],
  openGraph: {
    title: "سنديان SINDEAN | مصنع أبواب WPC السعودي — B2C & B2B",
    description:
      "أبواب WPC بهندسة سعودية وضمان 15 سنة مع تسعير مصنعي متدرج يصل إلى خصم 31% للمشاريع والموزعين.",
    locale: "ar_SA",
    type: "website",
  },
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Manufacturer",
  name: "SINDEAN — مصنع سنديان لأبواب WPC",
  areaServed: "SA",
  address: {
    "@type": "PostalAddress",
    addressCountry: "SA",
    addressLocality: "Riyadh",
    streetAddress: "2nd Industrial City",
  },
  description:
    "Saudi factory specialized in manufacturing waterproof WPC doors for B2C homeowners and B2B contractors, developers, and distributors.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className="min-h-screen bg-stone-alabaster text-oak-ink antialiased selection:bg-bronze-500/20 selection:text-oak-ink">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationJsonLd),
          }}
        />
        <PlatformProvider>{children}</PlatformProvider>
      </body>
    </html>
  );
}
