-- Odd One Out: add oddoneout_state JSONB column to games table
-- Run this in your Supabase Dashboard → SQL Editor → New Query

ALTER TABLE games
  ADD COLUMN IF NOT EXISTS oddoneout_state jsonb;

-- Optional: RPC helper for atomic spy_id reveal guard
-- Not strictly needed (host sets state atomically in startGame),
-- but included for future use if race conditions arise.

-- Atomic vote submission for Odd One Out
-- Merges a single player's vote into oddoneout_state.votes without
-- overwriting other players' votes.
CREATE OR REPLACE FUNCTION ooo_submit_vote(
  p_game_id   uuid,
  p_player_id text,
  p_vote      text   -- 'guilty' or 'innocent'
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE games
  SET oddoneout_state = jsonb_set(
    COALESCE(oddoneout_state, '{}'::jsonb),
    ARRAY['votes', p_player_id],
    to_jsonb(p_vote)
  )
  WHERE id = p_game_id;
END;
$$;

-- Atomic ready-player append for location reveal phase
CREATE OR REPLACE FUNCTION ooo_mark_ready(
  p_game_id   uuid,
  p_player_id text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_ready jsonb;
BEGIN
  SELECT oddoneout_state->'ready_players' INTO v_ready
  FROM games WHERE id = p_game_id FOR UPDATE;

  IF v_ready @> jsonb_build_array(p_player_id) THEN
    RETURN; -- already marked ready, idempotent
  END IF;

  UPDATE games
  SET oddoneout_state = jsonb_set(
    COALESCE(oddoneout_state, '{}'::jsonb),
    '{ready_players}',
    COALESCE(v_ready, '[]'::jsonb) || jsonb_build_array(p_player_id)
  )
  WHERE id = p_game_id;
END;
$$;
