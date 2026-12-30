import type { Metadata } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import { LiveGate } from "@/components/LiveGate";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BETADRiX Trader | Original Crash Game",
  description: "High-octane market multiplier crash game simulation for BETADRiX.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${geistMono.variable} h-full dark`}
      suppressHydrationWarning
    >
      <body
        className="min-h-full flex flex-col bg-[#141414] text-slate-100 selection:bg-[#7C4DFF]/30 antialiased"
        suppressHydrationWarning
      >
        <LiveGate>{children}</LiveGate>
      </body>
    </html>
  );
}
