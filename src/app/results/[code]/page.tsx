"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Game, Player } from "@/lib/types";

export default function ResultsPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [loading, setLoading] = useState(true);
  const [restarting, setRestarting] = useState(false);

  useEffect(() => {
    const playerId = localStorage.getItem("playerId");

    async function loadResults() {
      const { data: gameData } = await supabase
        .from("games")
        .select()
        .eq("code", code)
        .single();

      if (!gameData) {
        router.push("/");
        return;
      }

      setGame(gameData);

      // Mark game as finished if still playing
      if (gameData.status === "playing") {
        await supabase
          .from("games")
          .update({ status: "finished" })
          .eq("id", gameData.id);
      }

      const { data: playerData } = await supabase
        .from("players")
        .select()
        .eq("game_id", gameData.id)
        .order("score", { ascending: false });

      setPlayers(playerData || []);

      const me = playerData?.find((p) => p.id === playerId);
      if (me?.is_host) setIsHost(true);

      setLoading(false);
    }

    loadResults();

    // Subscribe to player updates (others finishing)
    const channel = supabase
      .channel(`results-${code}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "players" },
        async () => {
          const { data: gameData } = await supabase
            .from("games")
            .select()
            .eq("code", code)
            .single();

          if (gameData) {
            const { data: playerData } = await supabase
              .from("players")
              .select()
              .eq("game_id", gameData.id)
              .order("score", { ascending: false });

            setPlayers(playerData || []);
          }
        }
      )
      .subscribe();

    // Listen for game restart
    const gameChannel = supabase
      .channel(`results-game-${code}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "games" },
        (payload) => {
          // Check if this is the restarted game for our code
          const newGame = payload.new as Game;
          if (newGame.code === code) {
            router.push(`/lobby/${code}`);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(gameChannel);
    };
  }, [code, router]);

  async function handlePlayAgain() {
    if (!game) return;
    setRestarting(true);

    // Delete old game, create new one with same code
    const { generateQuestions } = await import("@/lib/questions");
    const questions = generateQuestions(100);
    const playerId = localStorage.getItem("playerId");
    const playerName = localStorage.getItem("playerName") || "Host";

    // Delete old game (cascade deletes players)
    await supabase.from("games").delete().eq("id", game.id);

    // Create new game with same code
    const { data: newGame } = await supabase
      .from("games")
      .insert({
        code,
        host_id: crypto.randomUUID(),
        questions,
      })
      .select()
      .single();

    if (newGame) {
      const { data: newPlayer } = await supabase
        .from("players")
        .insert({
          game_id: newGame.id,
          name: playerName,
          is_host: true,
        })
        .select()
        .single();

      if (newPlayer) {
        localStorage.setItem("playerId", newPlayer.id);
      }

      router.push(`/lobby/${code}`);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-400">Loading results...</p>
      </div>
    );
  }

  const totalQuestions = game?.num_questions || 10;
  const allFinished = players.every((p) => p.finished_at !== null);

  return (
    <div className="min-h-screen flex flex-col items-center p-6 pt-10">
      <h1 className="text-3xl font-bold mb-2">Results</h1>
      {!allFinished && (
        <p className="text-yellow-400 text-sm mb-4 animate-pulse">
          Waiting for all players to finish...
        </p>
      )}

      {/* Rankings */}
      <div className="w-full max-w-sm space-y-3 mb-8">
        {players.map((player, index) => {
          const medal =
            index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : "";
          const playerId = localStorage.getItem("playerId");
          const isMe = player.id === playerId;

          return (
            <div
              key={player.id}
              className={`rounded-xl px-4 py-4 flex items-center gap-3 ${
                isMe
                  ? "bg-violet-900/50 border border-violet-500"
                  : "bg-gray-800"
              } ${index === 0 ? "ring-2 ring-yellow-500/50" : ""}`}
            >
              <span className="text-2xl w-8 text-center">
                {medal || `#${index + 1}`}
              </span>
              <div className="flex-1">
                <p className="font-semibold">
                  {player.name}
                  {isMe && (
                    <span className="text-xs text-violet-400 ml-2">(You)</span>
                  )}
                </p>
                <p className="text-sm text-gray-400">
                  {player.finished_at
                    ? `${player.score} / ${totalQuestions} correct`
                    : "Still playing..."}
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold">
                  {player.finished_at ? player.score : "—"}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Play Again */}
      {isHost && (
        <button
          onClick={handlePlayAgain}
          disabled={restarting}
          className="w-full max-w-sm bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold py-4 rounded-xl text-lg transition"
        >
          {restarting ? "Restarting..." : "Play Again"}
        </button>
      )}

      <button
        onClick={() => router.push("/")}
        className="mt-4 text-gray-400 hover:text-white text-sm"
      >
        Back to Home
      </button>
    </div>
  );
}
