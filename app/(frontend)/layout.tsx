import type { Metadata } from "next";
import {
  Inter,
  Inter_Tight,
  JetBrains_Mono,
  Space_Grotesk,
} from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Header } from "@/components/layouts/home/header";
import { ThemeProvider } from "@/components/theme-provider";
import {
  getSiteSettings,
  isIndexingAllowed,
} from "@/lib/seo/get-site-settings";
import { getSiteUrl } from "@/lib/seo/site-url";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
});

const interTight = Inter_Tight({
  subsets: ["latin"],
  variable: "--font-inter-tight",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

/**
 * Zoho PageSense "Smart Code", exactly as PageSense gives it (only the script
 * URL comes from NEXT_PUBLIC_PAGESENSE_SRC). It must be a plain
 * <script id="pagesenseCode"> in <head>: PageSense's "Verify" looks for that
 * tag in the HTML, and the snippet briefly hides the page until A/B test
 * changes are applied (10s max), which only works before first paint.
 * Production only, so local development visits aren't counted. The PageSense
 * script patches history.pushState itself, so client-side navigation is
 * tracked too.
 */
const pageSenseSrc =
  process.env.NODE_ENV === "production"
    ? process.env.NEXT_PUBLIC_PAGESENSE_SRC
    : undefined;

const pageSenseSnippet = pageSenseSrc
  ? `!function(){var e="1.0",t=document,a=window,n="zps-page-screen",r=t.head||t.getElementsByTagName("head")[0],i=t.getElementById("pagesenseCode");if(!t.getElementById(n)){var o=t.createElement("style");o.type="text/css",o.id=n;var s="body { background: transparent !important; opacity: 0 !important; visibility: hidden !important; } html { opacity: 0 !important; visibility: hidden !important; }";o.styleSheet?o.styleSheet.cssText=s:o.appendChild(t.createTextNode(s)),r.firstChild?r.insertBefore(o,r.firstChild):r.appendChild(o),a._ps_conf={};var c={addScript:function(e){try{var n=t.createElement("script");if(n.type="text/javascript",n.async=!0,e.src?n.src=e.src:e.text&&(void 0!==n.text?n.text=e.text:n.appendChild(t.createTextNode(e.text))),i&&i.getAttribute){var o=i.getAttribute("nonce");o&&n.setAttribute("nonce",o)}n.onload=n.onreadystatechange=function(){this.readyState&&"loaded"!==this.readyState&&"complete"!==this.readyState||(n.onload=n.onreadystatechange=null,a._ps_conf&&a._ps_conf.pauseRenderForManualActivation?clearTimeout(d):c.revealPage())},n.onerror=function(){c.revealPage()},r.appendChild(n)}catch(e){throw c.revealPage(),e}},revealPage:function(){var e=t.getElementById(n);e&&e.parentNode&&e.parentNode.removeChild(e)}},d=setTimeout((function(){c.revealPage()}),1e4),p=c.revealPage;c.revealPage=function(){clearTimeout(d),p()};try{a._ps_conf&&a._ps_conf.pauseRenderForManualActivation&&(a.pagesense=a.pagesense||[],a.pagesense.push=function(e){e&&"activate"==e[0]&&c&&c.revealPage()}),a._ps_conf?a._ps_conf.version=e:a._ps_conf={version:e},c.addScript({src:${JSON.stringify(pageSenseSrc)}})}catch(e){c.revealPage()}}}();`
  : null;

const jetBrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  const indexable = isIndexingAllowed(settings);
  const homeTitle = settings.defaultTitle ?? settings.siteName;

  return {
    metadataBase: new URL(getSiteUrl()),
    applicationName: settings.siteName,
    title: { default: homeTitle, template: `%s | ${settings.siteName}` },
    description: settings.defaultDescription ?? undefined,
    openGraph: {
      type: "website",
      siteName: settings.siteName,
      locale: settings.locale,
    },
    twitter: {
      card: "summary_large_image",
      ...(settings.twitterHandle
        ? { site: settings.twitterHandle, creator: settings.twitterHandle }
        : {}),
    },
    robots: indexable
      ? {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
          },
        }
      : { index: false, follow: false },
    verification: {
      google: settings.verification.google ?? undefined,
      ...(settings.verification.bing
        ? { other: { "msvalidate.01": settings.verification.bing } }
        : {}),
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en-GB"
      suppressHydrationWarning
      className={cn(
        "h-full",
        "antialiased",
        spaceGrotesk.variable,
        interTight.variable,
        inter.variable,
        jetBrainsMono.variable,
      )}
    >
      {pageSenseSnippet && (
        <head>
          <script
            id="pagesenseCode"
            dangerouslySetInnerHTML={{ __html: pageSenseSnippet }}
          />
        </head>
      )}
      <body className="flex min-h-full flex-col bg-background text-foreground transition-colors duration-300">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <Header />
          <main className="flex-1">{children}</main>
        </ThemeProvider>
      </body>
    </html>
  );
}
