"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Game, Player } from "@/lib/types";

const CONFETTI_COLORS = ["#7C3AED", "#A78BFA", "#F43F5E", "#10B981", "#F59E0B", "#3B82F6"];

function ConfettiEffect() {
  const [pieces, setPieces] = useState<{ id: number; left: number; color: string; delay: number; size: number }[]>([]);
  useEffect(() => {
    setPieces(Array.from({ length: 40 }, (_, i) => ({
      id: i, left: Math.random() * 100,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      delay: Math.random() * 2, size: Math.random() * 8 + 6,
    })));
  }, []);
  return <>{pieces.map((p) => (
    <div key={p.id} className="confetti-piece" style={{
      left: `${p.left}%`, backgroundColor: p.color,
      animationDelay: `${p.delay}s`, width: `${p.size}px`, height: `${p.size}px`,
    }} />
  ))}</>;
}

export default function ResultsPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [loading, setLoading] = useState(true);
  const [restarting, setRestarting] = useState(false);
  const [showConfetti, setShowConfetti] = useState(true);

  useEffect(() => {
    const playerId = localStorage.getItem("playerId");
    let gameId: string | null = null;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function loadResults() {
      const { data: gameData } = await supabase.from("games").select().eq("code", code).single();
      if (!gameData) { router.push("/"); return; }
      gameId = gameData.id;
      setGame(gameData);
      const { data: playerData } = await supabase.from("players").select().eq("game_id", gameData.id).order("score", { ascending: false });
      setPlayers(playerData || []);
      if (playerData?.find((p) => p.id === playerId)?.is_host) setIsHost(true);
      setLoading(false);

      // Subscribe to player updates now that we have the game ID
      channel = supabase.channel(`results-${code}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "players", filter: `game_id=eq.${gameData.id}` }, async () => {
          const { data: pd } = await supabase.from("players").select().eq("game_id", gameData.id).order("score", { ascending: false });
          if (pd) setPlayers(pd);
        }).subscribe();
    }

    loadResults();
    const t = setTimeout(() => setShowConfetti(false), 4000);

    const gameChannel = supabase.channel(`results-game-${code}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `code=eq.${code}` }, (payload) => {
        const updated = payload.new as Game;
        if (updated.status === "waiting") router.push(`/lobby/${code}`);
      }).subscribe();

    // Poll as fallback — updates scores AND detects Play Again
    const poll = setInterval(async () => {
      const { data: gd } = await supabase.from("games").select().eq("code", code).single();
      if (!gd) return;
      if (gd.status === "waiting") { router.push(`/lobby/${code}`); return; }
      const { data: pd } = await supabase.from("players").select().eq("game_id", gd.id).order("score", { ascending: false });
      if (pd) setPlayers(pd);
    }, 3000);

    return () => { clearTimeout(t); clearInterval(poll); if (channel) supabase.removeChannel(channel); supabase.removeChannel(gameChannel); };
  }, [code, router]);

  async function handlePlayAgain() {
    if (!game) return;
    setRestarting(true);

    // Reset the existing game instead of delete + recreate
    // This keeps all players connected and preserves settings
    const resetData: Record<string, unknown> = {
      status: "waiting",
      started_at: null,
    };

    if (game.game_type === "wits") {
      resetData.ww_round = 1;
      resetData.ww_phase = "guess";
      resetData.ww_guesses = {};
      resetData.ww_ready = [];
    }
    if (game.game_type === "oddoneout") {
      resetData.oddoneout_state = null;
    }
    // Math Race settings are already on the game row (timer_seconds, difficulty,
    // answer_mode, deduct_points) — they persist automatically since we're
    // resetting the same game row instead of creating a new one.

    await supabase.from("games").update(resetData).eq("id", game.id);

    // Reset all players (scores, bets, ready state)
    for (const p of players) {
      await supabase.from("players").update({
        score: 0, ww_my_bets: {}, finished_at: null, is_ready: false, answers: [],
      }).eq("id", p.id);
    }

    router.push(`/lobby/${code}`);
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><div className="text-4xl">🧠</div></div>;
  }

  const isWits = game?.game_type === "wits";
  const allFinished = players.every((p) => p.finished_at !== null);
  const playerId = localStorage.getItem("playerId");

  const topScore = players.length > 0 ? players[0].score : 0;
  const winners = players.filter((p) => p.score === topScore && p.finished_at !== null);
  const isTie = winners.length > 1;

  function getPlayerStats(player: Player) {
    if (isWits) {
      return { label: `${player.score} pts` };
    }
    const answered = Array.isArray(player.answers) ? player.answers.length : 0;
    const correct = player.score;
    const wrong = answered - correct;
    return { label: `${correct} correct · ${wrong} wrong · ${answered} answered` };
  }

  return (
    <div className="min-h-[100dvh] flex flex-col items-center px-5 pt-6 pb-8 relative overflow-hidden">
      {showConfetti && <ConfettiEffect />}

      {winners.length > 0 && (
        <div className="mb-4 text-center animate-pop-in">
          {isTie ? (
            <>
              <div className="flex justify-center gap-2 mb-1">
                {winners.map((w) => (<span key={w.id} className="text-4xl">{w.emoji || "😎"}</span>))}
              </div>
              <p className="text-[#F59E0B] font-bold text-lg">It&apos;s a tie! 🤝</p>
              <p className="text-[#A78BFA] text-sm">
                {winners.map((w) => w.name).join(" & ")} — {topScore} pts each
              </p>
            </>
          ) : (
            <>
              <div className="text-5xl mb-1">{winners[0].emoji || "😎"}</div>
              <p className="text-[#F59E0B] font-bold text-lg">{winners[0].name} wins! 🏆</p>
              <p className="text-[#A78BFA] text-sm">{topScore} points</p>
            </>
          )}
          {isWits && <p className="text-xs text-[#A78BFA] mt-1">🎲 Best Guess</p>}
        </div>
      )}

      {!allFinished && (
        <p className="text-[#F59E0B] text-sm mb-3 animate-pulse-soft font-medium" role="status">
          Waiting for all players...
        </p>
      )}

      <div className="w-full max-w-sm space-y-2 mb-6">
        <p className="text-xs text-[#A78BFA] uppercase tracking-wide font-semibold">Rankings</p>
        {players.map((player, index) => {
          const isMe = player.id === playerId;
          const stats = getPlayerStats(player);

          let rank = 1;
          for (let i = 0; i < index; i++) {
            if (players[i].score !== player.score) rank = i + 1;
          }
          if (index > 0 && players[index - 1].score !== player.score) rank = index + 1;

          const medal = rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : "";

          return (
            <div
              key={player.id}
              className={`rounded-xl px-3 py-3 flex items-center gap-2.5 transition-all duration-300 ${
                rank === 1
                  ? "bg-[#F59E0B]/10 border border-[#F59E0B]/30"
                  : isMe
                  ? "bg-[#7C3AED]/10 border border-[#7C3AED]/30"
                  : "bg-[#1E1B4B] border border-[#1E1B4B]"
              }`}
              style={{ animationDelay: `${index * 0.1}s` }}
            >
              <span className="text-lg w-7 text-center font-bold text-[#A78BFA]">
                {medal || `${rank}`}
              </span>
              <span className="text-xl">{player.emoji || "😎"}</span>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-white text-sm truncate">
                  {player.name}
                  {isMe && <span className="text-[#A78BFA] ml-1 text-xs">(You)</span>}
                </p>
                <p className="text-xs text-[#A78BFA]">
                  {player.finished_at ? stats.label : "Playing..."}
                </p>
              </div>
              <p className="text-2xl font-black text-white tabular-nums">
                {player.finished_at ? player.score : "—"}
              </p>
            </div>
          );
        })}
      </div>

      <div className="w-full max-w-sm space-y-2">
        {isHost ? (
          <>
            <button type="button" onClick={handlePlayAgain} disabled={restarting}
              className="w-full bg-[#7C3AED] active:bg-[#6D28D9] disabled:opacity-50 text-white font-bold py-4 rounded-xl text-lg transition-colors duration-200">
              {restarting ? "Loading..." : "Play Again"}
            </button>
            <button type="button" onClick={() => router.push(`/lobby/${code}`)}
              className="w-full text-[#A78BFA] active:text-white text-sm py-3 transition-colors duration-200">
              Back to Lobby
            </button>
          </>
        ) : (
          <button type="button" onClick={() => router.push(`/lobby/${code}`)}
            className="w-full bg-[#7C3AED] active:bg-[#6D28D9] text-white font-bold py-4 rounded-xl text-lg transition-colors duration-200">
            Back to Lobby
          </button>
        )}
      </div>
    </div>
  );
}
