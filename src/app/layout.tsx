import type { Metadata } from "next";
import "./globals.css";
import "./public-clay.css";
import "./admin-clay.css";
import { SITE } from "@/lib/constants";
import SmoothScroll from "@/components/SmoothScroll";
import PublicAppearance from "@/components/PublicAppearance";

const SITE_URL = (SITE.publicUrl || "https://rohis-sman4pwt.web.id/").replace(
  /\/+$/,
  ""
);

export const metadata: Metadata = {
  metadataBase: new URL(`${SITE_URL}/`),
  title: {
    default: "ROHIS SMAN 4 Purwokerto — Kerohanian Islam SMA Negeri 4 Purwokerto (SMAPA)",
    template: `%s | ROHIS SMAN 4 Purwokerto`,
  },
  description: SITE.narrative,
  keywords: [
    "ROHIS SMAN 4 Purwokerto",
    "ROHIS SMA Negeri 4 Purwokerto",
    "ROHIS Akhdir SMAN 4 Purwokerto",
    "ROHIS Akhdir",
    "ROHIS SMAPA",
    "ROHIS SMAPA Purwokerto",
    "Kerohanian Islam SMAN 4 Purwokerto",
    "Ekstrakurikuler Rohis SMAN 4 Purwokerto",
    "Musholla Al-Ikhlas SMAN 4 Purwokerto",
    "Rohis Purwokerto",
    "Rohis Banyumas",
  ],
  authors: [{ name: SITE.name, url: `${SITE_URL}/` }],
  creator: SITE.name,
  publisher: SITE.name,
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      { url: "/images/logo-square.png", type: "image/png" },
      { url: "/favicon.png", type: "image/png" },
    ],
    shortcut: "/images/logo-square.png",
    apple: "/images/logo-square.png",
  },
  openGraph: {
    type: "website",
    locale: "id_ID",
    url: `${SITE_URL}/`,
    siteName: "ROHIS SMAN 4 Purwokerto",
    title: "ROHIS SMAN 4 Purwokerto — Kerohanian Islam SMA Negeri 4 Purwokerto",
    description: SITE.narrative,
    images: [
      {
        url: "/images/logo-square.png",
        width: 800,
        height: 800,
        alt: SITE.logoAlt,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ROHIS SMAN 4 Purwokerto — Kerohanian Islam SMA Negeri 4 Purwokerto",
    description: SITE.narrative,
    images: ["/images/logo-square.png"],
  },
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "ROHIS SMAN 4 Purwokerto",
      alternateName: [
        "ROHIS SMA Negeri 4 Purwokerto",
        "ROHIS Akhdir SMAN 4 Purwokerto",
        "ROHIS Akhdir",
        "ROHIS SMAPA",
        "Kerohanian Islam SMA Negeri 4 Purwokerto",
      ],
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/images/logo-square.png`,
      description: SITE.narrative,
      email: SITE.email,
      telephone: SITE.phone,
      sameAs: [SITE.instagramUrl, SITE.youtubeUrl],
      address: {
        "@type": "PostalAddress",
        streetAddress: "Jl. Letkol Isdiman No. 9, Purwokerto Lor",
        addressLocality: "Purwokerto Timur",
        addressRegion: "Jawa Tengah",
        postalCode: "53114",
        addressCountry: "ID",
      },
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: "ROHIS SMAN 4 Purwokerto",
      alternateName: "ROHIS SMAPA",
      description: SITE.shortDesc,
      inLanguage: "id-ID",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className="scroll-smooth" data-scroll-behavior="smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
      </head>
      <body className="font-sans antialiased clay-canvas text-[#153E32] selection:bg-[#DCF8EC] selection:text-[#087A53] overflow-x-hidden">
        <SmoothScroll><PublicAppearance>{children}</PublicAppearance></SmoothScroll>
      </body>
    </html>
  );
}
