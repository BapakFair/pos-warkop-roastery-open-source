import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KOPI RAHAYU — Sistem Kasir (POS) & Stock Control (Bar & Roastery)",
  description:
    "Sistem Kasir (POS), Resep/BOM, Roasting Batch, & Manajemen Stok 2 Area (Bar & Roastery) untuk Kopi Rahayu.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#fdfbf7] text-[#1a100c] antialiased">
        {children}
      </body>
    </html>
  );
}
