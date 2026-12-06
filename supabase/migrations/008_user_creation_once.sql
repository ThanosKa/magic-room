-- Migration: One way to create a User, and the welcome email at most once
-- Description: Creating a User is one SQL call that inserts the row with the Free
-- sign-up credit, or does nothing when a row for that Clerk id already exists, so
-- the Clerk webhook and the fallback can race and still make one row. The welcome
-- email is claimed on the row before it is sent, so it goes out at most once.
-- Additive: the release before this one keeps working (it never reads the new
-- column and never calls the new functions).
--
-- Existing rows keep welcome_email_sent_at NULL. The code claims the email only
-- right after its own call created the row, so a NULL on an older row is never
-- read as "send it now". Do not backfill or send to older rows.

ALTER TABLE users ADD COLUMN IF NOT EXISTS welcome_email_sent_at TIMESTAMPTZ;

-- Returns the new row when this call created it, and no row (nothing changed) when
-- a row for this Clerk id already exists. The creator gets its row from this one
-- call, so no later read can fail between creating the row and claiming its email.
CREATE OR REPLACE FUNCTION create_user_if_absent(
  p_clerk_user_id TEXT,
  p_email TEXT,
  p_name TEXT,
  p_profile_image_url TEXT,
  p_credits INTEGER
)
RETURNS SETOF users
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO users (clerk_user_id, email, name, profile_image_url, credits)
  VALUES (p_clerk_user_id, p_email, p_name, p_profile_image_url, p_credits)
  ON CONFLICT (clerk_user_id) DO NOTHING
  RETURNING *;
$$;

-- Returns TRUE for exactly one caller per User: the first to mark the welcome
-- email as sent. Every later call returns FALSE and changes nothing.
CREATE OR REPLACE FUNCTION claim_welcome_email(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE users SET welcome_email_sent_at = NOW()
  WHERE id = p_user_id AND welcome_email_sent_at IS NULL;

  RETURN FOUND;
END;
$$;

-- These functions write users rows with their owner's rights, so only the server
-- may call them.
REVOKE ALL ON FUNCTION create_user_if_absent(TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION claim_welcome_email(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION create_user_if_absent(TEXT, TEXT, TEXT, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION claim_welcome_email(UUID) TO service_role;
