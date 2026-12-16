"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {
  Coffee,
  Search,
  Share2,
  Check,
  Sparkles,
  Utensils,
  Leaf,
  CupSoda,
  Flame,
  Info,
  X,
} from "lucide-react";

export type MenuSectionId =
  | "espresso_based"
  | "kopi_susu"
  | "manual_brew"
  | "non_coffee"
  | "bubuk_jamu"
  | "addons"
  | "makanan";

export type IllustrationVariant =
  | "espresso_shot"
  | "foam_cup"
  | "latte_art"
  | "piccolo_glass"
  | "mocha_cup"
  | "macchiato_cup"
  | "flat_white"
  | "americano_glass"
  | "bonbon_layered"
  | "iced_kopi_susu"
  | "creamy_kopi_susu"
  | "classic_milk_coffee"
  | "lawas_coffee"
  | "tubruk_glass"
  | "vietnam_drip"
  | "v60_dripper"
  | "french_press"
  | "matcha_latte"
  | "taro_latte"
  | "chocolate_milk"
  | "dark_choco"
  | "fresh_milk"
  | "tea_glass"
  | "milk_tea"
  | "herbal_ginger"
  | "herbal_temulawak"
  | "herbal_turmeric"
  | "herbal_pegagan"
  | "herbal_dayak"
  | "tahu_walik"
  | "risol_spicy"
  | "risol_original"
  | "french_fries";

export interface PricelistMenuItem {
  id: string;
  name: string;
  subtitle?: string;
  priceK: string;
  priceRupiah: number;
  section: MenuSectionId;
  badge?: string;
  temperature?: "Hot / Iced" | "Hot" | "Iced" | "Warm / Crispy";
  variant: IllustrationVariant;
}

export const MENU_SECTIONS: {
  id: MenuSectionId;
  title: string;
  subtitle: string;
  group: "minuman" | "makanan";
}[] = [
  {
    id: "espresso_based",
    title: "Espresso Based",
    subtitle: "Ekstraksi mesin espresso dari biji kopi sangrai pilihan",
    group: "minuman",
  },
  {
    id: "kopi_susu",
    title: "Kopi Susu",
    subtitle: "Racikan kopi susu khas Kedai Kopi Rahayu",
    group: "minuman",
  },
  {
    id: "manual_brew",
    title: "Manual Brew",
    subtitle: "Seduhan kopi manual autentik kaya karakter aroma",
    group: "minuman",
  },
  {
    id: "non_coffee",
    title: "Non Coffee",
    subtitle: "Pilihan lembut coklat, matcha, taro, teh, lemon tea, air mineral, & susu segar",
    group: "minuman",
  },
  {
    id: "bubuk_jamu",
    title: "Bubuk Jamu",
    subtitle: "Minuman rempah tradisional alami penghangat tubuh",
    group: "minuman",
  },
  {
    id: "addons",
    title: "Add-Ons / Tambahan",
    subtitle: "Tambahan sirup, oatside, extra shot espresso, jamu, & madu untuk minuman",
    group: "minuman",
  },
  {
    id: "makanan",
    title: "Makanan & Camilan",
    subtitle: "Kudapan hangat renyah teman setia minum kopi",
    group: "makanan",
  },
];

export const PRICELIST_ITEMS: PricelistMenuItem[] = [
  // 1. ESPRESSO BASED (Contoh Sample Menu — Silakan Ubah Sesuai Kedai Anda)
  {
    id: "smp-esp",
    name: "Espresso Nusantara",
    subtitle: "House Blend 14k • Single Origin 17k",
    priceK: "14k / 17k",
    priceRupiah: 14000,
    section: "espresso_based",
    temperature: "Hot",
    variant: "espresso_shot",
  },
  {
    id: "smp-cap",
    name: "Cappuccino Klasik",
    subtitle: "House Blend 21k • Arabika 24k",
    priceK: "21k / 24k",
    priceRupiah: 21000,
    section: "espresso_based",
    temperature: "Hot / Iced",
    badge: "Favorit",
    variant: "foam_cup",
  },
  {
    id: "smp-latte",
    name: "Latte Pandan",
    subtitle: "Espresso, Fresh Milk & Sirup Pandan",
    priceK: "22 k",
    priceRupiah: 22000,
    section: "espresso_based",
    temperature: "Hot / Iced",
    variant: "latte_art",
  },
  {
    id: "smp-amr",
    name: "Es Kopi Hitam Klasik",
    subtitle: "House Blend 14k • 100% Arabika 18k",
    priceK: "14k / 18k",
    priceRupiah: 14000,
    section: "espresso_based",
    temperature: "Hot / Iced",
    variant: "americano_glass",
  },

  // 2. KOPI SUSU (Contoh Sample)
  {
    id: "smp-ks-pandan",
    name: "Es Kopi Susu Pandan",
    subtitle: "Espresso + Susu Segar + Sirup Pandan",
    priceK: "19 k",
    priceRupiah: 19000,
    section: "kopi_susu",
    badge: "Signature",
    temperature: "Iced",
    variant: "iced_kopi_susu",
  },
  {
    id: "smp-ks-butter",
    name: "Es Kopi Susu Butterscotch",
    subtitle: "Espresso + Susu Creamy + Butterscotch",
    priceK: "21 k",
    priceRupiah: 21000,
    section: "kopi_susu",
    badge: "Best Seller",
    temperature: "Iced",
    variant: "creamy_kopi_susu",
  },

  // 3. MANUAL BREW (Contoh Sample)
  {
    id: "smp-tubruk",
    name: "Kopi Tubruk Nusantara",
    subtitle: "Seduhan Tradisional Robusta 11k • Arabika 13k",
    priceK: "11k / 13k",
    priceRupiah: 11000,
    section: "manual_brew",
    temperature: "Hot",
    variant: "tubruk_glass",
  },
  {
    id: "smp-v60",
    name: "Pour Over V60 Single Origin",
    subtitle: "Seduhan Manual Single Origin Pilihan",
    priceK: "22 k",
    priceRupiah: 22000,
    section: "manual_brew",
    badge: "Roastery Pick",
    temperature: "Hot / Iced",
    variant: "v60_dripper",
  },

  // 4. NON COFFEE (Contoh Sample)
  {
    id: "smp-tehtarik",
    name: "Es Teh Tarik Nusantara",
    subtitle: "Teh Pilihan dengan Susu Creamy",
    priceK: "16 k",
    priceRupiah: 16000,
    section: "non_coffee",
    badge: "Favorit",
    temperature: "Hot / Iced",
    variant: "milk_tea",
  },
  {
    id: "smp-choco",
    name: "Cokelat Klasik",
    subtitle: "Minuman Cokelat Lembut Hangat/Dingin",
    priceK: "17 k",
    priceRupiah: 17000,
    section: "non_coffee",
    temperature: "Hot / Iced",
    variant: "chocolate_milk",
  },
  {
    id: "smp-lychee",
    name: "Es Teh Leci",
    subtitle: "Teh Segar dengan Buah Leci",
    priceK: "13 k",
    priceRupiah: 13000,
    section: "non_coffee",
    temperature: "Iced",
    variant: "tea_glass",
  },

  // 5. HERBAL / REMPAH (Contoh Sample)
  {
    id: "smp-wedang",
    name: "Wedang Jahe Rempah",
    subtitle: "Seduhan Jahe Hangat Tradisional",
    priceK: "12 k",
    priceRupiah: 12000,
    section: "bubuk_jamu",
    badge: "Herbal",
    temperature: "Hot",
    variant: "herbal_ginger",
  },

  // 5b. ADD-ONS (Contoh Sample)
  {
    id: "smp-add-shot",
    name: "Extra 1 Shot Espresso",
    subtitle: "Tambahan 1 Shot Espresso",
    priceK: "6 k",
    priceRupiah: 6000,
    section: "addons",
    variant: "espresso_shot",
  },
  {
    id: "smp-add-oat",
    name: "Upgrade Susu Oat",
    subtitle: "Ganti Susu dengan Oat Milk",
    priceK: "8 k",
    priceRupiah: 8000,
    section: "addons",
    variant: "creamy_kopi_susu",
  },
  {
    id: "smp-add-pandan",
    name: "Sirup Pandan / Butterscotch / Irish",
    subtitle: "Tambahan Sirup Rasa Pilihan",
    priceK: "4 k",
    priceRupiah: 4000,
    section: "addons",
    variant: "bonbon_layered",
  },

  // 6. MAKANAN & CAMILAN (Contoh Sample)
  {
    id: "smp-pisang",
    name: "Pisang Goreng Crispy",
    subtitle: "Pisang Goreng Renyah Topping Gula Palem",
    priceK: "14 k",
    priceRupiah: 14000,
    section: "makanan",
    badge: "Favorit",
    temperature: "Warm / Crispy",
    variant: "tahu_walik",
  },
  {
    id: "smp-singkong",
    name: "Singkong Keju",
    subtitle: "Singkong Goreng Merekah Tabur Keju",
    priceK: "14 k",
    priceRupiah: 14000,
    section: "makanan",
    temperature: "Warm / Crispy",
    variant: "french_fries",
  },
  {
    id: "smp-rotibakar",
    name: "Roti Bakar Cokelat Keju",
    subtitle: "Roti Panggang Hangat Isi Cokelat & Keju",
    priceK: "16 k",
    priceRupiah: 16000,
    section: "makanan",
    temperature: "Warm / Crispy",
    variant: "risol_original",
  },
];

function MenuIllustration({ variant }: { variant: IllustrationVariant }) {
  switch (variant) {
    case "espresso_shot":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <defs>
            <linearGradient id="bgEsp" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fdf8ef" />
              <stop offset="100%" stopColor="#efe2cc" />
            </linearGradient>
          </defs>
          <rect width="80" height="80" rx="18" fill="url(#bgEsp)" />
          <ellipse cx="40" cy="60" rx="22" ry="4" fill="#d9c3a3" />
          {/* Espresso Demitasse Cup */}
          <path
            d="M25 34 H55 L51 54 C50 58 46 60 40 60 C34 60 30 58 29 54 Z"
            fill="#261710"
          />
          <path
            d="M53 38 H58 C61 38 62 45 58 47 H52"
            fill="none"
            stroke="#261710"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          {/* Golden Crema */}
          <ellipse cx="40" cy="34" rx="15" ry="4" fill="#d97706" />
          <ellipse cx="40" cy="34" rx="11" ry="2.2" fill="#f59e0b" />
          {/* Steam */}
          <path
            d="M35 25 Q33 20 36 16 M44 26 Q42 20 45 15"
            stroke="#b45309"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
            opacity="0.65"
          />
        </svg>
      );

    case "foam_cup":
    case "latte_art":
    case "flat_white":
    case "macchiato_cup":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f8f1e4" />
          <ellipse cx="40" cy="62" rx="24" ry="4.5" fill="#dcc6a6" />
          {/* Ceramic Cup */}
          <path
            d="M21 33 H59 L55 55 C53 60 47 61 40 61 C33 61 27 60 25 55 Z"
            fill={variant === "flat_white" ? "#523222" : "#3a2318"}
          />
          <path
            d="M57 38 H63 C66 38 66 47 62 49 H55"
            fill="none"
            stroke="#3a2318"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          {/* Milk Foam Top */}
          <ellipse cx="40" cy="33" rx="19" ry="5.5" fill="#fdfbf7" />
          <ellipse cx="40" cy="33" rx="15.5" ry="4" fill="#d99b52" />
          {/* Latte Heart Art */}
          <path
            d="M40 35 C37 33 35 31 37 29.8 C38.5 29 40 30.5 40 31 C40 30.5 41.5 29 43 29.8 C45 31 43 33 40 35 Z"
            fill="#fdfbf7"
          />
        </svg>
      );

    case "piccolo_glass":
    case "bonbon_layered":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f9f2e6" />
          <ellipse cx="40" cy="63" rx="18" ry="3.5" fill="#dcc6a6" />
          {/* Clear Fluted Glass */}
          <path
            d="M26 24 H54 L50 59 C49 61 45 62 40 62 C35 62 31 61 30 59 Z"
            fill="#fdfbf7"
            stroke="#c7ae89"
            strokeWidth="2"
          />
          {/* Bottom Condensed Milk / Warm Milk Layer */}
          <path d="M29 46 H51 L49.5 59 H30.5 Z" fill="#f7ebd7" />
          {/* Espresso Top Layer */}
          <path d="M27.2 31 H52.8 L51 46 H29 Z" fill="#3a2318" />
          {/* Crema Foam */}
          <path d="M26.5 26 H53.5 L52.8 31 H27.2 Z" fill="#d97706" />
        </svg>
      );

    case "mocha_cup":
    case "chocolate_milk":
    case "dark_choco":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f5ebe0" />
          <ellipse cx="40" cy="63" rx="21" ry="4" fill="#d4bda1" />
          <path
            d="M23 30 H57 L53 57 C52 60 46 61 40 61 C34 61 28 60 27 57 Z"
            fill={variant === "dark_choco" ? "#1f120c" : "#4a2818"}
          />
          <path
            d="M55 36 H61 C64 36 64 46 60 48 H54"
            fill="none"
            stroke="#4a2818"
            strokeWidth="3.2"
          />
          {/* Whipped Cream / Cocoa Swirl */}
          <path
            d="M26 30 Q33 22 40 26 Q47 22 54 30 Z"
            fill="#fdfbf7"
          />
          <circle cx="36" cy="27" r="1.5" fill="#7c2d12" />
          <circle cx="43" cy="26" r="1.5" fill="#7c2d12" />
          <circle cx="40" cy="29" r="1.3" fill="#b45309" />
        </svg>
      );

    case "americano_glass":
    case "tubruk_glass":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f7efe2" />
          <ellipse cx="40" cy="64" rx="19" ry="3.5" fill="#d8c2a3" />
          <path
            d="M25 22 H55 L51 60 C50 62 45 63 40 63 C35 63 30 62 29 60 Z"
            fill="#261710"
          />
          <path
            d="M25.8 25 H54.2 L53.5 30 H26.5 Z"
            fill="#b45309"
          />
          {/* Ice cubes for Americano */}
          {variant === "americano_glass" && (
            <>
              <rect
                x="30"
                y="31"
                width="8"
                height="8"
                rx="2"
                fill="#fdfbf7"
                opacity="0.75"
              />
              <rect
                x="41"
                y="34"
                width="8"
                height="8"
                rx="2"
                fill="#fdfbf7"
                opacity="0.65"
              />
            </>
          )}
          <path
            d="M36 17 Q34 13 37 10 M44 18 Q42 13 45 10"
            stroke="#8c583a"
            strokeWidth="1.6"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      );

    case "iced_kopi_susu":
    case "creamy_kopi_susu":
    case "classic_milk_coffee":
    case "lawas_coffee":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#fbf3e4" />
          <ellipse cx="40" cy="65" rx="19" ry="3.5" fill="#dec7a4" />
          {/* Straw */}
          <path
            d="M45 12 L39 38"
            stroke="#261710"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          {/* Tall Iced Cup */}
          <path
            d="M24 23 H56 L51 61 C50 63 45 64 40 64 C35 64 30 63 29 61 Z"
            fill="#fdfbf7"
            stroke="#cfa97e"
            strokeWidth="1.8"
          />
          {/* Bottom Milk Layer */}
          <path
            d="M27.5 43 H52.5 L50.5 61 H29.5 Z"
            fill={
              variant === "creamy_kopi_susu" ? "#faeedb" : "#f5e3c8"
            }
          />
          {/* Middle Coffee Gradient Swirl */}
          <path
            d="M26 33 H54 L52.5 44 C46 47 34 41 27.5 44 Z"
            fill="#b46934"
          />
          {/* Top Rich Espresso Layer */}
          <path d="M25 25 H55 L54 33 H26 Z" fill="#3a2318" />
          {/* Ice Cubes */}
          <rect
            x="30"
            y="29"
            width="7.5"
            height="7.5"
            rx="1.8"
            fill="#ffffff"
            opacity="0.8"
          />
          <rect
            x="41"
            y="31"
            width="7.5"
            height="7.5"
            rx="1.8"
            fill="#ffffff"
            opacity="0.75"
          />
        </svg>
      );

    case "vietnam_drip":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f7efe3" />
          <ellipse cx="40" cy="65" rx="19" ry="3.5" fill="#d8c3a5" />
          {/* Glass Base */}
          <path
            d="M27 38 H53 L50 61 H30 Z"
            fill="#261710"
            stroke="#c5a882"
            strokeWidth="1.5"
          />
          {/* Condensed milk bottom */}
          <path d="M29.5 55 H50.5 L49.8 61 H30.2 Z" fill="#fdf8ee" />
          {/* Metal Phin Filter on Top */}
          <rect x="23" y="35" width="34" height="3" rx="1.5" fill="#78716c" />
          <path d="M28 19 H52 L50 35 H30 Z" fill="#a8a29e" />
          <rect x="27" y="16" width="26" height="3" rx="1.5" fill="#57534e" />
          <circle cx="40" cy="14" r="2.2" fill="#44403c" />
        </svg>
      );

    case "v60_dripper":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f9f1e4" />
          <ellipse cx="40" cy="65" rx="20" ry="3.5" fill="#dac2a0" />
          {/* Glass Carafe Server */}
          <path
            d="M28 40 H52 L56 59 C56 62 49 63 40 63 C31 63 24 62 24 59 Z"
            fill="#4a2511"
          />
          <path
            d="M28 40 H52 L53.5 47 H26.5 Z"
            fill="#f3e6d3"
            opacity="0.7"
          />
          {/* V60 Cone Dripper */}
          <path d="M23 18 H57 L46 38 H34 Z" fill="#d97706" />
          <rect x="26" y="38" width="28" height="2.8" rx="1.4" fill="#78350f" />
          <path
            d="M54 22 H60 C62 22 62 30 58 31 H49"
            fill="none"
            stroke="#b45309"
            strokeWidth="2.5"
          />
        </svg>
      );

    case "french_press":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f5ede1" />
          <ellipse cx="40" cy="65" rx="19" ry="3.5" fill="#d5bfa1" />
          {/* Plunger Knob & Rod */}
          <circle cx="40" cy="13" r="3" fill="#261710" />
          <line
            x1="40"
            y1="16"
            x2="40"
            y2="42"
            stroke="#57534e"
            strokeWidth="2.2"
          />
          {/* Dome Lid */}
          <path d="M26 23 C26 18 54 18 54 23 Z" fill="#3a2318" />
          {/* Beaker Body */}
          <rect
            x="26"
            y="23"
            width="28"
            height="39"
            rx="3"
            fill="#fdfbf7"
            stroke="#523222"
            strokeWidth="2"
          />
          <rect x="27.5" y="35" width="25" height="25.5" fill="#3a2318" />
          {/* Metal Frame Strips */}
          <line x1="26" y1="42" x2="54" y2="42" stroke="#b45309" strokeWidth="2.5" />
          <path
            d="M54 28 H60 C62 28 62 50 60 50 H54"
            fill="none"
            stroke="#261710"
            strokeWidth="3"
          />
        </svg>
      );

    case "matcha_latte":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#eef6ec" />
          <ellipse cx="40" cy="65" rx="19" ry="3.5" fill="#c5dec0" />
          <path
            d="M45 12 L39 36"
            stroke="#14532d"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M24 23 H56 L51 61 H29 Z"
            fill="#fdfbf7"
            stroke="#86efac"
            strokeWidth="1.5"
          />
          <path d="M27.5 44 H52.5 L50.5 61 H29.5 Z" fill="#f7fee7" />
          <path d="M25 25 H55 L52.5 44 H27.5 Z" fill="#4d7c0f" />
          <rect
            x="30"
            y="29"
            width="7.5"
            height="7.5"
            rx="2"
            fill="#ffffff"
            opacity="0.8"
          />
          <rect
            x="41"
            y="32"
            width="7.5"
            height="7.5"
            rx="2"
            fill="#ffffff"
            opacity="0.75"
          />
        </svg>
      );

    case "taro_latte":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f5eef8" />
          <ellipse cx="40" cy="65" rx="19" ry="3.5" fill="#d8c2e3" />
          <path
            d="M45 12 L39 36"
            stroke="#581c87"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M24 23 H56 L51 61 H29 Z"
            fill="#fdfbf7"
            stroke="#d8b4fe"
            strokeWidth="1.5"
          />
          <path d="M27.5 44 H52.5 L50.5 61 H29.5 Z" fill="#faf5ff" />
          <path d="M25 25 H55 L52.5 44 H27.5 Z" fill="#9333ea" opacity="0.75" />
          <rect
            x="30"
            y="29"
            width="7.5"
            height="7.5"
            rx="2"
            fill="#ffffff"
            opacity="0.8"
          />
          <rect
            x="41"
            y="32"
            width="7.5"
            height="7.5"
            rx="2"
            fill="#ffffff"
            opacity="0.75"
          />
        </svg>
      );

    case "fresh_milk":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f8f4ec" />
          <ellipse cx="40" cy="65" rx="19" ry="3.5" fill="#d9c8af" />
          <path
            d="M25 22 H55 L51 61 H29 Z"
            fill="#ffffff"
            stroke="#c7b299"
            strokeWidth="2"
          />
          <path d="M26 28 H54 L50.5 60 H29.5 Z" fill="#fdfaf3" />
          <ellipse cx="40" cy="28" rx="14" ry="3" fill="#f3ead8" />
          <rect
            x="31"
            y="33"
            width="8"
            height="8"
            rx="2"
            fill="#f1e6d2"
          />
          <rect
            x="42"
            y="37"
            width="8"
            height="8"
            rx="2"
            fill="#f1e6d2"
          />
        </svg>
      );

    case "tea_glass":
    case "milk_tea":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#fbf2e3" />
          <ellipse cx="40" cy="65" rx="19" ry="3.5" fill="#dec4a1" />
          <path
            d="M25 22 H55 L51 61 H29 Z"
            fill={variant === "milk_tea" ? "#d99b66" : "#b45309"}
          />
          {/* Lemon / Tea Leaf accent */}
          <path
            d="M50 19 C55 15 61 19 56 24 C53 27 49 23 50 19 Z"
            fill="#15803d"
          />
          <rect
            x="30"
            y="30"
            width="7.5"
            height="7.5"
            rx="2"
            fill="#ffffff"
            opacity="0.75"
          />
          <rect
            x="41"
            y="34"
            width="7.5"
            height="7.5"
            rx="2"
            fill="#ffffff"
            opacity="0.75"
          />
        </svg>
      );

    case "herbal_ginger":
    case "herbal_temulawak":
    case "herbal_turmeric":
    case "herbal_pegagan":
    case "herbal_dayak":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#f9f0df" />
          <ellipse cx="40" cy="63" rx="22" ry="4" fill="#d8c09c" />
          {/* Traditional Clay / Ceramic Herbal Cup */}
          <path
            d="M22 33 H58 L54 56 C52 60 46 61 40 61 C34 61 28 60 26 56 Z"
            fill={
              variant === "herbal_dayak"
                ? "#7f1d1d"
                : variant === "herbal_pegagan"
                  ? "#365314"
                  : variant === "herbal_turmeric"
                    ? "#ca8a04"
                    : "#9a3412"
            }
          />
          <ellipse
            cx="40"
            cy="33"
            rx="18"
            ry="4.5"
            fill={
              variant === "herbal_dayak"
                ? "#b91c1c"
                : variant === "herbal_pegagan"
                  ? "#4d7c0f"
                  : "#eab308"
            }
          />
          {/* Herbal Leaf Motif */}
          <path
            d="M48 22 C54 17 61 21 56 28 C52 32 46 28 48 22 Z"
            fill="#15803d"
          />
          <path
            d="M34 24 Q32 19 35 15 M41 25 Q39 19 42 14"
            stroke="#9a3412"
            strokeWidth="1.7"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      );

    case "tahu_walik":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#fbf1df" />
          <ellipse cx="40" cy="60" rx="26" ry="7" fill="#fffdf9" stroke="#d6be9c" strokeWidth="1.5" />
          {/* Crispy Golden Snack Triangles */}
          <polygon
            points="22,55 36,30 46,55"
            fill="#d97706"
            stroke="#92400e"
            strokeWidth="1.5"
          />
          <polygon
            points="35,57 49,31 60,57"
            fill="#f59e0b"
            stroke="#92400e"
            strokeWidth="1.5"
          />
          {/* Crispy Savoury Filling Texture */}
          <circle cx="35" cy="48" r="2" fill="#fef3c7" />
          <circle cx="47" cy="49" r="2.2" fill="#fef3c7" />
          <circle cx="51" cy="44" r="1.5" fill="#15803d" />
          <circle cx="38" cy="43" r="1.5" fill="#15803d" />
        </svg>
      );

    case "risol_spicy":
    case "risol_original":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#fbf0de" />
          <ellipse cx="40" cy="61" rx="26" ry="6" fill="#fffdf9" stroke="#d6be9c" strokeWidth="1.5" />
          {/* Golden Crispy Risol Rolls */}
          <rect
            x="20"
            y="43"
            width="36"
            height="13"
            rx="6.5"
            transform="rotate(-10 38 49)"
            fill="#d97706"
            stroke="#92400e"
            strokeWidth="1.5"
          />
          <rect
            x="25"
            y="34"
            width="36"
            height="13"
            rx="6.5"
            transform="rotate(8 43 40)"
            fill="#f59e0b"
            stroke="#92400e"
            strokeWidth="1.5"
          />
          {/* Creamy Mayo / Spicy Sauce Accent */}
          <circle
            cx="54"
            cy="42"
            r="4.5"
            fill={variant === "risol_spicy" ? "#dc2626" : "#fef9c3"}
          />
        </svg>
      );

    case "french_fries":
      return (
        <svg viewBox="0 0 80 80" className="h-full w-full">
          <rect width="80" height="80" rx="18" fill="#fbf1df" />
          {/* Golden Fry Sticks */}
          <rect x="26" y="18" width="5.5" height="28" rx="2" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
          <rect x="33" y="14" width="5.5" height="30" rx="2" fill="#eab308" stroke="#a16207" strokeWidth="1" />
          <rect x="40" y="16" width="5.5" height="29" rx="2" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
          <rect x="47" y="19" width="5.5" height="26" rx="2" fill="#eab308" stroke="#a16207" strokeWidth="1" />
          {/* Espresso/Terracotta Fry Cup */}
          <path
            d="M23 38 H57 L52 63 H28 Z"
            fill="#9a3412"
            stroke="#261710"
            strokeWidth="1.5"
          />
          <circle cx="40" cy="51" r="5" fill="#fdfbf7" />
        </svg>
      );
  }
}

export function PricelistClient() {
  const [activeCategory, setActiveCategory] = useState<"all" | MenuSectionId>(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return MENU_SECTIONS.map((sec) => {
      const sectionItems = PRICELIST_ITEMS.filter((item) => {
        if (item.section !== sec.id) return false;
        if (activeCategory !== "all" && item.section !== activeCategory) {
          return false;
        }
        if (q !== "") {
          const matchName = item.name.toLowerCase().includes(q);
          const matchSub = (item.subtitle || "").toLowerCase().includes(q);
          const matchSec = sec.title.toLowerCase().includes(q);
          return matchName || matchSub || matchSec;
        }
        return true;
      });

      return {
        ...sec,
        items: sectionItems,
      };
    }).filter((sec) => sec.items.length > 0);
  }, [activeCategory, searchQuery]);

  const handleShareMenu = async () => {
    const url =
      typeof window !== "undefined" ? window.location.href : "/pricelist";
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "Daftar Menu & Pricelist — KOPI RAHAYU",
          text: "Daftar Menu Minuman & Makanan Kedai Kopi Rahayu",
          url,
        });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    }
  };

  return (
    <div className="min-h-screen bg-[#fdfbf7] text-[#1a100c]">
      {/* Hero Banner — Warm Espresso & Cream Aesthetic */}
      <header className="relative overflow-hidden border-b border-[#3a2318] bg-gradient-to-b from-[#1a100c] via-[#261710] to-[#3a2318] px-4 pt-7 pb-6 text-[#fdfbf7]">
        {/* Subtle decorative background circles */}
        <div className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-amber-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-20 h-56 w-56 rounded-full bg-orange-600/10 blur-3xl" />

        <div className="mx-auto max-w-4xl">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-[10px] font-extrabold tracking-widest text-amber-300 uppercase">
              <Sparkles className="h-3 w-3" />
              <span>Digital Menu &bull; Pricelist</span>
            </div>

            <button
              type="button"
              onClick={handleShareMenu}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e2d1b5]/30 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-[#fdfbf7] backdrop-blur-xs transition hover:bg-white/20 active:scale-95"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Link Tersalin!</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-amber-300" />
                  <span>Bagikan Menu</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-4 flex flex-col items-center text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 shadow-lg ring-2 ring-amber-300/30">
              <Coffee className="h-7 w-7 text-white" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-widest uppercase sm:text-3xl">
              KOPI RAHAYU
            </h1>
            <p className="mt-1 max-w-md text-xs font-medium text-[#e2d1b5]/90 sm:text-sm">
              Kedai Kopi &amp; Roastery &bull; Sajian Kopi Pilihan, Jamu Rempah,
              &amp; Kudapan Hangat
            </p>
          </div>

          {/* Search Input inside Hero */}
          <div className="mx-auto mt-5 max-w-lg">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#e2d1b5]/70" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kopi susu, V60, teh tarik, pisang goreng..."
                className="w-full rounded-2xl border border-[#523222] bg-[#1a100c]/85 py-3 pr-9 pl-10 text-xs font-semibold text-[#fdfbf7] placeholder-[#e2d1b5]/50 shadow-inner focus:border-amber-500 focus:outline-none sm:text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-[#e2d1b5] hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Sticky Category Filter Bar (Mobile-First Horizontal Pill Strip) */}
      <div className="sticky top-0 z-30 border-b border-[#e2d1b5] bg-[#fdfbf7]/95 backdrop-blur-md">
        <div className="mx-auto max-w-4xl px-3 py-2.5 sm:px-4">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveCategory("all")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
                activeCategory === "all"
                  ? "bg-[#261710] text-[#fdfbf7] shadow-xs"
                  : "border border-[#e2d1b5] bg-white text-[#523222] hover:bg-[#f8f3ea]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              <span>Semua ({PRICELIST_ITEMS.length})</span>
            </button>

            {MENU_SECTIONS.map((sec) => {
              const isActive = activeCategory === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveCategory(sec.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold whitespace-nowrap transition ${
                    isActive
                      ? "bg-amber-600 text-white shadow-xs"
                      : "border border-[#e2d1b5] bg-white text-[#523222] hover:bg-[#f8f3ea]"
                  }`}
                >
                  {sec.id === "makanan" ? (
                    <Utensils className="h-3.5 w-3.5" />
                  ) : sec.id === "bubuk_jamu" ? (
                    <Leaf className="h-3.5 w-3.5" />
                  ) : sec.id === "non_coffee" ? (
                    <CupSoda className="h-3.5 w-3.5" />
                  ) : sec.id === "manual_brew" ? (
                    <Flame className="h-3.5 w-3.5" />
                  ) : (
                    <Coffee className="h-3.5 w-3.5" />
                  )}
                  <span>{sec.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Menu Content */}
      <main className="mx-auto max-w-4xl space-y-8 px-3.5 py-6 sm:px-5 sm:py-8">
        {filteredSections.length === 0 ? (
          <div className="rounded-3xl border border-[#e2d1b5] bg-white p-10 text-center shadow-xs">
            <Coffee className="mx-auto h-10 w-10 text-[#b45309]/60" />
            <h3 className="mt-3 text-sm font-extrabold text-[#1a100c]">
              Menu Tidak Ditemukan
            </h3>
            <p className="mt-1 text-xs text-[#6f4530]">
              Tidak ada menu yang cocok dengan kata kunci &ldquo;{searchQuery}
              &rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setActiveCategory("all");
              }}
              className="mt-4 rounded-xl bg-[#261710] px-4 py-2 text-xs font-bold text-white"
            >
              Tampilkan Semua Menu
            </button>
          </div>
        ) : (
          filteredSections.map((section) => (
            <section key={section.id} className="space-y-3.5">
              {/* Elegant Minimalist Section Title matching the physical menu underline style */}
              <div className="border-b-2 border-[#261710] pb-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-lg font-extrabold tracking-tight text-[#1a100c] sm:text-xl">
                    {section.title}
                  </h2>
                  <span className="text-[11px] font-bold tracking-wider text-[#8c583a] uppercase">
                    {section.items.length} Menu
                  </span>
                </div>
                <p className="text-xs text-[#6f4530]">{section.subtitle}</p>
              </div>

              {/* Responsive Cards Grid: 1 col on mobile for effortless thumb reading, 2 cols on tablet/desktop */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3.5">
                {section.items.map((item) => (
                  <div
                    key={item.id}
                    className="group flex items-center gap-3.5 rounded-2xl border border-[#e5d5bc] bg-white p-3 shadow-2xs transition hover:border-[#b45309] hover:shadow-md sm:p-3.5"
                  >
                    {/* Menu Illustration Box */}
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-[#efe2cc] bg-[#faf3e6] p-1 shadow-2xs transition-transform duration-200 group-hover:scale-105 sm:h-18 sm:w-18">
                      <MenuIllustration variant={item.variant} />
                    </div>

                    {/* Menu Name, Composition Subtitle & Temperature Tag */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-extrabold text-[#1a100c] sm:text-[15px]">
                          {item.name}
                        </h3>
                        {item.badge && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold tracking-wide uppercase ${
                              item.badge === "Signature" ||
                              item.badge === "Best Seller"
                                ? "bg-amber-600 text-white"
                                : item.badge === "Spicy"
                                  ? "bg-red-100 text-red-800"
                                  : item.badge === "Herbal"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-[#f3e6d3] text-[#523222]"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>

                      {item.subtitle && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] font-medium text-[#6f4530] sm:text-xs">
                          {item.subtitle}
                        </p>
                      )}

                      {item.temperature && (
                        <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-[#f8f3ea] px-1.5 py-0.5 text-[10px] font-semibold text-[#523222]">
                          <span>{item.temperature}</span>
                        </div>
                      )}
                    </div>

                    {/* Price Column (Clean '18 k' + Rupiah Subtitle) */}
                    <div className="shrink-0 text-right">
                      <div className="rounded-xl bg-[#261710] px-2.5 py-1.5 text-sm font-extrabold tracking-tight text-[#fdfbf7] shadow-2xs sm:px-3 sm:text-base">
                        {item.priceK}
                      </div>
                      <div className="mt-0.5 text-[10px] font-semibold text-[#6f4530]">
                        Rp {item.priceRupiah.toLocaleString("id-ID")}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}

        {/* Footer Note — Matching the physical menu footer */}
        <footer className="mt-10 rounded-2xl border border-[#e2d1b5] bg-[#f8f3ea] p-4 sm:p-5">
          <div className="flex flex-col items-start justify-between gap-3 border-b border-[#e2d1b5] pb-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#3a2318]">
              <Info className="h-4 w-4 shrink-0 text-[#b45309]" />
              <span>Harga sudah termasuk pajak restoran 10%</span>
            </div>
            <span className="text-xs font-extrabold tracking-widest text-[#1a100c] uppercase">
              KOPI RAHAYU
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6f4530]">
            <span>
              Tersedia layanan Dine-In, Takeaway, Biji Kopi Sangrai (Roastery),
              &amp; Jasa Roasting.
            </span>
            <Link
              href="/login"
              className="font-bold text-[#523222] underline-offset-2 hover:underline"
            >
              Portal Staff / Kasir &rarr;
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
