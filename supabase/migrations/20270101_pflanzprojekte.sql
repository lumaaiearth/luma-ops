-- Pflanzplan: Projekte des Pflanzplaners (Seite /pflanzplan).
-- Ein Projekt ist die Projektdatei des Planers als JSON (Beete, Arten, Mengen,
-- Festpunkte). Der Lageplan liegt getrennt in plan_bild, damit nicht bei jeder
-- Mengenänderung das ganze Bild neu geschrieben wird.
-- Nur ergänzend: keine bestehende Tabelle wird verändert.
-- Rücknahme: supabase/migrations/down/20270101_pflanzprojekte.down.sql

CREATE TABLE IF NOT EXISTS public.pflanzprojekte (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kuerzel     text NOT NULL,
  name        text NOT NULL DEFAULT '',
  stand       text NOT NULL DEFAULT '',
  daten       jsonb NOT NULL,
  plan_bild   text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.pflanzprojekte ENABLE ROW LEVEL SECURITY;

-- Lagepläne und Mengen sind Interna: nur das Team, keine Kunden, keine Gäste.
DROP POLICY IF EXISTS pflanzprojekte_intern ON public.pflanzprojekte;
CREATE POLICY pflanzprojekte_intern ON public.pflanzprojekte
  FOR ALL TO authenticated USING (public.is_internal()) WITH CHECK (public.is_internal());

CREATE INDEX IF NOT EXISTS pflanzprojekte_updated_idx ON public.pflanzprojekte (updated_at DESC);
