import type { Metadata } from "next";
import { PricelistClient } from "@/components/pricelist/PricelistClient";

export const metadata: Metadata = {
  title: "Daftar Menu & Pricelist — KOPI RAHAYU",
  description:
    "Daftar menu resmi Kedai Kopi & Roastery KOPI RAHAYU: Espresso Based, Kopi Susu, Manual Brew, Non-Coffee, Bubuk Jamu, dan Makanan Camilan.",
};

export default function MenuPublicPage() {
  return <PricelistClient />;
}
