"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { generateQuestions } from "@/lib/questions";

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<"home" | "create" | "join">("home");
  const [name, setName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleCreate() {
    if (!name.trim()) return setError("Enter your name");
    setLoading(true);
    setError("");

    const code = Math.floor(1000 + Math.random() * 9000).toString();
    const questions = generateQuestions(100);

    const { data: game, error: gameErr } = await supabase
      .from("games")
      .insert({ code, host_id: crypto.randomUUID(), questions })
      .select()
      .single();

    if (gameErr || !game) {
      setError("Failed to create game. Try again.");
      setLoading(false);
      return;
    }

    const { data: player, error: playerErr } = await supabase
      .from("players")
      .insert({ game_id: game.id, name: name.trim(), is_host: true })
      .select()
      .single();

    if (playerErr || !player) {
      setError("Failed to join. Try again.");
      setLoading(false);
      return;
    }

    localStorage.setItem("playerId", player.id);
    localStorage.setItem("playerName", name.trim());
    router.push(`/lobby/${code}`);
  }

  async function handleJoin() {
    if (!name.trim()) return setError("Enter your name");
    if (!joinCode.trim() || joinCode.length !== 4)
      return setError("Enter a 4-digit code");
    setLoading(true);
    setError("");

    const { data: game, error: gameErr } = await supabase
      .from("games")
      .select()
      .eq("code", joinCode.trim())
      .single();

    if (gameErr || !game) {
      setError("Game not found. Check the code.");
      setLoading(false);
      return;
    }

    if (game.status !== "waiting") {
      setError("This game already started.");
      setLoading(false);
      return;
    }

    const { data: player, error: playerErr } = await supabase
      .from("players")
      .insert({ game_id: game.id, name: name.trim(), is_host: false })
      .select()
      .single();

    if (playerErr || !player) {
      setError("Failed to join. Try again.");
      setLoading(false);
      return;
    }

    localStorage.setItem("playerId", player.id);
    localStorage.setItem("playerName", name.trim());
    router.push(`/lobby/${joinCode.trim()}`);
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6">
      <h1 className="text-4xl font-bold text-center mb-2">
        Who is the Smartest?
      </h1>
      <p className="text-gray-400 mb-10 text-center">
        A multiplayer math challenge
      </p>

      {mode === "home" && (
        <div className="flex flex-col gap-4 w-full max-w-xs">
          <button
            onClick={() => setMode("create")}
            className="bg-violet-600 hover:bg-violet-700 text-white font-semibold py-4 px-6 rounded-xl text-lg transition"
          >
            Create Game
          </button>
          <button
            onClick={() => setMode("join")}
            className="bg-gray-800 hover:bg-gray-700 text-white font-semibold py-4 px-6 rounded-xl text-lg transition border border-gray-700"
          >
            Join Game
          </button>
        </div>
      )}

      {mode === "create" && (
        <div className="flex flex-col gap-4 w-full max-w-xs">
          <input
            type="text"
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            className="bg-gray-800 border border-gray-700 rounded-xl py-3 px-4 text-lg text-center focus:outline-none focus:border-violet-500"
          />
          {error && <p className="text-red-400 text-sm text-center">{error}</p>}
          <button
            onClick={handleCreate}
            disabled={loading}
            className="bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold py-4 px-6 rounded-xl text-lg transition"
          >
            {loading ? "Creating..." : "Create Game"}
          </button>
          <button
            onClick={() => { setMode("home"); setError(""); }}
            className="text-gray-400 hover:text-white text-sm"
          >
            Back
          </button>
        </div>
      )}

      {mode === "join" && (
        <div className="flex flex-col gap-4 w-full max-w-xs">
          <input
            type="text"
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            className="bg-gray-800 border border-gray-700 rounded-xl py-3 px-4 text-lg text-center focus:outline-none focus:border-violet-500"
          />
          <input
            type="text"
            placeholder="4-digit code"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
            maxLength={4}
            inputMode="numeric"
            className="bg-gray-800 border border-gray-700 rounded-xl py-3 px-4 text-2xl text-center tracking-[0.5em] focus:outline-none focus:border-violet-500"
          />
          {error && <p className="text-red-400 text-sm text-center">{error}</p>}
          <button
            onClick={handleJoin}
            disabled={loading}
            className="bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold py-4 px-6 rounded-xl text-lg transition"
          >
            {loading ? "Joining..." : "Join Game"}
          </button>
          <button
            onClick={() => { setMode("home"); setError(""); }}
            className="text-gray-400 hover:text-white text-sm"
          >
            Back
          </button>
        </div>
      )}
    </div>
  );
}
