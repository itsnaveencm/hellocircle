-- Hello Circle Ephemeral Social Platform Schema
-- Stores ONLY minimal account identity, 18+ verification, policy consent, and ban state.
-- Zero chat logs, IP logs, device history, or room history tables exist.

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  age_verified BOOLEAN NOT NULL DEFAULT FALSE,
  policy_accepted_at TIMESTAMPTZ,
  is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Users can read their own profile row
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  USING (auth.uid() = id);

-- Users can insert their own profile row
DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles
  FOR INSERT
  WITH CHECK (auth.uid() = id);

-- Users can update their own profile row
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Admin (cmnaveeen@gmail.com) can read all profiles
DROP POLICY IF EXISTS "profiles_admin_select_all" ON public.profiles;
CREATE POLICY "profiles_admin_select_all"
  ON public.profiles
  FOR SELECT
  USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'cmnaveeen@gmail.com');

-- Admin (cmnaveeen@gmail.com) can update profiles (e.g. is_banned)
DROP POLICY IF EXISTS "profiles_admin_update_all" ON public.profiles;
CREATE POLICY "profiles_admin_update_all"
  ON public.profiles
  FOR UPDATE
  USING (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'cmnaveeen@gmail.com')
  WITH CHECK (LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'cmnaveeen@gmail.com');
