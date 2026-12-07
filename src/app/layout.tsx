import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ClerkProvider } from "@clerk/nextjs";
import { Providers } from "@/components/providers";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Voicey - Neural AI Voice Studio",
  description: "Synthesize lifelike voices, clone custom vocals, and translate speech in real time.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="en" suppressHydrationWarning>
        <body
          className={`${inter.variable} font-sans bg-background text-foreground antialiased min-h-screen selection:bg-violet-500/30 selection:text-violet-200`}
        >
          <Providers>{children}</Providers>
          <Toaster position="bottom-right" />
        </body>
      </html>
    </ClerkProvider>
  );
}
