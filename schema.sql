-- Hello Circle: account identity and safety preferences only.
-- No guest, chat, call, game, or room records are stored here.
BEGIN;

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  age_verified BOOLEAN NOT NULL DEFAULT FALSE,
  policy_accepted_at TIMESTAMPTZ,
  is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade the existing profiles table without replacing account data.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS age_verified BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS policy_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_banned BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
UPDATE public.profiles SET age_verified = FALSE WHERE age_verified IS NULL;
UPDATE public.profiles SET is_banned = FALSE WHERE is_banned IS NULL;
UPDATE public.profiles SET created_at = NOW() WHERE created_at IS NULL;
ALTER TABLE public.profiles
  ALTER COLUMN age_verified SET DEFAULT FALSE,
  ALTER COLUMN age_verified SET NOT NULL,
  ALTER COLUMN is_banned SET DEFAULT FALSE,
  ALTER COLUMN is_banned SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL;

-- Create profiles from the trusted authentication record, not client input.
CREATE OR REPLACE FUNCTION public.handle_hello_circle_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NOT NULL AND pg_catalog.btrim(NEW.email) <> '' THEN
    INSERT INTO public.profiles (id, email)
    VALUES (NEW.id, pg_catalog.lower(pg_catalog.btrim(NEW.email)))
    ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_hello_circle_auth_user() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_hello_circle_auth_user();
DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email)
  EXECUTE FUNCTION public.handle_hello_circle_auth_user();

-- Backfill existing Google/email accounts without resetting age, consent or bans.
INSERT INTO public.profiles (id, email)
SELECT id, pg_catalog.lower(pg_catalog.btrim(email))
FROM auth.users
WHERE email IS NOT NULL AND pg_catalog.btrim(email) <> ''
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;

-- Check the administrator against the verified authentication identity.
CREATE OR REPLACE FUNCTION public.is_hello_circle_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = auth.uid()
      AND pg_catalog.lower(email) = 'cmnaveeen@gmail.com'
      AND email_confirmed_at IS NOT NULL
  );
$$;
REVOKE ALL ON FUNCTION public.is_hello_circle_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_hello_circle_admin() TO authenticated, service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT UPDATE (policy_accepted_at, age_verified, is_banned) ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO service_role;

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS "profiles_admin_select_all" ON public.profiles;
CREATE POLICY "profiles_admin_select_all" ON public.profiles
  FOR SELECT TO authenticated USING ((SELECT public.is_hello_circle_admin()));
DROP POLICY IF EXISTS "profiles_admin_update_all" ON public.profiles;
CREATE POLICY "profiles_admin_update_all" ON public.profiles
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_hello_circle_admin()))
  WITH CHECK ((SELECT public.is_hello_circle_admin()));

-- RLS protects rows; this trigger protects sensitive account flags.
-- Ordinary users can update their own policy acceptance only.
-- The trusted backend and confirmed administrator can update age and ban flags.
CREATE OR REPLACE FUNCTION public.protect_hello_circle_profile_flags()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND NOT public.is_hello_circle_admin()
     AND (NEW.age_verified IS DISTINCT FROM OLD.age_verified
          OR NEW.is_banned IS DISTINCT FROM OLD.is_banned) THEN
    RAISE EXCEPTION 'Account flags can only be changed by authorized operations.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS protect_hello_circle_profile_flags ON public.profiles;
CREATE TRIGGER protect_hello_circle_profile_flags
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_hello_circle_profile_flags();

COMMIT;
