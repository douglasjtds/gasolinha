import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { EnvironmentBadge } from "@/components/environment-badge";
import { GoogleAnalytics } from "@/components/google-analytics";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Gasolinha - Controle de Combustível",
  description:
    "Registre abastecimentos e acompanhe o consumo km/L dos seus veículos.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Gasolinha",
  },
  icons: {
    icon: "/icons/icon-96x96.png",
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#DD1D21",
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <EnvironmentBadge />
        {children}
        <Toaster position="bottom-center" />
        <ServiceWorkerRegister />
        <GoogleAnalytics />
      </body>
    </html>
  );
}
