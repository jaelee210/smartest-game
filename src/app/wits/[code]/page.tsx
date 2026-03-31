"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Game, Player, WWQuestion } from "@/lib/types";

const PHASE_TIMES = { guess: 30, bet: 30, reveal: 60 };
const TOTAL_ROUNDS = 7;
const STARTING_CHIPS = 10;

// Symmetric payout zones: center=2x, stepping out to 5x at edges
const PAYOUT_PATTERNS: Record<number, number[]> = {
  1: [2],
  2: [3, 3],
  3: [4, 2, 4],
  4: [4, 3, 3, 4],
  5: [5, 4, 2, 4, 5],
  6: [5, 4, 3, 3, 4, 5],
  7: [5, 4, 3, 2, 3, 4, 5],
};

function getMultiplier(index: number, total: number): number {
  if (total <= 7) {
    return PAYOUT_PATTERNS[total]?.[index] ?? 2;
  }
  const distFromEdge = Math.min(index, total - 1 - index);
  if (distFromEdge === 0) return 5;
  if (distFromEdge === 1) return 4;
  if (distFromEdge === 2) return 3;
  return 2;
}

function getMultiplierColor(mult: number): string {
  if (mult <= 2) return "text-[#10B981]";
  if (mult <= 4) return "text-[#F59E0B]";
  return "text-[#F43F5E]";
}

function getMultiplierBg(mult: number): string {
  if (mult <= 2) return "bg-[#10B981]/10 border-[#10B981]/20";
  if (mult <= 4) return "bg-[#F59E0B]/10 border-[#F59E0B]/20";
  return "bg-[#F43F5E]/10 border-[#F43F5E]/20";
}

interface GuessCard {
  val: number;
  players: { pid: string; player: Player | undefined }[];
}

function groupGuesses(guesses: Record<string, number>, allPlayers: Player[]): GuessCard[] {
  const map = new Map<number, { pid: string; player: Player | undefined }[]>();
  for (const [pid, val] of Object.entries(guesses)) {
    if (!map.has(val)) map.set(val, []);
    map.get(val)!.push({ pid, player: allPlayers.find((p) => p.id === pid) });
  }
  return [...map.entries()]
    .map(([val, players]) => ({ val, players }))
    .sort((a, b) => b.val - a.val);
}

// Find the winning guess(es) — closest to the answer by absolute distance.
// Returns an array of winning values (can be multiple if tied distance).
function findWinningGuesses(answer: number, cards: GuessCard[]): number[] {
  if (cards.length === 0) return [];

  let minDist = Infinity;
  for (const c of cards) {
    const dist = Math.abs(c.val - answer);
    if (dist < minDist) minDist = dist;
  }

  return cards.filter((c) => Math.abs(c.val - answer) === minDist).map((c) => c.val);
}

function getChipPool(currentScore: number): number {
  return Math.max(2, currentScore + STARTING_CHIPS);
}

export default function WitsPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [isHost, setIsHost] = useState(false);

  const [round, setRound] = useState(1);
  const [phase, setPhase] = useState<"guess" | "bet" | "reveal">("guess");
  const [timeLeft, setTimeLeft] = useState(PHASE_TIMES.guess);
  const [question, setQuestion] = useState<WWQuestion | null>(null);

  const [typedGuess, setTypedGuess] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [guesses, setGuesses] = useState<Record<string, number>>({});

  // Bets are stored on each player's own row (ww_my_bets) to avoid race conditions
  const [myBets, setMyBets] = useState<Record<string, number>>({});

  const [revealedAnswer, setRevealedAnswer] = useState<number | null>(null);
  const [roundScores, setRoundScores] = useState<Record<string, number>>({});
  const [revealStep, setRevealStep] = useState(0);
  const [isReady, setIsReady] = useState(false);

  const advancingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const betLockRef = useRef(false);
  const advanceFnRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const timeLeftRef = useRef(PHASE_TIMES.guess);
  const scoredRoundRef = useRef(0); // Prevent double-scoring
  const stuckCountRef = useRef(0); // Only retry after multiple stuck polls
  const phaseRef = useRef<"guess" | "bet" | "reveal">("guess");
  const roundRef = useRef(1);
  const playerId = typeof window !== "undefined" ? localStorage.getItem("playerId") : null;

  // Keep refs in sync so poll/subscription closures always have latest values
  phaseRef.current = phase;
  roundRef.current = round;

  const me = players.find((p) => p.id === playerId);
  const myScore = me?.score || 0;
  const myChipPool = getChipPool(myScore);
  const chipsPlaced = Object.values(myBets).reduce((sum, n) => sum + n, 0);
  const chipsLeft = myChipPool - chipsPlaced;

  // Derive all bets from each player's own row (no race conditions)
  const bets: Record<string, Record<string, number>> = {};
  for (const p of players) {
    const pb = p.ww_my_bets;
    if (pb && Object.keys(pb).length > 0) bets[p.id] = pb;
  }

  // Lock to visual viewport
  useEffect(() => {
    function sync() {
      const vv = window.visualViewport;
      if (vv && containerRef.current) {
        containerRef.current.style.height = `${vv.height}px`;
        containerRef.current.style.top = `${vv.offsetTop}px`;
      }
    }
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener("resize", sync);
      vv.addEventListener("scroll", sync);
      sync();
    }
    const orig = { overflow: document.body.style.overflow, position: document.body.style.position, width: document.body.style.width };
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.width = "100%";
    return () => {
      if (vv) { vv.removeEventListener("resize", sync); vv.removeEventListener("scroll", sync); }
      document.body.style.overflow = orig.overflow;
      document.body.style.position = orig.position;
      document.body.style.width = orig.width;
    };
  }, []);

  // Load game
  useEffect(() => {
    async function load() {
      const { data: gameData } = await supabase.from("games").select().eq("code", code).single();
      if (!gameData || gameData.game_type !== "wits") { router.push("/"); return; }

      setGame(gameData);
      setRound(gameData.ww_round || 1);
      setPhase((gameData.ww_phase as "guess" | "bet" | "reveal") || "guess");
      setGuesses(gameData.ww_guesses || {});

      const qs = (gameData.ww_questions || []) as WWQuestion[];
      const currentQ = qs[(gameData.ww_round || 1) - 1];
      setQuestion(currentQ || null);

      if (gameData.ww_phase === "reveal") setRevealedAnswer(currentQ?.answer ?? null);

      const pid = localStorage.getItem("playerId");
      if (pid && gameData.ww_guesses && pid in gameData.ww_guesses) setSubmitted(true);

      const { data: playerData } = await supabase.from("players").select().eq("game_id", gameData.id);
      setPlayers(playerData || []);

      // Load my bets from my own player row
      const me = playerData?.find((p) => p.id === pid);
      if (me?.is_host) setIsHost(true);
      if (me?.ww_my_bets && Object.keys(me.ww_my_bets).length > 0) {
        setMyBets(me.ww_my_bets);
      }

      setTimeLeft(PHASE_TIMES[gameData.ww_phase as keyof typeof PHASE_TIMES] || 30);
      setLoading(false);
    }
    load();
  }, [code, router]);

  function applyPhaseChange(newPhase: "guess" | "bet" | "reveal", newRound: number, gameData: Game) {
    setPhase(newPhase);
    setRound(newRound);
    setTimeLeft(PHASE_TIMES[newPhase]);
    advancingRef.current = false;

    const qs = (gameData.ww_questions || []) as WWQuestion[];
    const q = qs[newRound - 1];
    setQuestion(q || null);

    // NOTE: Do NOT set revealStep here — the reveal effect owns it entirely
    if (newPhase === "guess") {
      setSubmitted(false); setTypedGuess(""); setMyBets({}); setRevealedAnswer(null);
      setRoundScores({}); setIsReady(false); setGuesses({});
    } else if (newPhase === "bet") {
      setMyBets({});
    } else if (newPhase === "reveal") {
      setRevealedAnswer(q?.answer ?? null);
      setIsReady(false);
    }

    const pid = localStorage.getItem("playerId");
    if (pid) {
      if (newPhase === "guess" && gameData.ww_guesses && pid in gameData.ww_guesses) setSubmitted(true);
    }
  }

  // Real-time
  useEffect(() => {
    if (!game) return;
    const channel = supabase.channel(`wits-game-${game.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `id=eq.${game.id}` },
        (payload) => {
          const updated = payload.new as Game;
          setGame(updated);
          setGuesses(updated.ww_guesses || {});

          if (updated.status === "finished") { router.push(`/results/${code}`); return; }

          const newPhase = (updated.ww_phase as "guess" | "bet" | "reveal") || "guess";
          const newRound = updated.ww_round || 1;
          if (newPhase !== phaseRef.current || newRound !== roundRef.current) {
            applyPhaseChange(newPhase, newRound, updated);
          }
        }
      ).subscribe();

    const playerChannel = supabase.channel(`wits-players-${game.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "players", filter: `game_id=eq.${game.id}` },
        (payload) => {
          setPlayers((prev) => prev.map((p) => p.id === payload.new.id ? (payload.new as Player) : p));
        }
      ).subscribe();

    const poll = setInterval(async () => {
      const { data: gd } = await supabase.from("games").select().eq("id", game.id).single();
      if (gd) {
        setGuesses(gd.ww_guesses || {});
        const newPhase = (gd.ww_phase as "guess" | "bet" | "reveal") || "guess";
        const newRound = gd.ww_round || 1;
        if (newPhase !== phaseRef.current || newRound !== roundRef.current) applyPhaseChange(newPhase, newRound, gd as Game);
        if (gd.status === "finished") router.push(`/results/${code}`);

        // Stuck advance retry: only after 3 consecutive polls of being stuck (6+ seconds)
        if (isHost && newPhase === phaseRef.current && newRound === roundRef.current && timeLeftRef.current <= 0) {
          stuckCountRef.current++;
          if (stuckCountRef.current >= 3) {
            stuckCountRef.current = 0;
            advancingRef.current = false;
            advanceFnRef.current?.();
          }
        } else {
          stuckCountRef.current = 0;
        }
      }
      const { data: pd } = await supabase.from("players").select().eq("game_id", game.id);
      if (pd) setPlayers(pd);
    }, 2000);

    return () => { supabase.removeChannel(channel); supabase.removeChannel(playerChannel); clearInterval(poll); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.id]);

  // Timer
  useEffect(() => {
    timeLeftRef.current = timeLeft;
    if (loading || timeLeft <= 0) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        const next = prev <= 1 ? 0 : prev - 1;
        timeLeftRef.current = next;
        if (next === 0) clearInterval(interval);
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [loading, timeLeft]);

  // Reveal step animation — this effect OWNS revealStep entirely
  // No other code should call setRevealStep
  useEffect(() => {
    if (phase !== "reveal") { setRevealStep(0); return; }
    setRevealStep(1);
    const interval = setInterval(() => {
      setRevealStep((prev) => {
        if (prev >= 4) { clearInterval(interval); return 4; }
        return prev + 1;
      });
    }, 2000);
    return () => clearInterval(interval);
  }, [phase]);

  // Advance phase
  const advancePhase = useCallback(async () => {
    if (!isHost || !game) return;
    if (advancingRef.current) return;
    advancingRef.current = true;

    try {
    if (phase === "guess") {
      setPhase("bet");
      setTimeLeft(PHASE_TIMES.bet);
      await supabase.from("games").update({ ww_phase: "bet" }).eq("id", game.id);
    } else if (phase === "bet") {
      setPhase("reveal");
      setTimeLeft(PHASE_TIMES.reveal);
      const qs2 = (game.ww_questions || []) as WWQuestion[];
      setRevealedAnswer(qs2[round - 1]?.answer ?? null);
      setIsReady(false);

      // Guard: only score each round once
      if (scoredRoundRef.current >= round) {
        await supabase.from("games").update({ ww_phase: "reveal", ww_ready: [] }).eq("id", game.id);
        return;
      }
      scoredRoundRef.current = round;

      const qs = (game.ww_questions || []) as WWQuestion[];
      const currentQ = qs[round - 1];
      if (currentQ) {
        const answer = currentQ.answer;
        const cards = groupGuesses(guesses, players);
        const winners = findWinningGuesses(answer, cards);

        // Get multiplier for each winning slot
        const winnerMults: Record<string, number> = {};
        for (const wVal of winners) {
          const wIdx = cards.findIndex((c) => c.val === wVal);
          winnerMults[String(wVal)] = wIdx >= 0 ? getMultiplier(wIdx, cards.length) : 2;
        }

        const winnerKeys = new Set(winners.map(String));
        const scores: Record<string, number> = {};

        // Calculate chip-based scoring
        for (const [pid, playerBets] of Object.entries(bets)) {
          let totalBet = 0;
          let winnings = 0;
          for (const [slotKey, chipCount] of Object.entries(playerBets)) {
            totalBet += chipCount;
            if (winnerKeys.has(slotKey)) {
              const mult = winnerMults[slotKey] || 2;
              winnings += chipCount * mult;
            }
          }
          const losses = totalBet - [...winnerKeys].reduce((s, k) => s + (playerBets[k] || 0), 0);
          scores[pid] = winnings - losses;
        }

        // Bonus: +3 if your guess was one of the winning values
        for (const [pid, guessVal] of Object.entries(guesses)) {
          if (winners.includes(guessVal)) {
            scores[pid] = (scores[pid] || 0) + 3;
          }
        }

        setRoundScores(scores);

        // Update player scores (floor at 0)
        for (const player of players) {
          const change = scores[player.id] || 0;
          if (change !== 0) {
            const newScore = Math.max(0, (player.score || 0) + change);
            await supabase.from("players")
              .update({ score: newScore })
              .eq("id", player.id);
          }
        }
      }

      await supabase.from("games").update({ ww_phase: "reveal", ww_ready: [] }).eq("id", game.id);
    } else if (phase === "reveal") {
      if (round < TOTAL_ROUNDS) {
        setPhase("guess");
        setRound(round + 1);
        setTimeLeft(PHASE_TIMES.guess);
        setSubmitted(false);
        setTypedGuess("");
        setMyBets({});
        setRevealedAnswer(null);
        setRoundScores({});
        setIsReady(false);
        const qs = (game.ww_questions || []) as WWQuestion[];
        setQuestion(qs[round] || null);
      }

      // Clear all players' bets for next round
      for (const player of players) {
        await supabase.from("players")
          .update({ ww_my_bets: {} })
          .eq("id", player.id);
      }

      if (round >= TOTAL_ROUNDS) {
        for (const player of players) {
          await supabase.from("players")
            .update({ finished_at: new Date().toISOString() })
            .eq("id", player.id);
        }
        await supabase.from("games").update({ status: "finished" }).eq("id", game.id);
        router.push(`/results/${code}`);
      } else {
        await supabase.from("games").update({
          ww_round: round + 1, ww_phase: "guess", ww_guesses: {}, ww_ready: [],
        }).eq("id", game.id);
      }
    }
    } catch (err) {
      console.error("advancePhase error:", err);
    } finally {
      advancingRef.current = false;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, game, phase, round, guesses, players, code, router]);

  // Keep advanceFnRef in sync so poll can call latest version
  advanceFnRef.current = advancePhase;

  // Timer auto-advance (for guess and bet phases only, reveal uses ready system)
  useEffect(() => {
    if (!loading && timeLeft === 0 && isHost) {
      if (phase === "guess" || phase === "bet") advancePhase();
      // Reveal: 60s timeout also auto-advances as safety
      if (phase === "reveal") advancePhase();
    }
  }, [timeLeft, loading, isHost, advancePhase, phase]);

  // Auto-advance when all players guessed
  useEffect(() => {
    if (phase === "guess" && players.length > 0 && isHost && !advancingRef.current) {
      if (players.every((p) => p.id in guesses)) advancePhase();
    }
  }, [phase, players, guesses, isHost, advancePhase]);

  // Auto-advance when all players are ready (reveal phase)
  useEffect(() => {
    if (phase === "reveal" && isHost && !advancingRef.current) {
      const ready = game?.ww_ready || [];
      if (players.length > 0 && players.every((p) => ready.includes(p.id))) {
        advancePhase();
      }
    }
  }, [phase, game?.ww_ready, players, isHost, advancePhase]);

  async function submitGuess() {
    if (!playerId || !game || submitted || !typedGuess) return;
    const num = parseInt(typedGuess, 10);
    if (isNaN(num)) return;
    setSubmitted(true);
    // Optimistic local update so the UI responds immediately
    setGuesses((prev) => ({ ...prev, [playerId]: num }));
    // Atomic RPC: merges only this player's key — no read-modify-write race
    await supabase.rpc("ww_submit_guess", {
      p_game_id: game.id,
      p_player_id: playerId,
      p_guess: num,
    });
  }

  // Chip betting: add 1 chip to a slot (writes to own player row — no race condition)
  async function addChip(slotKey: string) {
    if (!playerId || !game || phase !== "bet" || betLockRef.current) return;
    if (chipsLeft <= 0) return;
    betLockRef.current = true;

    const updated = { ...myBets, [slotKey]: (myBets[slotKey] || 0) + 1 };
    setMyBets(updated);
    await supabase.from("players").update({ ww_my_bets: updated }).eq("id", playerId);
    betLockRef.current = false;
  }

  // Chip betting: remove 1 chip from a slot
  async function removeChip(slotKey: string) {
    if (!playerId || !game || phase !== "bet" || betLockRef.current) return;
    const current = myBets[slotKey] || 0;
    if (current <= 0) return;
    betLockRef.current = true;

    const updated = { ...myBets };
    if (current === 1) delete updated[slotKey];
    else updated[slotKey] = current - 1;

    setMyBets(updated);
    await supabase.from("players").update({ ww_my_bets: updated }).eq("id", playerId);
    betLockRef.current = false;
  }

  // Ready for next round
  async function tapReady() {
    if (!playerId || !game || isReady) return;
    setIsReady(true);
    // Atomic RPC: locks the row and appends only if not already present —
    // prevents two simultaneous taps from each overwriting the other out of the array
    await supabase.rpc("ww_mark_ready", {
      p_game_id: game.id,
      p_player_id: playerId,
    });
  }

  // ── Bot logic (guess phase) ──────────────────────────────────────────────
  useEffect(() => {
    if (!isHost || !game || phase !== "guess" || !question) return;
    const bots = players.filter((p) => p.is_bot && !(p.id in guesses));
    if (!bots.length) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const bot of bots) {
      const t = setTimeout(async () => {
        if (cancelled || phaseRef.current !== "guess") return;
        const answer = question.answer;
        const variation = 0.3;
        const mult = 1 + (Math.random() * 2 * variation - variation);
        const guess = Math.round(answer * mult);
        await supabase.rpc("ww_submit_guess", {
          p_game_id: game.id,
          p_player_id: bot.id,
          p_guess: guess,
        });
      }, 3000 + Math.random() * 12000);
      timers.push(t);
    }
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, phase, round, game?.id]);

  // ── Bot logic (bet phase) ────────────────────────────────────────────────
  useEffect(() => {
    if (!isHost || !game || phase !== "bet") return;
    const bots = players.filter((p) => p.is_bot);
    if (!bots.length) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const bot of bots) {
      const t = setTimeout(async () => {
        if (cancelled || phaseRef.current !== "bet") return;
        const botScore = players.find((p) => p.id === bot.id)?.score || 0;
        const chipPool = Math.max(2, botScore + 10);
        const cards = groupGuesses(guesses, players);
        const botGuessVal = guesses[bot.id];
        const betMap: Record<string, number> = {};
        if (botGuessVal !== undefined && cards.length > 0) {
          const ownChips = Math.ceil(chipPool * 0.5);
          betMap[String(botGuessVal)] = ownChips;
          let remaining = chipPool - ownChips;
          const otherCards = cards.filter((c) => c.val !== botGuessVal);
          if (otherCards.length > 0 && remaining > 0) {
            const pick = otherCards[Math.floor(Math.random() * otherCards.length)];
            betMap[String(pick.val)] = remaining;
          }
        } else if (cards.length > 0) {
          const pick = cards[Math.floor(Math.random() * cards.length)];
          betMap[String(pick.val)] = chipPool;
        }
        if (Object.keys(betMap).length > 0) {
          await supabase.from("players").update({ ww_my_bets: betMap }).eq("id", bot.id);
        }
      }, 3000 + Math.random() * 10000);
      timers.push(t);
    }
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, phase, round, game?.id]);

  // ── Bot logic (reveal phase — mark ready) ───────────────────────────────
  useEffect(() => {
    if (!isHost || !game || phase !== "reveal") return;
    const readySet = new Set(game.ww_ready || []);
    const bots = players.filter((p) => p.is_bot && !readySet.has(p.id));
    if (!bots.length) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const bot of bots) {
      const t = setTimeout(async () => {
        if (cancelled || phaseRef.current !== "reveal") return;
        await supabase.rpc("ww_mark_ready", {
          p_game_id: game.id,
          p_player_id: bot.id,
        });
      }, 4000 + Math.random() * 8000);
      timers.push(t);
    }
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, phase, round, game?.id]);

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><div className="text-4xl">🎲</div></div>;
  }

  const cards = groupGuesses(guesses, players);
  const submittedCount = Object.keys(guesses).length;
  const betDoneCount = Object.values(bets).filter((pb) =>
    Object.values(pb).reduce((s, n) => s + n, 0) > 0
  ).length;

  // Find winning guesses for reveal (closest to answer)
  let winners: number[] = [];
  const winnerMults: Record<string, number> = {};
  if (phase === "reveal" && revealedAnswer !== null) {
    winners = findWinningGuesses(revealedAnswer, cards);
    for (const wVal of winners) {
      const wIdx = cards.findIndex((c) => c.val === wVal);
      winnerMults[String(wVal)] = wIdx >= 0 ? getMultiplier(wIdx, cards.length) : 2;
    }
  }

  const winnerKeys = new Set(winners.map(String));
  const readyPlayers = game?.ww_ready || [];
  const scoreboard = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));

  // Guess bonus recipients: anyone who guessed one of the winning values
  const guessBonusPlayers = winners.length > 0
    ? Object.entries(guesses).filter(([, val]) => winners.includes(val)).map(([pid]) => pid)
    : [];

  // Payout details for reveal step 3
  const payoutDetails = players.map((p) => {
    const pb = bets[p.id] || {};
    const totalBet = Object.values(pb).reduce((s, n) => s + n, 0);
    let winnings = 0;
    let winChipTotal = 0;
    for (const [slotKey, chipCount] of Object.entries(pb)) {
      if (winnerKeys.has(slotKey)) {
        const mult = winnerMults[slotKey] || 2;
        winnings += chipCount * mult;
        winChipTotal += chipCount;
      }
    }
    const losses = totalBet - winChipTotal;
    const bonus = guessBonusPlayers.includes(p.id) ? 3 : 0;
    const net = winnings - losses + bonus;
    return { player: p, totalBet, winChipTotal, winnings, losses, bonus, net };
  }).sort((a, b) => b.net - a.net);

  return (
    <div
      ref={containerRef}
      className="fixed inset-x-0 top-0 flex flex-col bg-[#0F0F23] overflow-hidden"
      style={{ height: "100dvh" }}
    >
      {/* Top bar */}
      <div className="shrink-0 px-4 pt-3 pb-2">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs text-[#A78BFA] font-bold">Round {round}/{TOTAL_ROUNDS}</span>
          <span className={`text-xs font-bold uppercase px-2 py-0.5 rounded-full ${
            phase === "guess" ? "bg-[#7C3AED]/20 text-[#A78BFA]" :
            phase === "bet" ? "bg-[#F59E0B]/20 text-[#F59E0B]" :
            "bg-[#10B981]/20 text-[#10B981]"
          }`}>
            {phase === "guess" ? "Guess" : phase === "bet" ? "Bet" : "Reveal"}
          </span>
          {phase !== "reveal" ? (
            <span className={`font-bold tabular-nums ${timeLeft <= 5 ? "text-[#F43F5E] animate-shake" : "text-white"}`}>
              {timeLeft}s
            </span>
          ) : (
            <span className="text-xs text-[#A78BFA]">
              {readyPlayers.length}/{players.length} ready
            </span>
          )}
        </div>

        {phase !== "reveal" && (
          <div className="w-full bg-[#1E1B4B] rounded-full h-1.5 overflow-hidden">
            <div
              className={`h-1.5 rounded-full transition-all duration-1000 ${
                timeLeft <= 5 ? "bg-[#F43F5E]" : phase === "bet" ? "bg-[#F59E0B]" : "bg-[#7C3AED]"
              }`}
              style={{ width: `${(timeLeft / PHASE_TIMES[phase]) * 100}%` }}
            />
          </div>
        )}

        <div className="flex gap-2 mt-2 overflow-x-auto pb-1">
          {scoreboard.map((p) => (
            <div key={p.id} className={`flex items-center gap-1 shrink-0 px-2 py-1 rounded-lg text-xs ${
              p.id === playerId ? "bg-[#7C3AED]/20 border border-[#7C3AED]/30" : "bg-[#1E1B4B]"
            }`}>
              <span>{p.emoji || "😎"}</span>
              <span className="text-[#A78BFA] truncate max-w-[60px]">{p.id === playerId ? "You" : p.name}</span>
              <span className="font-bold text-white">{p.score || 0}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col px-4 pb-3 min-h-0 overflow-y-auto">
        {/* === GUESS PHASE === */}
        {phase === "guess" && (
          <div className="flex-1 flex flex-col items-center justify-center">
            <p className="text-lg font-bold text-center text-white mb-1 px-2 animate-slide-up">
              {question?.text}
            </p>
            <p className="text-xs text-[#A78BFA] mb-4 capitalize">{question?.category?.replace("_", " ")}</p>

            {submitted ? (
              <div className="text-center animate-slide-up w-full max-w-xs">
                <p className="text-3xl font-black text-[#7C3AED] mb-2">{guesses[playerId!]?.toLocaleString()}</p>
                <p className="text-sm text-[#10B981] font-medium mb-4">Submitted!</p>

                <div className="space-y-1.5">
                  {players.map((p) => {
                    const hasGuessed = p.id in guesses;
                    return (
                      <div key={p.id} className={`flex items-center gap-2 rounded-lg px-3 py-2 border ${
                        hasGuessed ? "bg-[#10B981]/10 border-[#10B981]/20" : "bg-[#1E1B4B] border-[#7C3AED]/15"
                      }`}>
                        <span className="text-base">{p.emoji || "😎"}</span>
                        <span className="text-sm text-white flex-1">{p.id === playerId ? "You" : p.name}</span>
                        {hasGuessed ? (
                          <span className="text-xs text-[#10B981] font-bold">Done ✓</span>
                        ) : (
                          <span className="text-xs text-[#A78BFA]/60 animate-pulse-soft">Thinking...</span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs text-[#A78BFA] mt-3">{submittedCount}/{players.length} guessed</p>
              </div>
            ) : (
              <div className="w-full max-w-xs">
                <div className={`bg-[#1E1B4B] border-2 rounded-xl py-3 px-3 text-3xl text-center font-bold mb-3 min-h-[52px] transition-colors duration-200 ${
                  typedGuess ? "border-[#7C3AED] text-white" : "border-[#7C3AED]/30 text-[#A78BFA]/40"
                }`}>
                  {typedGuess || "?"}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                    <button key={n} type="button"
                      onClick={() => setTypedGuess((prev) => prev + n)}
                      className="bg-[#1E1B4B] active:bg-[#312E81] text-white font-bold text-xl rounded-xl h-12 transition-colors duration-150"
                    >{n}</button>
                  ))}
                  <button type="button" disabled={!typedGuess}
                    onClick={() => setTypedGuess((prev) => prev.slice(0, -1))}
                    className="bg-[#1E1B4B] active:bg-[#312E81] disabled:opacity-40 text-[#A78BFA] font-bold text-lg rounded-xl h-12 transition-colors duration-150"
                  >←</button>
                  <button type="button"
                    onClick={() => setTypedGuess((prev) => prev + "0")}
                    className="bg-[#1E1B4B] active:bg-[#312E81] text-white font-bold text-xl rounded-xl h-12 transition-colors duration-150"
                  >0</button>
                  <button type="button" disabled={!typedGuess}
                    onClick={submitGuess}
                    className="bg-[#10B981] active:bg-[#059669] disabled:opacity-40 text-white font-bold text-lg rounded-xl h-12 transition-colors duration-150"
                  >Go</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* === BET PHASE === */}
        {phase === "bet" && (
          <div className="flex-1 flex flex-col">
            <div className="text-center mb-3">
              <p className="text-sm text-[#A78BFA] font-medium mb-2">{question?.text}</p>
              <p className="text-xs text-[#A78BFA]/60">Whoever is closest to the answer wins</p>
            </div>

            {/* Chip bank — always visible */}
            <div className="bg-[#1E1B4B] border border-[#F59E0B]/30 rounded-xl px-4 py-2.5 mb-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#A78BFA] font-medium">Your chips</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#A78BFA]/60">{chipsPlaced} bet</span>
                  <span className="text-sm font-black text-[#F59E0B]">🪙 {chipsLeft} left</span>
                </div>
              </div>
              <div className="mt-1.5 h-2.5 bg-[#0F0F23] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#F59E0B] rounded-full transition-all duration-300"
                  style={{ width: `${myChipPool > 0 ? ((myChipPool - chipsPlaced) / myChipPool) * 100 : 0}%` }}
                />
              </div>
              <p className="text-[10px] text-[#A78BFA]/40 mt-1">Score ({myScore}) + 10 bonus = {myChipPool} chips</p>
            </div>

            {/* Bet slots — just the guess cards, no extreme slots */}
            <div className="flex-1 space-y-2 overflow-y-auto">
              {cards.map((card, index) => {
                const mult = getMultiplier(index, cards.length);
                const slotKey = String(card.val);
                const myChipsHere = myBets[slotKey] || 0;

                // Other players' bets on this slot
                const othersOnSlot: { emoji: string; name: string; count: number }[] = [];
                for (const [betterPid, betterBets] of Object.entries(bets)) {
                  const count = betterBets[slotKey] || 0;
                  if (count > 0 && betterPid !== playerId) {
                    const bp = players.find((p) => p.id === betterPid);
                    othersOnSlot.push({ emoji: bp?.emoji || "😎", name: bp?.name || "???", count });
                  }
                }

                return (
                  <div
                    key={slotKey}
                    onClick={() => addChip(slotKey)}
                    className={`w-full rounded-xl p-3 border transition-all duration-200 active:scale-[0.98] ${
                      myChipsHere > 0
                        ? "bg-[#F59E0B]/10 border-[#F59E0B]/40"
                        : "bg-[#1E1B4B] border-[#7C3AED]/15"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-black px-1.5 py-0.5 rounded border ${getMultiplierBg(mult)} ${getMultiplierColor(mult)}`}>
                        {mult}x
                      </span>
                      <span className="text-2xl font-black text-white">{card.val.toLocaleString()}</span>
                      <div className="flex-1 min-w-0">
                        <span className="text-xs text-[#A78BFA]">
                          {card.players.map((p) =>
                            `${p.player?.emoji || "😎"} ${p.pid === playerId ? "You" : p.player?.name || "???"}`
                          ).join(", ")}
                        </span>
                      </div>

                      {/* Chip count + remove button */}
                      <div className="flex items-center gap-1 shrink-0">
                        {myChipsHere > 0 && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); removeChip(slotKey); }}
                            className="w-7 h-7 rounded-full bg-[#F43F5E]/20 text-[#F43F5E] font-bold text-sm flex items-center justify-center active:bg-[#F43F5E]/40"
                          >−</button>
                        )}
                        {myChipsHere > 0 && (
                          <span className="text-lg font-black text-[#F59E0B] min-w-[24px] text-center">{myChipsHere}</span>
                        )}
                      </div>
                    </div>

                    {othersOnSlot.length > 0 && (
                      <div className="flex gap-1.5 mt-1.5 flex-wrap ml-8">
                        {othersOnSlot.map((bet, bi) => (
                          <span key={bi} className="text-xs bg-[#F59E0B]/20 text-[#F59E0B] rounded-full px-2 py-0.5 flex items-center gap-1 font-medium">
                            {bet.emoji} {bet.name} ×{bet.count}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#7C3AED]/10">
              <p className="text-[10px] text-[#A78BFA]">{betDoneCount}/{players.length} placed bets</p>
              <div className="flex gap-2 text-[10px]">
                <span className="text-[#10B981]">2x safe</span>
                <span className="text-[#F59E0B]">3-4x mid</span>
                <span className="text-[#F43F5E]">5x risky</span>
              </div>
            </div>
          </div>
        )}

        {/* === REVEAL PHASE === */}
        {phase === "reveal" && (
          <div className="flex-1 flex flex-col">
            {/* Step 1: Answer */}
            {revealStep >= 1 && (
              <div className="text-center mb-3 animate-pop-in">
                <p className="text-sm text-[#A78BFA] mb-1">{question?.text}</p>
                <p className="text-5xl font-black text-[#10B981]">{revealedAnswer?.toLocaleString()}</p>
                <p className="text-xs text-[#10B981] mt-1">Correct Answer</p>
                {question?.fun_fact && (
                  <p className="text-xs text-[#A78BFA] mt-1 italic px-4">{question.fun_fact}</p>
                )}
              </div>
            )}

            {/* Step 2: Winning slot(s) highlighted + bonus */}
            {revealStep >= 2 && (
              <div className="w-full max-w-sm mx-auto space-y-1 mb-3 animate-slide-up">
                {cards.map((card, index) => {
                  const mult = getMultiplier(index, cards.length);
                  const isWinner = winners.includes(card.val);
                  const showWinner = revealStep >= 2;
                  const dist = revealedAnswer !== null ? Math.abs(card.val - revealedAnswer) : null;

                  return (
                    <div key={String(card.val)} className={`rounded-lg px-3 py-2 flex items-center gap-2 border transition-all duration-500 ${
                      showWinner && isWinner ? "bg-[#10B981]/15 border-[#10B981]/40 animate-card-win" : "bg-[#1E1B4B]/50 border-[#1E1B4B] opacity-50"
                    }`}>
                      <span className={`text-[10px] font-black ${showWinner && isWinner ? "text-[#10B981]" : "text-[#A78BFA]/50"}`}>
                        {mult}x
                      </span>
                      <span className="text-lg font-bold text-white">{card.val.toLocaleString()}</span>
                      <span className="text-xs text-[#A78BFA] flex-1 truncate">
                        {card.players.map((p) => `${p.player?.emoji || "😎"} ${p.pid === playerId ? "You" : p.player?.name || "???"}`).join(", ")}
                      </span>
                      {dist !== null && (
                        <span className={`text-xs font-bold shrink-0 ${isWinner ? "text-[#10B981]" : "text-[#A78BFA]/40"}`}>
                          {isWinner ? `✅ Closest! (${mult}x)` : `${dist.toLocaleString()} off`}
                        </span>
                      )}
                    </div>
                  );
                })}

                {guessBonusPlayers.length > 0 && (
                  <div className="text-center mt-2">
                    <p className="text-xs text-[#A78BFA] mb-1">Closest guess bonus</p>
                    <div className="flex gap-2 justify-center flex-wrap">
                      {guessBonusPlayers.map((pid) => {
                        const p = players.find((pl) => pl.id === pid);
                        return (
                          <span key={pid} className="text-xs bg-[#10B981]/20 text-[#10B981] px-2 py-1 rounded-full font-bold animate-bounce-in">
                            {p?.emoji || "😎"} {pid === playerId ? "You" : p?.name || "???"} +3 bonus
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Step 3: Payout breakdown */}
            {revealStep >= 3 && (
              <div className="w-full max-w-sm mx-auto mb-3 animate-slide-up">
                <p className="text-xs text-[#A78BFA] mb-2 font-semibold text-center">Round Results</p>
                <div className="space-y-1">
                  {payoutDetails.map((detail, i) => (
                    <div
                      key={detail.player.id}
                      className={`flex items-center gap-2 rounded-lg px-3 py-2 border ${
                        detail.net > 0 ? "bg-[#10B981]/10 border-[#10B981]/20" :
                        detail.net < 0 ? "bg-[#F43F5E]/10 border-[#F43F5E]/20" :
                        "bg-[#1E1B4B] border-[#1E1B4B]"
                      }`}
                      style={{ animationDelay: `${i * 0.15}s` }}
                    >
                      <span className="text-base">{detail.player.emoji || "😎"}</span>
                      <span className="text-sm text-white flex-1">
                        {detail.player.id === playerId ? "You" : detail.player.name}
                      </span>
                      {detail.totalBet > 0 ? (
                        <div className="text-right">
                          <span className={`text-sm font-black ${
                            detail.net > 0 ? "text-[#10B981]" : detail.net < 0 ? "text-[#F43F5E]" : "text-[#A78BFA]"
                          }`}>
                            {detail.net > 0 ? "+" : ""}{detail.net}
                          </span>
                          {detail.winnings > 0 && (
                            <p className="text-[10px] text-[#A78BFA]">
                              won {detail.winnings}{detail.losses > 0 ? `, lost ${detail.losses}` : ""}
                            </p>
                          )}
                          {detail.winnings === 0 && detail.totalBet > 0 && (
                            <p className="text-[10px] text-[#A78BFA]">lost {detail.losses}</p>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[#A78BFA]/50">No bets</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Step 4: Ready button */}
            {revealStep >= 4 && (
              <div className="w-full max-w-sm mx-auto mt-auto animate-slide-up">
                <div className="flex flex-wrap gap-1.5 justify-center mb-3">
                  {players.map((p) => {
                    const pReady = readyPlayers.includes(p.id) || (p.id === playerId && isReady);
                    return (
                      <span key={p.id} className={`text-xs px-2 py-1 rounded-full font-medium ${
                        pReady ? "bg-[#10B981]/20 text-[#10B981]" : "bg-[#1E1B4B] text-[#A78BFA]/50 animate-pulse-soft"
                      }`}>
                        {p.emoji || "😎"} {p.id === playerId ? "You" : p.name} {pReady ? "✓" : "..."}
                      </span>
                    );
                  })}
                </div>

                {isReady ? (
                  <div className="w-full bg-[#10B981]/20 border border-[#10B981]/30 text-[#10B981] font-bold py-3 rounded-xl text-center text-sm">
                    Waiting for others...
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={tapReady}
                    className="w-full bg-[#10B981] active:bg-[#059669] text-white font-bold py-3 rounded-xl text-sm transition-colors duration-200"
                  >
                    Ready for Next Round
                  </button>
                )}

                {timeLeft <= 15 && timeLeft > 0 && (
                  <p className="text-[10px] text-[#A78BFA]/40 text-center mt-1">Auto-advancing in {timeLeft}s</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
