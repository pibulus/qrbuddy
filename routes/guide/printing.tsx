import { Head } from "$fresh/runtime.ts";
import QrPrintGuideIsland, {
  PRINT_GUIDE_FAQS,
} from "../../islands/QrPrintGuideIsland.tsx";

export default function GuidePrintingPage() {
  const canonicalUrl = "https://qrbuddy.app/guide/printing";
  const title =
    "QR Code Print Size Calculator & Printing Guide (2026) | QRBuddy";
  const description =
    "Estimate QR print sizes for menus, stickers, and banners. Check contrast, export format, destination availability, and real-device scanning before printing.";

  return (
    <>
      <Head>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={canonicalUrl} />
        <link rel="alternate" hrefLang="en" href={canonicalUrl} />
        <link
          rel="alternate"
          hrefLang="es"
          href="https://qrbuddy.app/es/guia/impresion"
        />
        <link rel="alternate" hrefLang="x-default" href={canonicalUrl} />

        {/* OpenGraph */}
        <meta property="og:type" content="article" />
        <meta property="og:site_name" content="QRBuddy" />
        <meta property="og:locale" content="en_US" />
        <meta property="og:locale:alternate" content="es_MX" />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:image" content="https://qrbuddy.app/og-card.png" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta
          property="og:image:alt"
          content="QRBuddy QR Code Print Size Calculator & Printing Guide"
        />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:url" content={canonicalUrl} />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={description} />
        <meta name="twitter:image" content="https://qrbuddy.app/og-card.png" />

        {/* JSON-LD Structured Data */}
        <script
          type="application/ld+json"
          // deno-lint-ignore react-no-danger
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "TechArticle",
                  headline: "QR Code Print Size Calculator & Printing Guide",
                  url: canonicalUrl,
                  image: "https://qrbuddy.app/og-card.png",
                  description: description,
                  inLanguage: "en",
                  author: {
                    "@type": "Person",
                    name: "Pablo",
                    url: "https://madebypablo.app",
                  },
                  publisher: {
                    "@type": "Organization",
                    name: "QRBuddy",
                    url: "https://qrbuddy.app",
                  },
                },
                {
                  "@type": "BreadcrumbList",
                  itemListElement: [
                    {
                      "@type": "ListItem",
                      position: 1,
                      name: "QRBuddy",
                      item: "https://qrbuddy.app/",
                    },
                    {
                      "@type": "ListItem",
                      position: 2,
                      name: "QR Code Print Size Calculator & Printing Guide",
                      item: canonicalUrl,
                    },
                  ],
                },
                {
                  "@type": "FAQPage",
                  inLanguage: "en",
                  mainEntity: PRINT_GUIDE_FAQS.en.map((item) => ({
                    "@type": "Question",
                    name: item.q,
                    acceptedAnswer: {
                      "@type": "Answer",
                      text: item.a,
                    },
                  })),
                },
              ],
            }),
          }}
        />
      </Head>

      <QrPrintGuideIsland />
    </>
  );
}
