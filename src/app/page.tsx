"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { EMOJI_OPTIONS } from "@/lib/types";

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<"home" | "create" | "join">("home");
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorKey, setErrorKey] = useState(0);

  // Player setup
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("😎");

  // Restore saved name/emoji
  useEffect(() => {
    const savedName = localStorage.getItem("playerName");
    const savedEmoji = localStorage.getItem("playerEmoji");
    if (savedName) setName(savedName);
    if (savedEmoji) setEmoji(savedEmoji);
  }, []);

  function showError(msg: string) {
    setError(msg);
    setErrorKey((k) => k + 1);
  }

  async function handleMakeRoom() {
    if (!name.trim()) { showError("Enter your name"); return; }
    setLoading(true);
    setError("");

    const code = Math.floor(1000 + Math.random() * 9000).toString();
    const hostId = crypto.randomUUID();

    const { data: game, error: gameErr } = await supabase
      .from("games")
      .insert({
        code,
        host_id: hostId,
        game_type: "math",
        num_questions: 500,
        answer_mode: "open",
      })
      .select()
      .single();

    if (gameErr || !game) {
      showError("Failed to create room. Try again.");
      setLoading(false);
      return;
    }

    // Join as host immediately
    const { data: player, error: playerErr } = await supabase
      .from("players")
      .insert({ game_id: game.id, name: name.trim(), emoji, is_host: true })
      .select()
      .single();

    if (playerErr || !player) {
      showError("Room created but failed to join. Try again.");
      setLoading(false);
      return;
    }

    localStorage.setItem("playerId", player.id);
    localStorage.setItem("playerName", name.trim());
    localStorage.setItem("playerEmoji", emoji);
    router.push(`/lobby/${code}`);
  }

  async function handleJoin() {
    if (!joinCode.trim() || joinCode.length !== 4) {
      showError("Enter a 4-digit code");
      return;
    }
    setLoading(true);
    setError("");

    const { data: game, error: gameErr } = await supabase
      .from("games")
      .select()
      .eq("code", joinCode.trim())
      .single();

    if (gameErr || !game) {
      showError("Game not found. Check the code.");
      setLoading(false);
      return;
    }
    if (game.status !== "waiting") {
      showError("This game already started.");
      setLoading(false);
      return;
    }

    router.push(`/lobby/${joinCode.trim()}`);
  }

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center px-6 py-8">
      <div className="animate-bounce-in text-6xl mb-3 pointer-events-none select-none">
        🎲
      </div>

      <h1 className="text-3xl font-bold text-center mb-1 text-white">
        Pocha Games
      </h1>
      <p className="text-[#A78BFA] mb-8 text-center">
        Party games with friends
      </p>

      {mode === "home" && (
        <div className="flex flex-col gap-3 w-full max-w-xs animate-slide-up">
          <button
            type="button"
            onClick={() => { setMode("create"); setError(""); }}
            className="bg-[#7C3AED] active:bg-[#6D28D9] text-white font-semibold py-4 px-6 rounded-xl text-lg transition-colors duration-200"
          >
            Create Game
          </button>
          <button
            type="button"
            onClick={() => { setMode("join"); setError(""); }}
            className="bg-[#1E1B4B] active:bg-[#312E81] border border-[#7C3AED]/30 text-white font-semibold py-4 px-6 rounded-xl text-lg transition-colors duration-200"
          >
            Join Game
          </button>
        </div>
      )}

      {mode === "create" && (
        <div className="flex flex-col gap-3 w-full max-w-xs animate-slide-up">
          <label className="sr-only" htmlFor="create-name">Your name</label>
          <input
            id="create-name"
            type="text"
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            autoComplete="off"
            className="bg-[#1E1B4B] border border-[#7C3AED]/30 rounded-xl py-3 px-4 text-lg text-center focus:outline-none focus:border-[#7C3AED] transition-colors duration-200"
          />
          <fieldset>
            <legend className="text-sm text-[#A78BFA] text-center mb-2">Pick your avatar</legend>
            <div className="flex flex-wrap justify-center gap-2">
              {EMOJI_OPTIONS.map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-label={`Select ${e} avatar`}
                  onClick={() => setEmoji(e)}
                  className={`w-11 h-11 text-xl rounded-lg transition-colors duration-150 ${
                    emoji === e
                      ? "bg-[#7C3AED] ring-2 ring-[#A78BFA]"
                      : "bg-[#1E1B4B] active:bg-[#312E81]"
                  }`}
                >
                  {e}
                </button>
              ))}
            </div>
          </fieldset>
          {error && (
            <p key={errorKey} className="text-[#F43F5E] text-sm text-center animate-error-shake" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={handleMakeRoom}
            disabled={loading}
            className="bg-[#7C3AED] active:bg-[#6D28D9] disabled:opacity-50 text-white font-semibold py-4 px-6 rounded-xl text-lg transition-colors duration-200"
          >
            {loading ? "Creating..." : "Make a Room"}
          </button>
          <button
            type="button"
            onClick={() => { setMode("home"); setError(""); }}
            className="text-[#A78BFA] active:text-white text-sm py-2 transition-colors duration-200"
          >
            Back
          </button>
        </div>
      )}

      {mode === "join" && (
        <div className="flex flex-col gap-3 w-full max-w-xs animate-slide-up">
          <label className="sr-only" htmlFor="join-code">Game code</label>
          <input
            id="join-code"
            type="text"
            placeholder="Game code"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
            maxLength={4}
            inputMode="numeric"
            autoComplete="off"
            className="bg-[#1E1B4B] border border-[#7C3AED]/30 rounded-xl py-3 px-4 text-3xl text-center tracking-[0.4em] focus:outline-none focus:border-[#7C3AED] transition-colors duration-200 font-bold"
          />
          {error && (
            <p key={errorKey} className="text-[#F43F5E] text-sm text-center animate-error-shake" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={handleJoin}
            disabled={loading}
            className="bg-[#7C3AED] active:bg-[#6D28D9] disabled:opacity-50 text-white font-semibold py-4 px-6 rounded-xl text-lg transition-colors duration-200"
          >
            {loading ? "Joining..." : "Join Game"}
          </button>
          <button
            type="button"
            onClick={() => { setMode("home"); setError(""); }}
            className="text-[#A78BFA] active:text-white text-sm py-2 transition-colors duration-200"
          >
            Back
          </button>
        </div>
      )}
    </div>
  );
}
