"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Game, Player } from "@/lib/types";

export default function ReadyPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const startedRef = useRef(false);

  const allReady = players.length > 0 && players.every((p) => p.is_ready);
  const isWits = game?.game_type === "wits";

  function getGameRoute() {
    return isWits ? `/wits/${code}` : `/game/${code}`;
  }

  useEffect(() => {
    async function load() {
      const { data: gameData } = await supabase.from("games").select().eq("code", code).single();
      if (!gameData) { router.push("/"); return; }
      if (gameData.status === "playing") {
        router.push(gameData.game_type === "wits" ? `/wits/${code}` : `/game/${code}`);
        return;
      }
      if (gameData.status === "waiting") { router.push(`/lobby/${code}`); return; }
      setGame(gameData);

      const { data: playerData } = await supabase.from("players").select().eq("game_id", gameData.id);
      setPlayers(playerData || []);

      const playerId = localStorage.getItem("playerId");
      const me = playerData?.find((p) => p.id === playerId);
      if (me?.is_ready) setIsReady(true);
      setLoading(false);
    }
    load();
  }, [code, router]);

  useEffect(() => {
    if (!game) return;
    const channel = supabase
      .channel(`ready-${game.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "players", filter: `game_id=eq.${game.id}` },
        (payload) => {
          setPlayers((prev) => prev.map((p) => p.id === payload.new.id ? (payload.new as Player) : p));
        }
      )
      .subscribe();

    const poll = setInterval(async () => {
      const { data } = await supabase.from("players").select().eq("game_id", game.id);
      if (data) setPlayers(data);
      // Also poll game status as fallback for non-hosts
      const { data: gd } = await supabase.from("games").select().eq("id", game.id).single();
      if (gd?.status === "playing") {
        router.push(gd.game_type === "wits" ? `/wits/${code}` : `/game/${code}`);
      }
    }, 2000);

    return () => { supabase.removeChannel(channel); clearInterval(poll); };
  }, [game, code, router]);

  useEffect(() => {
    if (!game) return;
    const channel = supabase
      .channel(`ready-game-${code}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `code=eq.${code}` },
        (payload) => {
          const updated = payload.new as Game;
          if (updated.status === "playing") {
            router.push(updated.game_type === "wits" ? `/wits/${code}` : `/game/${code}`);
          }
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [game, code, router]);

  const startGame = useCallback(async () => {
    if (!game || startedRef.current) return;
    startedRef.current = true;

    const pid = localStorage.getItem("playerId");
    const me = players.find((p) => p.id === pid);
    if (me?.is_host) {
      await supabase.from("games").update({
        status: "playing",
        started_at: new Date().toISOString(),
      }).eq("id", game.id);
      router.push(isWits ? `/wits/${code}` : `/game/${code}`);
    }
    // Non-host: subscription + polling will detect status="playing" and navigate
  }, [game, players, router, isWits, code]);

  useEffect(() => {
    if (allReady && !loading) {
      startGame();
    }
  }, [allReady, loading, startGame]);

  // Auto-ready bots (host-driven)
  useEffect(() => {
    if (loading || !game) return;
    const pid = localStorage.getItem("playerId");
    const me = players.find((p) => p.id === pid);
    if (!me?.is_host) return;
    const botsNotReady = players.filter((p) => p.is_bot && !p.is_ready);
    if (botsNotReady.length === 0) return;
    botsNotReady.forEach((bot, i) => {
      setTimeout(async () => {
        await supabase.from("players").update({ is_ready: true }).eq("id", bot.id);
      }, 600 + i * 400);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, game?.id, players.length]);

  async function handleReady() {
    const playerId = localStorage.getItem("playerId");
    if (!playerId) return;
    setIsReady(true);
    await supabase.from("players").update({ is_ready: true }).eq("id", playerId);
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><div className="text-4xl">🧠</div></div>;
  }

  const readyCount = players.filter((p) => p.is_ready).length;
  const totalCount = players.length;
  const difficultyLabel = game?.difficulty === "easy" ? "Easy 🟢" : game?.difficulty === "hard" ? "Hard 🔴" : "Medium 🟡";
  const modeLabel = game?.answer_mode === "choice" ? "Multiple Choice" : "Type Answer";
  const timerLabel = `${Math.floor((game?.timer_seconds || 60) / 60)}m${(game?.timer_seconds || 60) % 60 > 0 ? ` ${(game?.timer_seconds || 60) % 60}s` : ""}`;
  const penaltyOn = game?.deduct_points;
  const categoryLabel = game?.ww_category === "mixed" ? "Mixed" : game?.ww_category?.replace("_", " ") || "Mixed";

  return (
    <div className="h-[100dvh] flex flex-col bg-[#0F0F23]">
      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-3">
        <div className="max-w-sm mx-auto">
          <div className="text-center mb-5">
            <span className="text-4xl">{isWits ? "🎲" : "🧠"}</span>
            <h1 className="text-xl font-bold text-white mt-1">Get Ready!</h1>
            <p className="text-sm text-[#A78BFA] mt-1">
              {readyCount}/{totalCount} players ready
            </p>
          </div>

          {/* Rules card */}
          <div className="bg-[#1E1B4B] border border-[#7C3AED]/20 rounded-xl p-4 mb-4">
            <h2 className="text-sm font-bold text-[#A78BFA] mb-3 uppercase tracking-wide">📋 How to Play</h2>
            <div className="space-y-2.5 text-sm text-gray-300">
              {isWits ? (
                <>
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">🔢</span>
                    <p><span className="text-white font-semibold">7 rounds</span> of number trivia</p>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">✍️</span>
                    <p>Everyone <span className="text-white font-semibold">guesses</span> the answer (30 seconds)</p>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">🎰</span>
                    <p>You get <span className="text-white font-semibold">your score + 10 chips</span> each round to bet on which guess is closest</p>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">💰</span>
                    <p>Win = chips <span className="text-[#10B981] font-semibold">× multiplier</span>. Lose = chips lost. Your guess wins = <span className="text-[#F59E0B] font-semibold">+3 bonus</span></p>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">📂</span>
                    <p>Category: <span className="text-white font-semibold capitalize">{categoryLabel}</span></p>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">⏱️</span>
                    <p>You have <span className="text-white font-semibold">{timerLabel}</span> — answer as many as you can before time runs out!</p>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">🧮</span>
                    <p>Solve math problems — addition, subtraction, multiplication & division</p>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">🎯</span>
                    <p>Difficulty: <span className="text-white font-semibold">{difficultyLabel}</span></p>
                  </div>
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">✍️</span>
                    <p>Answer mode: <span className="text-white font-semibold">{modeLabel}</span></p>
                  </div>
                  {penaltyOn && (
                    <div className="flex gap-3 items-start">
                      <span className="text-base shrink-0">⚠️</span>
                      <p><span className="text-[#F43F5E] font-semibold">Penalty mode ON</span> — wrong answers deduct 1 point!</p>
                    </div>
                  )}
                  <div className="flex gap-3 items-start">
                    <span className="text-base shrink-0">🏆</span>
                    <p>Everyone gets the <span className="text-white font-semibold">same questions</span> — most correct wins!</p>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Players status */}
          <div className="mb-4">
            <p className="text-[10px] text-[#A78BFA] uppercase tracking-wide mb-2 font-semibold">Players</p>
            <div className="flex flex-col gap-1.5">
              {players.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-lg px-3 py-2.5 flex items-center gap-2 border transition-all duration-300 ${
                    p.is_ready
                      ? "bg-[#10B981]/10 border-[#10B981]/30"
                      : "bg-[#1E1B4B] border-[#7C3AED]/15"
                  }`}
                >
                  <span className="text-lg">{p.emoji || "😎"}</span>
                  <span className="font-medium flex-1 text-sm text-white">{p.name}</span>
                  {p.is_ready ? (
                    <span className="text-xs bg-[#10B981] text-white px-2.5 py-0.5 rounded-full font-bold">Ready ✓</span>
                  ) : (
                    <span className="text-xs text-[#A78BFA]/60 px-2.5 py-0.5 rounded-full border border-[#A78BFA]/20 font-medium animate-pulse-soft">Waiting...</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="shrink-0 px-4 pb-4 pt-2 bg-[#0F0F23]">
        <div className="max-w-sm mx-auto">
          {isReady ? (
            <div className="w-full bg-[#10B981]/20 border border-[#10B981]/30 text-[#10B981] font-bold py-4 rounded-xl text-lg text-center">
              ✓ You&apos;re Ready!
              {!allReady && (
                <p className="text-xs text-[#10B981]/70 font-normal mt-1">
                  Waiting for {totalCount - readyCount} more player{totalCount - readyCount !== 1 ? "s" : ""}...
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={handleReady}
              className="w-full bg-[#10B981] active:bg-[#059669] text-white font-bold py-4 rounded-xl text-lg transition-colors duration-200"
            >
              I&apos;m Ready! 🚀
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
