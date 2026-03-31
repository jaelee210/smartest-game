-- Best Guess / Wager Wars Atomic RPC Functions
-- Apply this in your Supabase SQL editor (Dashboard → SQL Editor → New Query)
-- These prevent race conditions when multiple players submit guesses or tap Ready simultaneously.

-- ─────────────────────────────────────────────
-- 1. Submit a guess (atomic JSONB key merge)
--    Each player writes only their own key, so no row lock is needed —
--    the UPDATE itself is atomic and will never drop another player's guess.
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION ww_submit_guess(
  p_game_id   uuid,
  p_player_id text,
  p_guess     integer
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE games
  SET ww_guesses = COALESCE(ww_guesses, '{}'::jsonb)
                   || jsonb_build_object(p_player_id, p_guess)
  WHERE id = p_game_id;
END;
$$;

-- ─────────────────────────────────────────────
-- 2. Mark a player ready (atomic array append, idempotent)
--    Uses FOR UPDATE to serialize concurrent taps so no player is dropped.
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION ww_mark_ready(
  p_game_id   uuid,
  p_player_id text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_ready jsonb;
BEGIN
  -- Lock the row so two simultaneous taps don't both read the old array
  SELECT ww_ready INTO v_ready FROM games WHERE id = p_game_id FOR UPDATE;

  -- Idempotent: skip if already in the array
  IF v_ready @> jsonb_build_array(p_player_id) THEN
    RETURN;
  END IF;

  UPDATE games
  SET ww_ready = COALESCE(v_ready, '[]'::jsonb) || jsonb_build_array(p_player_id)
  WHERE id = p_game_id;
END;
$$;
