import type { Metadata } from "next";
import { Inter, Noto_Sans_Gujarati } from "next/font/google";
import { BillingStoreProvider } from "@/components/billing-store-provider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoGujarati = Noto_Sans_Gujarati({
  subsets: ["gujarati", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-gujarati",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Nishan Status Billing | નિશાન સ્ટેટસ (રાણીપ) સોસાયટી",
  description:
    "Direct-access Society Maintenance & Water Billing Software (No Database Required) for Nishan Status (Ranip) Service Co-Op Housing Society Ltd., New Ranip, Ahmedabad.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="gu"
      className={`${inter.variable} ${notoGujarati.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">
        <BillingStoreProvider>{children}</BillingStoreProvider>
      </body>
    </html>
  );
}
