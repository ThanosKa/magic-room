-- Migration: Charge and Refund keyed by the Design id
-- Description: Records the Design id on the `usage` row of a Charge, and makes the
-- Refund one transaction: the Credits come back and the `refund` row is written,
-- or neither happens. A Refund is accepted only when it matches a Charge for the
-- same Design, User and amount, and at most once per Design.
-- Additive: deduct_credits, add_credits, deduct_credits_with_usage and
-- grant_purchase_credits stay, so the release before this one keeps working.
-- Run this BEFORE deploying the code that calls charge_design and refund_design.
--
-- If an index below fails, a Design id is already recorded twice for one type.
-- Find those rows with:
--   SELECT type, design_id, COUNT(*) FROM transactions
--   WHERE design_id IS NOT NULL GROUP BY type, design_id HAVING COUNT(*) > 1;

-- The Design a `usage` or `refund` row belongs to. Rows written before this
-- migration keep NULL here; their old Refunds still carry it in metadata.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS design_id TEXT;

-- One Charge per Design.
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_usage_design_unique
ON transactions (design_id)
WHERE type = 'usage';

-- One Refund per Design.
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_refund_design_unique
ON transactions (design_id)
WHERE type = 'refund';

-- Returns TRUE when the amount was taken and the usage row written, FALSE (and
-- nothing changed) when the balance is too low or the user does not exist.
-- A second Charge for the same Design raises a unique violation and changes nothing.
CREATE OR REPLACE FUNCTION charge_design(p_user_id UUID, p_amount INTEGER, p_design_id TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE users SET credits = credits - p_amount
  WHERE id = p_user_id AND credits >= p_amount;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  INSERT INTO transactions (user_id, type, amount, design_id)
  VALUES (p_user_id, 'usage', p_amount, p_design_id);

  RETURN TRUE;
END;
$$;

-- Returns TRUE when the Credits came back and the refund row was written. Returns
-- FALSE (and nothing changed) when no Charge for this Design, User and amount
-- exists, or when this Design was already refunded.
CREATE OR REPLACE FUNCTION refund_design(p_user_id UUID, p_amount INTEGER, p_design_id TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transaction_id UUID;
BEGIN
  PERFORM 1 FROM transactions
  WHERE type = 'usage'
    AND design_id = p_design_id
    AND user_id = p_user_id
    AND amount = p_amount;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  INSERT INTO transactions (user_id, type, amount, design_id)
  VALUES (p_user_id, 'refund', p_amount, p_design_id)
  ON CONFLICT (design_id) WHERE type = 'refund' DO NOTHING
  RETURNING id INTO v_transaction_id;

  IF v_transaction_id IS NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE users SET credits = credits + p_amount WHERE id = p_user_id;

  RETURN TRUE;
END;
$$;

-- These functions change balances and run with their owner's rights, so only the
-- server may call them. Postgres lets everyone execute a new function by default,
-- and the anon key can reach public functions through the Data API.
REVOKE ALL ON FUNCTION charge_design(UUID, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION refund_design(UUID, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION charge_design(UUID, INTEGER, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION refund_design(UUID, INTEGER, TEXT) TO service_role;
