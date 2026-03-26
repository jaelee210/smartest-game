"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Game, Player } from "@/lib/types";

export default function LobbyPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(60);
  const [numQuestions, setNumQuestions] = useState(10);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const playerId = localStorage.getItem("playerId");

    async function loadGame() {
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
      setTimerSeconds(gameData.timer_seconds);
      setNumQuestions(gameData.num_questions);

      const { data: playerData } = await supabase
        .from("players")
        .select()
        .eq("game_id", gameData.id);

      setPlayers(playerData || []);

      const me = playerData?.find((p) => p.id === playerId);
      if (me?.is_host) setIsHost(true);

      setLoading(false);
    }

    loadGame();

    // Subscribe to new players joining
    const playerChannel = supabase
      .channel(`lobby-players-${code}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "players" },
        (payload) => {
          setPlayers((prev) => {
            if (prev.find((p) => p.id === payload.new.id)) return prev;
            return [...prev, payload.new as Player];
          });
        }
      )
      .subscribe();

    // Subscribe to game status changes (for when host starts)
    const gameChannel = supabase
      .channel(`lobby-game-${code}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "games", filter: `code=eq.${code}` },
        (payload) => {
          const updated = payload.new as Game;
          setGame(updated);
          if (updated.status === "playing") {
            router.push(`/game/${code}`);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(playerChannel);
      supabase.removeChannel(gameChannel);
    };
  }, [code, router]);

  async function startGame() {
    if (!game) return;
    setStarting(true);

    await supabase
      .from("games")
      .update({
        status: "playing",
        timer_seconds: timerSeconds,
        num_questions: numQuestions,
        started_at: new Date().toISOString(),
      })
      .eq("id", game.id);

    router.push(`/game/${code}`);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-400">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center p-6 pt-12">
      <h1 className="text-2xl font-bold mb-1">Game Lobby</h1>
      <div className="bg-gray-800 rounded-xl px-6 py-3 mb-6">
        <p className="text-sm text-gray-400 text-center">Share this code</p>
        <p className="text-4xl font-bold tracking-[0.3em] text-center text-violet-400">
          {code}
        </p>
      </div>

      <div className="w-full max-w-xs mb-6">
        <h2 className="text-sm text-gray-400 uppercase tracking-wide mb-3">
          Players ({players.length})
        </h2>
        <div className="flex flex-col gap-2">
          {players.map((p) => (
            <div
              key={p.id}
              className="bg-gray-800 rounded-lg px-4 py-3 flex items-center justify-between"
            >
              <span className="font-medium">{p.name}</span>
              {p.is_host && (
                <span className="text-xs bg-violet-600 px-2 py-0.5 rounded-full">
                  Host
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {isHost && (
        <div className="w-full max-w-xs space-y-4">
          <div>
            <label className="text-sm text-gray-400 block mb-1">
              Timer: {timerSeconds}s ({Math.floor(timerSeconds / 60)}m{" "}
              {timerSeconds % 60}s)
            </label>
            <input
              type="range"
              min={30}
              max={300}
              step={30}
              value={timerSeconds}
              onChange={(e) => setTimerSeconds(Number(e.target.value))}
              className="w-full accent-violet-500"
            />
          </div>

          <div>
            <label className="text-sm text-gray-400 block mb-1">
              Questions: {numQuestions}
            </label>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={numQuestions}
              onChange={(e) => setNumQuestions(Number(e.target.value))}
              className="w-full accent-violet-500"
            />
          </div>

          <button
            onClick={startGame}
            disabled={starting || players.length < 1}
            className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-semibold py-4 rounded-xl text-lg transition"
          >
            {starting ? "Starting..." : "Start Game"}
          </button>
        </div>
      )}

      {!isHost && (
        <p className="text-gray-400 text-center mt-4">
          Waiting for host to start the game...
        </p>
      )}
    </div>
  );
}
