-- ============================================================================
-- KOPI RAHAYU - POS & STOCK CONTROL SYSTEM (BAR & ROASTERY)
-- Database Schema, RLS, Atomic RPCs, Auth Triggers, & Seed Data
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. ENUMS
-- ============================================================================
DO $$ BEGIN
    CREATE TYPE public.user_role AS ENUM ('admin', 'kasir');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.business_area AS ENUM ('bar', 'roastery');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.item_type AS ENUM ('menu_product', 'raw_material', 'both');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.payment_method_type AS ENUM ('cash', 'qris', 'transfer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.stock_movement_type AS ENUM (
        'in',
        'out',
        'sale',
        'roasting_in',
        'roasting_out',
        'transfer_in',
        'transfer_out',
        'adjustment',
        'opname'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 2. TABLES
-- ============================================================================

-- 2.1 PROFILES
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL DEFAULT 'Staff Kopi Rahayu',
    role public.user_role NOT NULL DEFAULT 'kasir',
    assigned_area TEXT NOT NULL DEFAULT 'all' CHECK (assigned_area IN ('all', 'bar', 'roastery')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.2 CATEGORIES
CREATE TABLE IF NOT EXISTS public.categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    area public.business_area NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (area, name)
);

-- 2.3 ITEMS (Menu Bar, Bahan Baku Bar, Produk Roastery, Green Bean, Kemasan)
CREATE TABLE IF NOT EXISTS public.items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    area public.business_area NOT NULL,
    item_type public.item_type NOT NULL DEFAULT 'menu_product',
    sku TEXT NOT NULL UNIQUE,
    barcode TEXT,
    name TEXT NOT NULL,
    category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
    base_unit TEXT NOT NULL DEFAULT 'pcs' CHECK (base_unit IN ('pcs', 'gram', 'ml')),
    buy_price NUMERIC(14, 2) NOT NULL DEFAULT 0, -- HPP per base_unit
    sell_price NUMERIC(14, 2) NOT NULL DEFAULT 0, -- Harga jual default per base_unit
    stock_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
    min_stock_alert NUMERIC(14, 2) NOT NULL DEFAULT 5,
    track_stock BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_items_area ON public.items(area);
CREATE INDEX IF NOT EXISTS idx_items_sku ON public.items(sku);
CREATE INDEX IF NOT EXISTS idx_items_barcode ON public.items(barcode);

-- 2.4 ITEM RECIPES / BOM (Bill of Materials)
CREATE TABLE IF NOT EXISTS public.item_recipes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    ingredient_item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    qty_needed NUMERIC(14, 2) NOT NULL CHECK (qty_needed > 0), -- dalam base_unit ingredient
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (parent_item_id, ingredient_item_id)
);

-- 2.5 ITEM UNITS (Multi-Satuan, misal 200gr, 500gr, 1kg untuk Roasted Bean)
CREATE TABLE IF NOT EXISTS public.item_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    unit_name TEXT NOT NULL, -- misal: '200gr', '500gr', '1kg'
    conversion_factor NUMERIC(14, 2) NOT NULL CHECK (conversion_factor > 0), -- misal: 200, 500, 1000 terhadap base_unit gram
    sell_price NUMERIC(14, 2) NOT NULL CHECK (sell_price >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (item_id, unit_name)
);

-- 2.6 ITEM PRICE TIERS (Harga Grosir Bertingkat Roastery)
CREATE TABLE IF NOT EXISTS public.item_price_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    min_qty NUMERIC(14, 2) NOT NULL CHECK (min_qty > 0), -- dalam satuan/unit atau base_unit
    price_per_unit NUMERIC(14, 2) NOT NULL CHECK (price_per_unit >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (item_id, min_qty)
);

-- 2.7 ROASTING BATCHES (Produksi Sangrai & Jasa Roasting Roastery)
CREATE TABLE IF NOT EXISTS public.roasting_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_code TEXT NOT NULL UNIQUE,
    service_type TEXT NOT NULL DEFAULT 'jasa_roasting' CHECK (service_type IN ('jasa_roasting', 'internal_production')),
    roaster_name TEXT NOT NULL DEFAULT 'Master Roaster',
    customer_name TEXT DEFAULT 'Internal Roastery',
    green_bean_id UUID REFERENCES public.items(id) ON DELETE SET NULL,
    green_bean_name TEXT,
    density_g_l NUMERIC(8, 2),
    moisture_pct NUMERIC(5, 2),
    green_weight_gram NUMERIC(14, 2) NOT NULL CHECK (green_weight_gram > 0),
    roasted_bean_id UUID REFERENCES public.items(id) ON DELETE SET NULL,
    roasted_weight_gram NUMERIC(14, 2) NOT NULL CHECK (roasted_weight_gram > 0),
    weight_loss_pct NUMERIC(6, 2) NOT NULL,
    roast_level TEXT NOT NULL DEFAULT 'Medium',
    charge_temp_c NUMERIC(6, 2),
    drop_temp_c NUMERIC(6, 2),
    first_crack_time TEXT,
    roast_duration TEXT,
    batch_count INT NOT NULL DEFAULT 1 CHECK (batch_count >= 1),
    service_fee_per_batch NUMERIC(14, 2) NOT NULL DEFAULT 50000,
    total_service_fee NUMERIC(14, 2) NOT NULL DEFAULT 50000,
    roaster_fee_per_batch NUMERIC(14, 2) NOT NULL DEFAULT 10000,
    total_roaster_fee NUMERIC(14, 2) NOT NULL DEFAULT 10000,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pastikan jika tabel roasting_batches sudah terlanjur dibuat sebelumnya, kolom baru tetap ditambahkan otomatis:
ALTER TABLE public.roasting_batches ALTER COLUMN green_bean_id DROP NOT NULL;
ALTER TABLE public.roasting_batches ALTER COLUMN roasted_bean_id DROP NOT NULL;
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS service_type TEXT NOT NULL DEFAULT 'jasa_roasting';
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS roaster_name TEXT NOT NULL DEFAULT 'Master Roaster';
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS customer_name TEXT DEFAULT 'Internal Roastery';
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS green_bean_name TEXT;
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS density_g_l NUMERIC(8, 2);
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS moisture_pct NUMERIC(5, 2);
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS charge_temp_c NUMERIC(6, 2);
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS drop_temp_c NUMERIC(6, 2);
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS first_crack_time TEXT;
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS roast_duration TEXT;
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS batch_count INT NOT NULL DEFAULT 1;
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS service_fee_per_batch NUMERIC(14, 2) NOT NULL DEFAULT 50000;
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS total_service_fee NUMERIC(14, 2) NOT NULL DEFAULT 50000;
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS roaster_fee_per_batch NUMERIC(14, 2) NOT NULL DEFAULT 10000;
ALTER TABLE public.roasting_batches ADD COLUMN IF NOT EXISTS total_roaster_fee NUMERIC(14, 2) NOT NULL DEFAULT 10000;

-- 2.8 TRANSACTIONS (Header Penjualan POS Bar & Roastery)
CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    area public.business_area NOT NULL,
    invoice_number TEXT NOT NULL UNIQUE,
    cashier_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    customer_name TEXT DEFAULT 'Pelanggan Umum',
    order_type TEXT NOT NULL DEFAULT 'dine_in' CHECK (
        order_type IN ('dine_in', 'takeaway', 'roastery_retail', 'roastery_wholesale')
    ),
    subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
    discount NUMERIC(14, 2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
    payment_method public.payment_method_type NOT NULL DEFAULT 'cash',
    amount_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
    change_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_area_created ON public.transactions(area, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_invoice ON public.transactions(invoice_number);

-- 2.9 TRANSACTION ITEMS (Detail Item Terjual)
CREATE TABLE IF NOT EXISTS public.transaction_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE RESTRICT,
    unit_name TEXT NOT NULL DEFAULT 'pcs',
    qty NUMERIC(14, 2) NOT NULL CHECK (qty > 0),
    conversion_factor NUMERIC(14, 2) NOT NULL DEFAULT 1,
    base_qty NUMERIC(14, 2) NOT NULL CHECK (base_qty > 0),
    unit_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
    subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
    buy_price_at_sale NUMERIC(14, 2) NOT NULL DEFAULT 0, -- total HPP untuk 1 unit_name yang terjual (atau per base_qty)
    item_notes TEXT, -- misal: 'Less Sugar, Less Ice' atau 'Giling Medium'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transaction_items_trx ON public.transaction_items(transaction_id);

-- 2.10 STOCK MOVEMENTS (Kartu Stok / Riwayat Mutasi)
CREATE TABLE IF NOT EXISTS public.stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    area public.business_area NOT NULL,
    item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
    type public.stock_movement_type NOT NULL,
    qty_change NUMERIC(14, 2) NOT NULL, -- positif (+) atau negatif (-)
    reference_id UUID,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_item_created ON public.stock_movements(item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_area_created ON public.stock_movements(area, created_at DESC);

-- ============================================================================
-- 3. AUTH TRIGGER & HELPER FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role public.user_role := 'kasir';
    v_area TEXT := 'all';
    v_name TEXT := 'Staff Kopi Rahayu';
BEGIN
    IF new.raw_user_meta_data IS NOT NULL THEN
        IF new.raw_user_meta_data->>'full_name' IS NOT NULL AND new.raw_user_meta_data->>'full_name' <> '' THEN
            v_name := new.raw_user_meta_data->>'full_name';
        ELSIF new.email IS NOT NULL THEN
            v_name := split_part(new.email, '@', 1);
        END IF;

        IF (new.raw_user_meta_data->>'role') IN ('admin', 'kasir') THEN
            v_role := (new.raw_user_meta_data->>'role')::public.user_role;
        END IF;

        IF (new.raw_user_meta_data->>'assigned_area') IN ('all', 'bar', 'roastery') THEN
            v_area := new.raw_user_meta_data->>'assigned_area';
        END IF;
    END IF;

    INSERT INTO public.profiles (id, full_name, role, assigned_area)
    VALUES (new.id, v_name, v_role, v_area)
    ON CONFLICT (id) DO NOTHING;

    RETURN new;
EXCEPTION WHEN OTHERS THEN
    -- Jangan pernah memblokir pendaftaran user meskipun terjadi error profil
    RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Helper function untuk mengecek apakah user saat ini adalah admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'admin'
    );
$$;

-- ============================================================================
-- 4. ATOMIC RPC FUNCTIONS (DENGAN FOR UPDATE ROW-LEVEL LOCK)
-- ============================================================================

-- 4.1 PROCESS POS TRANSACTION (BAR & ROASTERY)
-- Parameter p_items berupa JSONB array:
-- [
--   {
--     "item_id": "uuid",
--     "unit_name": "pcs" | "200gr" | "500gr" | "1kg",
--     "qty": 2,
--     "conversion_factor": 1,
--     "unit_price": 22000,
--     "item_notes": "Less Sugar",
--     "packaging_item_id": "uuid-optional-untuk-kemasan-roastery"
--   }
-- ]
CREATE OR REPLACE FUNCTION public.process_pos_transaction(
    p_area public.business_area,
    p_cashier_id UUID,
    p_customer_name TEXT,
    p_order_type TEXT,
    p_discount NUMERIC,
    p_payment_method public.payment_method_type,
    p_amount_paid NUMERIC,
    p_notes TEXT,
    p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_transaction_id UUID;
    v_invoice_prefix TEXT;
    v_date_str TEXT;
    v_seq INT;
    v_invoice_number TEXT;
    v_subtotal NUMERIC(14, 2) := 0;
    v_total_amount NUMERIC(14, 2) := 0;
    v_change_amount NUMERIC(14, 2) := 0;
    v_item JSONB;
    v_item_record RECORD;
    v_recipe RECORD;
    v_item_id UUID;
    v_unit_name TEXT;
    v_qty NUMERIC(14, 2);
    v_conversion_factor NUMERIC(14, 2);
    v_base_qty NUMERIC(14, 2);
    v_unit_price NUMERIC(14, 2);
    v_line_subtotal NUMERIC(14, 2);
    v_item_notes TEXT;
    v_recipe_cost NUMERIC(14, 2);
    v_buy_price_at_sale NUMERIC(14, 2);
    v_has_recipe BOOLEAN;
    v_ingredient_needed NUMERIC(14, 2);
    v_packaging_id UUID;
    v_pack_record RECORD;
BEGIN
    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Keranjang belanja kosong';
    END IF;

    -- Buat format Invoice Number: RHY-BAR-YYYYMMDD-XXXX atau RHY-RST-YYYYMMDD-XXXX
    v_invoice_prefix := CASE WHEN p_area = 'bar' THEN 'RHY-BAR-' ELSE 'RHY-RST-' END;
    v_date_str := to_char(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD');

    SELECT COUNT(*) + 1
    INTO v_seq
    FROM public.transactions
    WHERE area = p_area
      AND invoice_number LIKE (v_invoice_prefix || v_date_str || '-%');

    v_invoice_number := v_invoice_prefix || v_date_str || '-' || lpad(v_seq::TEXT, 4, '0');

    -- Hitung subtotal dari p_items
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_qty := COALESCE((v_item->>'qty')::NUMERIC, 0);
        v_unit_price := COALESCE((v_item->>'unit_price')::NUMERIC, 0);
        IF v_qty <= 0 THEN
            RAISE EXCEPTION 'Jumlah qty item harus lebih dari 0';
        END IF;
        v_subtotal := v_subtotal + (v_qty * v_unit_price);
    END LOOP;

    v_total_amount := GREATEST(v_subtotal - COALESCE(p_discount, 0), 0);
    IF p_amount_paid < v_total_amount THEN
        RAISE EXCEPTION 'Jumlah pembayaran (%) kurang dari total tagihan (%)', p_amount_paid, v_total_amount;
    END IF;
    v_change_amount := p_amount_paid - v_total_amount;

    -- Insert header transaksi
    INSERT INTO public.transactions (
        area,
        invoice_number,
        cashier_id,
        customer_name,
        order_type,
        subtotal,
        discount,
        total_amount,
        payment_method,
        amount_paid,
        change_amount,
        notes
    ) VALUES (
        p_area,
        v_invoice_number,
        COALESCE(p_cashier_id, auth.uid()),
        COALESCE(NULLIF(TRIM(p_customer_name), ''), 'Pelanggan Umum'),
        COALESCE(p_order_type, CASE WHEN p_area = 'bar' THEN 'dine_in' ELSE 'roastery_retail' END),
        v_subtotal,
        COALESCE(p_discount, 0),
        v_total_amount,
        p_payment_method,
        p_amount_paid,
        v_change_amount,
        p_notes
    )
    RETURNING id INTO v_transaction_id;

    -- Proses setiap item dan potong stok dengan FOR UPDATE
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_item_id := (v_item->>'item_id')::UUID;
        v_unit_name := COALESCE(NULLIF(v_item->>'unit_name', ''), 'pcs');
        v_qty := (v_item->>'qty')::NUMERIC;
        v_conversion_factor := COALESCE((v_item->>'conversion_factor')::NUMERIC, 1);
        v_base_qty := v_qty * v_conversion_factor;
        v_unit_price := (v_item->>'unit_price')::NUMERIC;
        v_line_subtotal := v_qty * v_unit_price;
        v_item_notes := v_item->>'item_notes';

        -- Lock row produk utama
        SELECT *
        INTO v_item_record
        FROM public.items
        WHERE id = v_item_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Item dengan ID % tidak ditemukan', v_item_id;
        END IF;

        -- Cek apakah item ini punya resep (BOM)
        SELECT EXISTS (
            SELECT 1 FROM public.item_recipes WHERE parent_item_id = v_item_id
        ) INTO v_has_recipe;

        v_recipe_cost := 0;

        IF v_has_recipe THEN
            -- Loop semua bahan baku / kemasan di resep dengan FOR UPDATE
            FOR v_recipe IN
                SELECT r.ingredient_item_id, r.qty_needed, ing.name AS ing_name, ing.stock_qty AS ing_stock,
                       ing.buy_price AS ing_buy_price, ing.track_stock AS ing_track_stock, ing.area AS ing_area
                FROM public.item_recipes r
                JOIN public.items ing ON ing.id = r.ingredient_item_id
                WHERE r.parent_item_id = v_item_id
                FOR UPDATE OF ing
            LOOP
                v_ingredient_needed := v_recipe.qty_needed * v_qty;
                v_recipe_cost := v_recipe_cost + (v_recipe.qty_needed * v_recipe.ing_buy_price);

                IF v_recipe.ing_track_stock THEN
                    IF v_recipe.ing_stock < v_ingredient_needed THEN
                        RAISE EXCEPTION 'Stok bahan baku "%" tidak mencukupi (Tersedia: %, Dibutuhkan: %)',
                            v_recipe.ing_name, v_recipe.ing_stock, v_ingredient_needed;
                    END IF;

                    UPDATE public.items
                    SET stock_qty = stock_qty - v_ingredient_needed,
                        updated_at = NOW()
                    WHERE id = v_recipe.ingredient_item_id;

                    INSERT INTO public.stock_movements (
                        area, item_id, type, qty_change, reference_id, notes, created_by
                    ) VALUES (
                        v_recipe.ing_area,
                        v_recipe.ingredient_item_id,
                        'sale',
                        -v_ingredient_needed,
                        v_transaction_id,
                        'Pemotongan BOM otomatis: ' || v_item_record.name || ' (' || v_invoice_number || ')',
                        COALESCE(p_cashier_id, auth.uid())
                    );
                END IF;
            END LOOP;
        END IF;

        -- Jika item utama itu sendiri ditrack stoknya (misal Roasted Bean curah/produk jadi/snack atau menu tanpa BOM)
        IF v_item_record.track_stock AND NOT v_has_recipe THEN
            IF v_item_record.stock_qty < v_base_qty THEN
                RAISE EXCEPTION 'Stok "%" tidak mencukupi (Tersedia: % %, Dibutuhkan: % %)',
                    v_item_record.name, v_item_record.stock_qty, v_item_record.base_unit, v_base_qty, v_item_record.base_unit;
            END IF;

            UPDATE public.items
            SET stock_qty = stock_qty - v_base_qty,
                updated_at = NOW()
            WHERE id = v_item_id;

            INSERT INTO public.stock_movements (
                area, item_id, type, qty_change, reference_id, notes, created_by
            ) VALUES (
                v_item_record.area,
                v_item_id,
                'sale',
                -v_base_qty,
                v_transaction_id,
                'Penjualan POS (' || v_invoice_number || ') - ' || v_qty || ' ' || v_unit_name,
                COALESCE(p_cashier_id, auth.uid())
            );
        ELSIF v_item_record.track_stock AND v_has_recipe AND v_item_record.stock_qty > 0 THEN
            -- Jika menu punya resep DAN juga track_stock=true dengan stok produk jadi tersedia, kurangi stok produk jadi juga jika bukan 0
            -- Namun default menu Bar dengan BOM memiliki track_stock = false pada menu induknya.
            NULL;
        END IF;

        -- Opsional: jika transaksi Roastery menyertakan packaging_item_id eksplisit per baris
        IF (v_item->>'packaging_item_id') IS NOT NULL AND (v_item->>'packaging_item_id') <> '' THEN
            v_packaging_id := (v_item->>'packaging_item_id')::UUID;
            SELECT * INTO v_pack_record FROM public.items WHERE id = v_packaging_id FOR UPDATE;
            IF FOUND AND v_pack_record.track_stock THEN
                IF v_pack_record.stock_qty < v_qty THEN
                    RAISE EXCEPTION 'Stok kemasan "%" tidak mencukupi (Tersedia: %, Dibutuhkan: %)',
                        v_pack_record.name, v_pack_record.stock_qty, v_qty;
                END IF;

                UPDATE public.items
                SET stock_qty = stock_qty - v_qty,
                    updated_at = NOW()
                WHERE id = v_packaging_id;

                v_recipe_cost := v_recipe_cost + v_pack_record.buy_price;

                INSERT INTO public.stock_movements (
                    area, item_id, type, qty_change, reference_id, notes, created_by
                ) VALUES (
                    v_pack_record.area,
                    v_packaging_id,
                    'sale',
                    -v_qty,
                    v_transaction_id,
                    'Pemakaian kemasan POS (' || v_invoice_number || ')',
                    COALESCE(p_cashier_id, auth.uid())
                );
            END IF;
        END IF;

        -- Hitung HPP per 1 qty unit yang dijual (buy_price_at_sale)
        IF v_has_recipe AND v_item_record.buy_price = 0 THEN
            v_buy_price_at_sale := v_recipe_cost;
        ELSE
            v_buy_price_at_sale := (v_item_record.buy_price * v_conversion_factor) + v_recipe_cost;
        END IF;

        -- Insert detail transaction_items
        INSERT INTO public.transaction_items (
            transaction_id,
            item_id,
            unit_name,
            qty,
            conversion_factor,
            base_qty,
            unit_price,
            subtotal,
            buy_price_at_sale,
            item_notes
        ) VALUES (
            v_transaction_id,
            v_item_id,
            v_unit_name,
            v_qty,
            v_conversion_factor,
            v_base_qty,
            v_unit_price,
            v_line_subtotal,
            v_buy_price_at_sale,
            v_item_notes
        );
    END LOOP;

    RETURN jsonb_build_object(
        'transaction_id', v_transaction_id,
        'invoice_number', v_invoice_number,
        'subtotal', v_subtotal,
        'discount', COALESCE(p_discount, 0),
        'total_amount', v_total_amount,
        'amount_paid', p_amount_paid,
        'change_amount', v_change_amount,
        'created_at', NOW()
    );
END;
$$;

-- 4.2 RECORD ROASTING BATCH (Produksi Sangrai Green Bean -> Roasted Bean)
CREATE OR REPLACE FUNCTION public.record_roasting_batch(
    p_green_bean_id UUID,
    p_green_weight_gram NUMERIC,
    p_roasted_bean_id UUID,
    p_roasted_weight_gram NUMERIC,
    p_roast_level TEXT,
    p_notes TEXT,
    p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_green RECORD;
    v_roasted RECORD;
    v_weight_loss_pct NUMERIC(6, 2);
    v_batch_code TEXT;
    v_batch_id UUID;
    v_seq INT;
    v_actor UUID;
    v_new_hpp_per_gram NUMERIC(14, 2);
BEGIN
    v_actor := COALESCE(p_user_id, auth.uid());

    IF p_green_weight_gram <= 0 OR p_roasted_weight_gram <= 0 THEN
        RAISE EXCEPTION 'Berat green bean dan roasted bean harus lebih dari 0 gram';
    END IF;

    IF p_roasted_weight_gram > p_green_weight_gram THEN
        RAISE EXCEPTION 'Berat hasil sangrai (roasted bean) tidak boleh melebihi berat green bean';
    END IF;

    -- Lock green bean & roasted bean rows
    SELECT * INTO v_green FROM public.items WHERE id = p_green_bean_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Item Green Bean tidak ditemukan';
    END IF;

    SELECT * INTO v_roasted FROM public.items WHERE id = p_roasted_bean_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Item Roasted Bean tidak ditemukan';
    END IF;

    IF v_green.stock_qty < p_green_weight_gram THEN
        RAISE EXCEPTION 'Stok Green Bean "%" tidak cukup (Tersedia: % gr, Dibutuhkan: % gr)',
            v_green.name, v_green.stock_qty, p_green_weight_gram;
    END IF;

    v_weight_loss_pct := ROUND(((p_green_weight_gram - p_roasted_weight_gram) / p_green_weight_gram) * 100, 2);

    SELECT COUNT(*) + 1 INTO v_seq
    FROM public.roasting_batches
    WHERE to_char(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') = to_char(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD');

    v_batch_code := 'BATCH-' || to_char(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') || '-' || lpad(v_seq::TEXT, 3, '0');

    -- Kurangi stok green bean
    UPDATE public.items
    SET stock_qty = stock_qty - p_green_weight_gram,
        updated_at = NOW()
    WHERE id = p_green_bean_id;

    -- Hitung estimasi HPP per gram setelah susut (opsional memperbarui buy_price jika sebelumnya 0)
    IF v_green.buy_price > 0 THEN
        v_new_hpp_per_gram := ROUND((v_green.buy_price * p_green_weight_gram) / p_roasted_weight_gram, 2);
    ELSE
        v_new_hpp_per_gram := v_roasted.buy_price;
    END IF;

    -- Tambah stok roasted bean
    UPDATE public.items
    SET stock_qty = stock_qty + p_roasted_weight_gram,
        buy_price = CASE WHEN buy_price = 0 THEN v_new_hpp_per_gram ELSE buy_price END,
        updated_at = NOW()
    WHERE id = p_roasted_bean_id;

    -- Insert roasting_batches
    INSERT INTO public.roasting_batches (
        batch_code,
        green_bean_id,
        green_weight_gram,
        roasted_bean_id,
        roasted_weight_gram,
        weight_loss_pct,
        roast_level,
        notes,
        created_by
    ) VALUES (
        v_batch_code,
        p_green_bean_id,
        p_green_weight_gram,
        p_roasted_bean_id,
        p_roasted_weight_gram,
        v_weight_loss_pct,
        COALESCE(NULLIF(p_roast_level, ''), 'Medium'),
        p_notes,
        v_actor
    )
    RETURNING id INTO v_batch_id;

    -- Catat stock movement keluar (green bean)
    INSERT INTO public.stock_movements (
        area, item_id, type, qty_change, reference_id, notes, created_by
    ) VALUES (
        'roastery',
        p_green_bean_id,
        'roasting_out',
        -p_green_weight_gram,
        v_batch_id,
        'Roasting Batch ' || v_batch_code || ' (Input Green Bean)',
        v_actor
    );

    -- Catat stock movement masuk (roasted bean)
    INSERT INTO public.stock_movements (
        area, item_id, type, qty_change, reference_id, notes, created_by
    ) VALUES (
        'roastery',
        p_roasted_bean_id,
        'roasting_in',
        p_roasted_weight_gram,
        v_batch_id,
        'Roasting Batch ' || v_batch_code || ' (Output Roasted Bean, Susut ' || v_weight_loss_pct || '%)',
        v_actor
    );

    RETURN jsonb_build_object(
        'batch_id', v_batch_id,
        'batch_code', v_batch_code,
        'green_weight_gram', p_green_weight_gram,
        'roasted_weight_gram', p_roasted_weight_gram,
        'weight_loss_pct', v_weight_loss_pct
    );
END;
$$;

-- 4.3 TRANSFER STOCK BETWEEN AREAS (ROASTERY -> BAR)
CREATE OR REPLACE FUNCTION public.transfer_stock_between_areas(
    p_source_item_id UUID,
    p_target_item_id UUID,
    p_qty NUMERIC,
    p_notes TEXT,
    p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_source RECORD;
    v_target RECORD;
    v_transfer_ref UUID := gen_random_uuid();
    v_actor UUID;
BEGIN
    v_actor := COALESCE(p_user_id, auth.uid());

    IF p_qty <= 0 THEN
        RAISE EXCEPTION 'Jumlah transfer harus lebih dari 0';
    END IF;

    SELECT * INTO v_source FROM public.items WHERE id = p_source_item_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Item sumber (Roastery) tidak ditemukan';
    END IF;

    SELECT * INTO v_target FROM public.items WHERE id = p_target_item_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Item tujuan (Bar) tidak ditemukan';
    END IF;

    IF v_source.area <> 'roastery' OR v_target.area <> 'bar' THEN
        RAISE EXCEPTION 'Transfer internal harus dari area Roastery ke area Bar';
    END IF;

    IF v_source.base_unit <> v_target.base_unit THEN
        RAISE EXCEPTION 'Satuan dasar item sumber (%) dan tujuan (%) harus sama',
            v_source.base_unit, v_target.base_unit;
    END IF;

    IF v_source.stock_qty < p_qty THEN
        RAISE EXCEPTION 'Stok "%" di Roastery tidak mencukupi (Tersedia: % %)',
            v_source.name, v_source.stock_qty, v_source.base_unit;
    END IF;

    -- Kurangi stok di Roastery
    UPDATE public.items
    SET stock_qty = stock_qty - p_qty,
        updated_at = NOW()
    WHERE id = p_source_item_id;

    -- Tambah stok di Bar
    UPDATE public.items
    SET stock_qty = stock_qty + p_qty,
        updated_at = NOW()
    WHERE id = p_target_item_id;

    -- Catat mutasi keluar di Roastery
    INSERT INTO public.stock_movements (
        area, item_id, type, qty_change, reference_id, notes, created_by
    ) VALUES (
        'roastery',
        p_source_item_id,
        'transfer_out',
        -p_qty,
        v_transfer_ref,
        COALESCE(NULLIF(p_notes, ''), 'Internal Transfer ke Bar: ' || v_target.name),
        v_actor
    );

    -- Catat mutasi masuk di Bar
    INSERT INTO public.stock_movements (
        area, item_id, type, qty_change, reference_id, notes, created_by
    ) VALUES (
        'bar',
        p_target_item_id,
        'transfer_in',
        p_qty,
        v_transfer_ref,
        COALESCE(NULLIF(p_notes, ''), 'Internal Transfer dari Roastery: ' || v_source.name),
        v_actor
    );

    RETURN jsonb_build_object(
        'transfer_id', v_transfer_ref,
        'source_item', v_source.name,
        'target_item', v_target.name,
        'qty', p_qty,
        'unit', v_source.base_unit
    );
END;
$$;

-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_price_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roasting_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "Profiles selectable by authenticated users" ON public.profiles;
CREATE POLICY "Profiles selectable by authenticated users"
    ON public.profiles FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Profiles updatable by owner or admin" ON public.profiles;
CREATE POLICY "Profiles updatable by owner or admin"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (id = auth.uid() OR public.is_admin())
    WITH CHECK (id = auth.uid() OR public.is_admin());

-- Categories Policies
DROP POLICY IF EXISTS "Categories readable by all authenticated" ON public.categories;
CREATE POLICY "Categories readable by all authenticated"
    ON public.categories FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Categories manageable by authenticated" ON public.categories;
CREATE POLICY "Categories manageable by authenticated"
    ON public.categories FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- Items Policies
DROP POLICY IF EXISTS "Items readable by all authenticated" ON public.items;
CREATE POLICY "Items readable by all authenticated"
    ON public.items FOR SELECT
    TO authenticated, anon
    USING (true);

DROP POLICY IF EXISTS "Items writable by authenticated" ON public.items;
CREATE POLICY "Items writable by authenticated"
    ON public.items FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- Item Recipes Policies
DROP POLICY IF EXISTS "Recipes readable by all authenticated" ON public.item_recipes;
CREATE POLICY "Recipes readable by all authenticated"
    ON public.item_recipes FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Recipes writable by authenticated" ON public.item_recipes;
CREATE POLICY "Recipes writable by authenticated"
    ON public.item_recipes FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- Item Units Policies
DROP POLICY IF EXISTS "Item units readable by all authenticated" ON public.item_units;
CREATE POLICY "Item units readable by all authenticated"
    ON public.item_units FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Item units writable by authenticated" ON public.item_units;
CREATE POLICY "Item units writable by authenticated"
    ON public.item_units FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- Item Price Tiers Policies
DROP POLICY IF EXISTS "Price tiers readable by all authenticated" ON public.item_price_tiers;
CREATE POLICY "Price tiers readable by all authenticated"
    ON public.item_price_tiers FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Price tiers writable by authenticated" ON public.item_price_tiers;
CREATE POLICY "Price tiers writable by authenticated"
    ON public.item_price_tiers FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- Roasting Batches Policies
DROP POLICY IF EXISTS "Roasting batches readable by all authenticated" ON public.roasting_batches;
CREATE POLICY "Roasting batches readable by all authenticated"
    ON public.roasting_batches FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Roasting batches writable by authenticated" ON public.roasting_batches;
CREATE POLICY "Roasting batches writable by authenticated"
    ON public.roasting_batches FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

-- Transactions Policies
DROP POLICY IF EXISTS "Transactions readable by all authenticated" ON public.transactions;
CREATE POLICY "Transactions readable by all authenticated"
    ON public.transactions FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Transactions insertable by authenticated" ON public.transactions;
CREATE POLICY "Transactions insertable by authenticated"
    ON public.transactions FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Transactions updatable by admin" ON public.transactions;
CREATE POLICY "Transactions updatable by admin"
    ON public.transactions FOR UPDATE
    TO authenticated
    USING (public.is_admin());

-- Transaction Items Policies
DROP POLICY IF EXISTS "Transaction items readable by all authenticated" ON public.transaction_items;
CREATE POLICY "Transaction items readable by all authenticated"
    ON public.transaction_items FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Transaction items insertable by authenticated" ON public.transaction_items;
CREATE POLICY "Transaction items insertable by authenticated"
    ON public.transaction_items FOR INSERT
    TO authenticated
    WITH CHECK (true);

-- Stock Movements Policies
DROP POLICY IF EXISTS "Stock movements readable by all authenticated" ON public.stock_movements;
CREATE POLICY "Stock movements readable by all authenticated"
    ON public.stock_movements FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Stock movements insertable by authenticated" ON public.stock_movements;
CREATE POLICY "Stock movements insertable by authenticated"
    ON public.stock_movements FOR INSERT
    TO authenticated
    WITH CHECK (true);

-- ============================================================================
-- 6. PERMISSIONS & GRANTS (WAJIB SEJAK AWAL)
-- ============================================================================

GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role, supabase_auth_admin;

GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role, supabase_auth_admin;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role, supabase_auth_admin;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role, supabase_auth_admin;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role, supabase_auth_admin;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role, supabase_auth_admin;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT ALL ON ROUTINES TO postgres, anon, authenticated, service_role, supabase_auth_admin;

-- ============================================================================
-- 7. SEED DATA (DATA CONTOH NYATA BAR & ROASTERY KOPI RAHAYU)
-- ============================================================================
DO $$
DECLARE
    -- Categories Bar
    v_cat_bar_coffee UUID;
    v_cat_bar_noncoffee UUID;
    v_cat_bar_snack UUID;
    v_cat_bar_raw UUID;

    -- Categories Roastery
    v_cat_rst_roasted UUID;
    v_cat_rst_green UUID;
    v_cat_rst_pack UUID;

    -- Items Bar (Bahan Baku & Kemasan)
    v_bar_espresso_bean UUID;
    v_bar_susu_uht UUID;
    v_bar_gula_aren UUID;
    v_bar_matcha_powder UUID;
    v_bar_cup_16oz UUID;

    -- Items Bar (Menu Jual)
    v_menu_kopisusu UUID;
    v_menu_americano UUID;
    v_menu_matcha UUID;
    v_menu_croissant UUID;

    -- Items Roastery
    v_rst_green_arjuno UUID;
    v_rst_green_gayo UUID;
    v_rst_roasted_arjuno UUID;
    v_rst_roasted_gayo UUID;
    v_rst_roasted_houseblend UUID;
    v_rst_pouch_200 UUID;
    v_rst_pouch_500 UUID;
    v_rst_pouch_1000 UUID;
    v_rst_kemasan_polos UUID;
BEGIN
    -- 7.1 Insert Categories BAR
    INSERT INTO public.categories (area, name, description)
    VALUES ('bar', 'Signature Coffee', 'Minuman kopi susu & espresso based')
    ON CONFLICT (area, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_cat_bar_coffee;

    INSERT INTO public.categories (area, name, description)
    VALUES ('bar', 'Non Coffee', 'Matcha, Chocolate, dan minuman segar non-kopi')
    ON CONFLICT (area, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_cat_bar_noncoffee;

    INSERT INTO public.categories (area, name, description)
    VALUES ('bar', 'Pastry & Snack', 'Makanan pendamping kopi siap saji')
    ON CONFLICT (area, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_cat_bar_snack;

    INSERT INTO public.categories (area, name, description)
    VALUES ('bar', 'Bahan Baku & Cup Bar', 'Bahan baku pembuatan minuman dan kemasan cup')
    ON CONFLICT (area, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_cat_bar_raw;

    -- 7.2 Insert Categories ROASTERY
    INSERT INTO public.categories (area, name, description)
    VALUES ('roastery', 'Roasted Bean & Bubuk', 'Biji kopi sangrai single origin & house blend')
    ON CONFLICT (area, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_cat_rst_roasted;

    INSERT INTO public.categories (area, name, description)
    VALUES ('roastery', 'Green Bean (Mentah)', 'Biji kopi mentah siap sangrai')
    ON CONFLICT (area, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_cat_rst_green;

    INSERT INTO public.categories (area, name, description)
    VALUES ('roastery', 'Kemasan & Pouch Roastery', 'Standing pouch valve, flat bottom, dan kemasan polos')
    ON CONFLICT (area, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO v_cat_rst_pack;

    -- 7.3 Insert Bahan Baku BAR (Data Contoh / Sample Dummy)
    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'bar', 'raw_material', 'BAR-RAW-ESP', '899100100001', 'Sample Espresso Blend (Bar)',
        v_cat_bar_raw, 'gram', 150, 0, 5000, 1000, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_bar_espresso_bean;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'bar', 'raw_material', 'BAR-RAW-UHT', '899100100002', 'Susu Cair Full Cream (Sample)',
        v_cat_bar_raw, 'ml', 20, 0, 15000, 3000, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_bar_susu_uht;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'bar', 'raw_material', 'BAR-RAW-SYR', '899100100003', 'Sirup Pandan Nusantara (Sample)',
        v_cat_bar_raw, 'ml', 40, 0, 4000, 800, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_bar_gula_aren;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'bar', 'raw_material', 'BAR-RAW-THK', '899100100004', 'Bubuk Teh Tarik (Sample)',
        v_cat_bar_raw, 'gram', 250, 0, 1500, 300, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_bar_matcha_powder;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'bar', 'raw_material', 'BAR-RAW-CUP16', '899100100005', 'Cup 14oz + Tutup + Sedotan',
        v_cat_bar_raw, 'pcs', 1000, 0, 350, 50, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_bar_cup_16oz;

    -- 7.4 Insert Menu Penjualan BAR (Contoh Dummy — Silakan Ubah via Menu Admin)
    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'bar', 'menu_product', 'BAR-MNU-001', '899100200001', 'Es Kopi Susu Pandan',
        v_cat_bar_coffee, 'pcs', 0, 19000, 0, 0, FALSE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET sell_price = EXCLUDED.sell_price
    RETURNING id INTO v_menu_kopisusu;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'bar', 'menu_product', 'BAR-MNU-002', '899100200002', 'Es Kopi Hitam Klasik',
        v_cat_bar_coffee, 'pcs', 0, 14000, 0, 0, FALSE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET sell_price = EXCLUDED.sell_price
    RETURNING id INTO v_menu_americano;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'bar', 'menu_product', 'BAR-MNU-003', '899100200003', 'Es Teh Tarik Nusantara',
        v_cat_bar_noncoffee, 'pcs', 0, 16000, 0, 0, FALSE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET sell_price = EXCLUDED.sell_price
    RETURNING id INTO v_menu_matcha;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'bar', 'menu_product', 'BAR-MNU-004', '899100200004', 'Pisang Goreng Crispy',
        v_cat_bar_snack, 'pcs', 8000, 14000, 25, 5, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET sell_price = EXCLUDED.sell_price
    RETURNING id INTO v_menu_croissant;

    -- 7.5 Insert Contoh Resep / BOM untuk Menu BAR
    INSERT INTO public.item_recipes (parent_item_id, ingredient_item_id, qty_needed)
    VALUES
        (v_menu_kopisusu, v_bar_espresso_bean, 18),
        (v_menu_kopisusu, v_bar_susu_uht, 150),
        (v_menu_kopisusu, v_bar_gula_aren, 20),
        (v_menu_kopisusu, v_bar_cup_16oz, 1)
    ON CONFLICT (parent_item_id, ingredient_item_id) DO UPDATE SET qty_needed = EXCLUDED.qty_needed;

    INSERT INTO public.item_recipes (parent_item_id, ingredient_item_id, qty_needed)
    VALUES
        (v_menu_americano, v_bar_espresso_bean, 18),
        (v_menu_americano, v_bar_cup_16oz, 1)
    ON CONFLICT (parent_item_id, ingredient_item_id) DO UPDATE SET qty_needed = EXCLUDED.qty_needed;

    INSERT INTO public.item_recipes (parent_item_id, ingredient_item_id, qty_needed)
    VALUES
        (v_menu_matcha, v_bar_matcha_powder, 15),
        (v_menu_matcha, v_bar_susu_uht, 150),
        (v_menu_matcha, v_bar_gula_aren, 15),
        (v_menu_matcha, v_bar_cup_16oz, 1)
    ON CONFLICT (parent_item_id, ingredient_item_id) DO UPDATE SET qty_needed = EXCLUDED.qty_needed;

    -- 7.6 Insert Item ROASTERY (Contoh Dummy — Silakan Ubah Harga & Origin Sesuai Roastery Anda)
    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'raw_material', 'RST-GRN-001', '899200100001', 'Green Bean Arabika Nusantara (Sample)',
        v_cat_rst_green, 'gram', 100, 0, 40000, 10000, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_rst_green_arjuno;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'raw_material', 'RST-GRN-002', '899200100002', 'Green Bean Robusta Pegunungan (Sample)',
        v_cat_rst_green, 'gram', 70, 0, 30000, 10000, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_rst_green_gayo;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'both', 'RST-RST-001', '899200200001', 'Roasted Bean Single Origin Flores (Sample)',
        v_cat_rst_roasted, 'gram', 140, 280, 15000, 3000, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_rst_roasted_arjuno;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'both', 'RST-RST-002', '899200200002', 'Roasted Bean Robusta Klasik (Sample)',
        v_cat_rst_roasted, 'gram', 95, 160, 12000, 2500, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_rst_roasted_gayo;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'both', 'RST-RST-003', '899200200003', 'Roasted Bean House Blend Nusantara (Sample)',
        v_cat_rst_roasted, 'gram', 115, 220, 20000, 5000, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_rst_roasted_houseblend;

    -- Kemasan Roastery (Sample)
    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'raw_material', 'RST-PCK-200', '899200300001', 'Pouch Kopi 200gr + Valve',
        v_cat_rst_pack, 'pcs', 3000, 0, 150, 30, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_rst_pouch_200;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'raw_material', 'RST-PCK-500', '899200300002', 'Pouch Kopi 500gr + Valve',
        v_cat_rst_pack, 'pcs', 4500, 0, 120, 25, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_rst_pouch_500;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'raw_material', 'RST-PCK-1000', '899200300003', 'Pouch Kopi 1000gr (1kg) + Valve',
        v_cat_rst_pack, 'pcs', 6000, 0, 100, 20, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_rst_pouch_1000;

    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'raw_material', 'RST-PCK-PLS', '899200300004', 'Kemasan Polos Flat Bottom (Grosir)',
        v_cat_rst_pack, 'pcs', 2000, 0, 200, 40, TRUE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_rst_kemasan_polos;

    -- Item Jasa Roasting Kopi (Sample Per Batch)
    INSERT INTO public.items (
        area, item_type, sku, barcode, name, category_id, base_unit,
        buy_price, sell_price, stock_qty, min_stock_alert, track_stock, is_active
    ) VALUES (
        'roastery', 'menu_product', 'RST-JASA-001', '899200900001', 'Jasa Roasting Kopi (Per Batch)',
        v_cat_rst_roasted, 'pcs', 10000, 50000, 0, 0, FALSE, TRUE
    ) ON CONFLICT (sku) DO UPDATE SET
        sell_price = EXCLUDED.sell_price,
        buy_price = EXCLUDED.buy_price;

    -- 7.7 Contoh Varian Biji (Bar) & Multi-Satuan (Roastery)
    INSERT INTO public.item_units (item_id, unit_name, conversion_factor, sell_price)
    VALUES
        (v_menu_americano, 'House Bean', 1, 14000),
        (v_menu_americano, '100% Arabika Bean', 1, 18000),
        (v_menu_kopisusu, 'House Bean', 1, 19000),
        (v_menu_kopisusu, '100% Arabika Bean', 1, 22000),
        (v_rst_roasted_arjuno, '200gr', 200, 60000),
        (v_rst_roasted_arjuno, '500gr', 500, 140000),
        (v_rst_roasted_arjuno, '1000gr', 1000, 260000),
        (v_rst_roasted_gayo, '200gr', 200, 38000),
        (v_rst_roasted_gayo, '500gr', 500, 82000),
        (v_rst_roasted_gayo, '1000gr', 1000, 155000),
        (v_rst_roasted_houseblend, '200gr', 200, 48000),
        (v_rst_roasted_houseblend, '500gr', 500, 110000),
        (v_rst_roasted_houseblend, '1000gr', 1000, 210000)
    ON CONFLICT (item_id, unit_name) DO UPDATE SET
        conversion_factor = EXCLUDED.conversion_factor,
        sell_price = EXCLUDED.sell_price;

    -- 7.8 Contoh Harga Grosir Bertingkat (item_price_tiers)
    INSERT INTO public.item_price_tiers (item_id, min_qty, price_per_unit)
    VALUES
        (v_rst_roasted_arjuno, 5, 245000),
        (v_rst_roasted_arjuno, 10, 230000),
        (v_rst_roasted_gayo, 5, 145000),
        (v_rst_roasted_gayo, 10, 135000),
        (v_rst_roasted_houseblend, 5, 195000),
        (v_rst_roasted_houseblend, 10, 180000)
    ON CONFLICT (item_id, min_qty) DO UPDATE SET
        price_per_unit = EXCLUDED.price_per_unit;
END $$;

-- ============================================================================
-- 8. USER ACTIVITY LOGS & AUDIT TRAIL (TRACKING LOGIN, IP, DEVICE, & OPERASIONAL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    user_email TEXT,
    user_name TEXT NOT NULL DEFAULT 'Staff Kopi Rahayu',
    user_role TEXT NOT NULL DEFAULT 'kasir',
    area TEXT NOT NULL DEFAULT 'system', -- 'bar', 'roastery', 'all', 'system'
    action_type TEXT NOT NULL,           -- 'AUTH_LOGIN', 'AUTH_LOGOUT', 'AUTH_LOGIN_FAILED', 'POS_CHECKOUT', 'ITEM_CREATE', dll.
    action_label TEXT NOT NULL,          -- Ringkasan aktivitas yang mudah dibaca
    entity_type TEXT,                    -- 'auth', 'transaction', 'item', 'category', 'recipe', 'stock', 'roasting', 'transfer'
    entity_id TEXT,                      -- ID atau Nomor Struk / Batch
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    device_info TEXT,                    -- Misal: 'Desktop • macOS • Chrome' atau 'Smartphone • Android • Chrome'
    user_agent TEXT,
    status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failed', 'warning')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.user_activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user ON public.user_activity_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_action ON public.user_activity_logs(action_type);
CREATE INDEX IF NOT EXISTS idx_activity_logs_area ON public.user_activity_logs(area);

ALTER TABLE public.user_activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Activity logs readable by authenticated" ON public.user_activity_logs;
CREATE POLICY "Activity logs readable by authenticated"
    ON public.user_activity_logs FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Activity logs insertable by all" ON public.user_activity_logs;
CREATE POLICY "Activity logs insertable by all"
    ON public.user_activity_logs FOR INSERT
    TO authenticated, anon
    WITH CHECK (true);

GRANT ALL ON TABLE public.user_activity_logs TO postgres, anon, authenticated, service_role, supabase_auth_admin;

-- ============================================================================
-- 9. CASHIER SHIFTS (CHECK-IN KASIR + VERIFIKASI WAJAH + KAS STARTING + SETTLEMENT CLOSING)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cashier_shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    area public.business_area NOT NULL DEFAULT 'bar',
    cashier_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    cashier_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    starting_cash NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (starting_cash >= 0),
    checkin_face_photo TEXT,              -- Base64 JPEG snapshot wajah kasir saat Check-In
    checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    closed_by_name TEXT,
    closing_face_photo TEXT,              -- Base64 JPEG snapshot wajah saat Settlement Closing (opsional)
    total_bills INT NOT NULL DEFAULT 0,
    total_items INT NOT NULL DEFAULT 0,
    total_cash NUMERIC(14, 2) NOT NULL DEFAULT 0,
    total_transfer NUMERIC(14, 2) NOT NULL DEFAULT 0,
    total_qris NUMERIC(14, 2) NOT NULL DEFAULT 0,
    total_omzet NUMERIC(14, 2) NOT NULL DEFAULT 0,
    expected_drawer_cash NUMERIC(14, 2) NOT NULL DEFAULT 0, -- starting_cash + total_cash
    actual_drawer_cash NUMERIC(14, 2) NOT NULL DEFAULT 0,
    cash_variance NUMERIC(14, 2) NOT NULL DEFAULT 0,        -- actual_drawer_cash - expected_drawer_cash
    closing_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cashier_shifts_status ON public.cashier_shifts(status, checked_in_at DESC);
CREATE INDEX IF NOT EXISTS idx_cashier_shifts_area ON public.cashier_shifts(area, status);

ALTER TABLE public.cashier_shifts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cashier shifts readable by authenticated" ON public.cashier_shifts;
CREATE POLICY "Cashier shifts readable by authenticated"
    ON public.cashier_shifts FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Cashier shifts writable by authenticated" ON public.cashier_shifts;
CREATE POLICY "Cashier shifts writable by authenticated"
    ON public.cashier_shifts FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

GRANT ALL ON TABLE public.cashier_shifts TO postgres, anon, authenticated, service_role, supabase_auth_admin;

-- ============================================================================
-- 10. EXPENSES (Pengeluaran & Pembukuan Sederhana Admin — Mapped to COA)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    area TEXT NOT NULL DEFAULT 'general' CHECK (area IN ('bar', 'roastery', 'general')),
    expense_group TEXT NOT NULL DEFAULT 'opex' CHECK (expense_group IN ('opex', 'cogs_purchase', 'asset_prive')),
    category_key TEXT NOT NULL,
    category_label TEXT NOT NULL,
    coa_code TEXT NOT NULL,
    payment_account TEXT NOT NULL,
    payment_account_label TEXT NOT NULL,
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    description TEXT NOT NULL,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_by_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_date ON public.expenses(expense_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_group_area ON public.expenses(expense_group, area);
CREATE INDEX IF NOT EXISTS idx_expenses_payment_account ON public.expenses(payment_account);

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Expenses readable by authenticated" ON public.expenses;
CREATE POLICY "Expenses readable by authenticated"
    ON public.expenses FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Expenses writable by authenticated" ON public.expenses;
CREATE POLICY "Expenses writable by authenticated"
    ON public.expenses FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

GRANT ALL ON TABLE public.expenses TO postgres, anon, authenticated, service_role, supabase_auth_admin;

