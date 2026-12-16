-- ============================================================================
-- MIGRATION: TABEL PENGELUARAN & PEMBUKUAN SEDERHANA (public.expenses)
-- Jalankan di Supabase SQL Editor untuk mengaktifkan menu Admin: Pengeluaran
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
