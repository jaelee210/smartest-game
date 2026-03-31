"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  Game, Player, GameType, Difficulty, AnswerMode, WWCategory, EMOJI_OPTIONS,
  AvalonRole, AVALON_TEAM_COUNTS, AVALON_QUEST_SIZES, AvalonState,
} from "@/lib/types";
import { generateQuestions } from "@/lib/questions";
import { generateTriviaQuestions } from "@/lib/trivia";
import { pickRandomLocation } from "@/lib/locations";
import { OddOneOutState } from "@/lib/types";
import { randomBotName, randomBotEmoji, BOT_MIN_PLAYERS } from "@/lib/bots";

const WW_CATEGORIES: { value: WWCategory; label: string; emoji: string }[] = [
  { value: "mixed", label: "Mixed", emoji: "🎲" },
  { value: "general", label: "General", emoji: "💡" },
  { value: "science", label: "Science", emoji: "🔬" },
  { value: "history", label: "History", emoji: "📜" },
  { value: "geography", label: "Geography", emoji: "🌍" },
  { value: "pop_culture", label: "Pop Culture", emoji: "🎬" },
];

const AVALON_OPTIONAL_ROLES: { role: AvalonRole; label: string; team: "good" | "evil"; description: string }[] = [
  { role: "percival", label: "Deputy", team: "good", description: "Sees the Detective (and Impostor)" },
  { role: "morgana", label: "Impostor", team: "evil", description: "Appears as Detective to the Deputy" },
  { role: "mordred", label: "Shadow", team: "evil", description: "Hidden from the Detective" },
  { role: "oberon", label: "Lone Wolf", team: "evil", description: "Unknown to other Moles" },
];

function buildAvalonRoles(playerCount: number, optionalRoles: AvalonRole[]): AvalonRole[] {
  const counts = AVALON_TEAM_COUNTS[playerCount];
  if (!counts) return [];

  const roles: AvalonRole[] = [];

  // Always include Merlin + Assassin
  roles.push("merlin");
  roles.push("assassin");

  // Add selected optional roles
  let goodFilled = 1; // merlin
  let evilFilled = 1; // assassin

  for (const r of optionalRoles) {
    const info = AVALON_OPTIONAL_ROLES.find((o) => o.role === r);
    if (!info) continue;
    if (info.team === "good" && goodFilled < counts.good) {
      roles.push(r);
      goodFilled++;
    } else if (info.team === "evil" && evilFilled < counts.evil) {
      roles.push(r);
      evilFilled++;
    }
  }

  // Fill remaining slots with generic roles
  while (goodFilled < counts.good) {
    roles.push("loyal");
    goodFilled++;
  }
  while (evilFilled < counts.evil) {
    roles.push("minion");
    evilFilled++;
  }

  return roles;
}

export default function LobbyPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [hasJoined, setHasJoined] = useState(false);
  const [loading, setLoading] = useState(true);

  // Join form state
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("😎");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");

  // Host settings
  const [gameType, setGameType] = useState<GameType | null>(null);
  const [timerSeconds, setTimerSeconds] = useState(60);
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [answerMode, setAnswerMode] = useState<AnswerMode>("open");
  const [deductPoints, setDeductPoints] = useState(false);
  const [wwCategory, setWwCategory] = useState<WWCategory>("mixed");
  const [starting, setStarting] = useState(false);
  const [copied, setCopied] = useState(false);

  // Avalon settings
  const [avalonRoles, setAvalonRoles] = useState<AvalonRole[]>([]);

  // Odd One Out settings
  const [oooTimerMinutes, setOooTimerMinutes] = useState(5);

  // Bot filling
  const [fillingBots, setFillingBots] = useState(false);

  function toggleAvalonRole(role: AvalonRole) {
    setAvalonRoles((prev) => prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]);
  }

  async function handleFillWithBots() {
    if (!game || !isHost || fillingBots) return;
    const min = gameType ? (BOT_MIN_PLAYERS[gameType] ?? 2) : 4;
    const botsNeeded = Math.max(0, min - players.length);
    if (botsNeeded === 0) return;
    setFillingBots(true);
    const existingNames = players.map((p) => p.name);
    for (let i = 0; i < botsNeeded; i++) {
      const name = randomBotName(existingNames);
      existingNames.push(name);
      const emoji = randomBotEmoji();
      await supabase.from("players").insert({
        game_id: game.id,
        name,
        emoji,
        is_host: false,
        is_bot: true,
      });
    }
    setFillingBots(false);
  }

  useEffect(() => {
    const playerId = localStorage.getItem("playerId");

    async function loadGame() {
      const { data: gameData } = await supabase.from("games").select().eq("code", code).single();
      if (!gameData) { router.push("/"); return; }

      setGame(gameData);
      setGameType(null);
      setTimerSeconds(gameData.timer_seconds || 60);
      setDifficulty(gameData.difficulty || "easy");
      setAnswerMode(gameData.answer_mode || "open");
      setDeductPoints(gameData.deduct_points || false);
      setWwCategory(gameData.ww_category || "mixed");

      const { data: playerData } = await supabase.from("players").select().eq("game_id", gameData.id);
      setPlayers(playerData || []);

      const me = playerData?.find((p) => p.id === playerId);
      if (me) {
        setHasJoined(true);
        setIsHost(me.is_host);
        setName(me.name);
        setEmoji(me.emoji);
      }

      if (!me) {
        const savedName = localStorage.getItem("playerName");
        const savedEmoji = localStorage.getItem("playerEmoji");
        if (savedName) setName(savedName);
        if (savedEmoji) setEmoji(savedEmoji);
      }

      setLoading(false);
    }

    loadGame();

    const playerChannel = supabase
      .channel(`lobby-players-${code}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "players" }, (payload) => {
        setPlayers((prev) => {
          if (prev.find((p) => p.id === payload.new.id)) return prev;
          return [...prev, payload.new as Player];
        });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "players" }, (payload) => {
        setPlayers((prev) => prev.map((p) => p.id === payload.new.id ? (payload.new as Player) : p));
      })
      .subscribe();

    const gameChannel = supabase
      .channel(`lobby-game-${code}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `code=eq.${code}` }, (payload) => {
        const updated = payload.new as Game;
        setGame(updated);
        if (updated.status === "ready") {
          if (updated.game_type === "avalon") router.push(`/avalon/${code}`);
          else if (updated.game_type === "oddoneout") router.push(`/oddoneout/${code}`);
          else router.push(`/ready/${code}`);
        }
        if (updated.status === "playing") {
          if (updated.game_type === "avalon") router.push(`/avalon/${code}`);
          else if (updated.game_type === "oddoneout") router.push(`/oddoneout/${code}`);
          else router.push(updated.game_type === "wits" ? `/wits/${code}` : `/game/${code}`);
        }
      })
      .subscribe();

    const poll = setInterval(async () => {
      const { data: gd } = await supabase.from("games").select().eq("code", code).single();
      if (!gd) return;
      if (gd.status === "ready") {
        if (gd.game_type === "avalon") router.push(`/avalon/${code}`);
        else if (gd.game_type === "oddoneout") router.push(`/oddoneout/${code}`);
        else router.push(`/ready/${code}`);
        return;
      }
      if (gd.status === "playing") {
        if (gd.game_type === "avalon") router.push(`/avalon/${code}`);
        else if (gd.game_type === "oddoneout") router.push(`/oddoneout/${code}`);
        else router.push(gd.game_type === "wits" ? `/wits/${code}` : `/game/${code}`);
        return;
      }
      setGame(gd);
      const { data: pd } = await supabase.from("players").select().eq("game_id", gd.id);
      if (pd) setPlayers(pd);
    }, 3000);

    return () => {
      supabase.removeChannel(playerChannel);
      supabase.removeChannel(gameChannel);
      clearInterval(poll);
    };
  }, [code, router]);

  async function handleJoinGame() {
    if (!name.trim()) { setJoinError("Enter your name"); return; }
    if (!game) return;
    setJoining(true);
    setJoinError("");

    const isPendingHost = localStorage.getItem("pendingHost") === code;

    const { data: player, error: playerErr } = await supabase
      .from("players")
      .insert({ game_id: game.id, name: name.trim(), emoji, is_host: isPendingHost })
      .select()
      .single();

    if (playerErr || !player) {
      setJoinError("Failed to join. Try again.");
      setJoining(false);
      return;
    }

    localStorage.setItem("playerId", player.id);
    localStorage.setItem("playerName", name.trim());
    localStorage.setItem("playerEmoji", emoji);
    localStorage.removeItem("pendingHost");
    setHasJoined(true);
    setIsHost(isPendingHost);
    setJoining(false);
  }

  async function startGame() {
    if (!game || !gameType) return;
    setStarting(true);

    // Reset all player scores and bets for new game
    for (const p of players) {
      await supabase.from("players").update({
        score: 0, ww_my_bets: {}, finished_at: null, is_ready: false, answers: [], avalon_role: null,
      }).eq("id", p.id);
    }

    if (gameType === "avalon") {
      // Build and shuffle roles
      const roles = buildAvalonRoles(players.length, avalonRoles);
      const shuffled = [...roles].sort(() => Math.random() - 0.5);

      // Assign roles to players
      const playerOrder = players.map((p) => p.id).sort(() => Math.random() - 0.5);
      for (let i = 0; i < playerOrder.length; i++) {
        await supabase.from("players").update({ avalon_role: shuffled[i] }).eq("id", playerOrder[i]);
      }

      const avalonState: AvalonState = {
        phase: "role_reveal",
        quest_number: 1,
        quest_results: [],
        leader_index: 0,
        player_order: playerOrder,
        team: [],
        votes: {},
        quest_votes: {},
        vote_track: 0,
        vote_history: [],
        roles_config: roles,
        ready_players: [],
      };

      await supabase.from("games").update({
        status: "ready",
        game_type: "avalon",
        avalon_state: avalonState,
      }).eq("id", game.id);

      router.push(`/avalon/${code}`);
    } else if (gameType === "oddoneout") {
      const location = pickRandomLocation();
      const turnOrder = [...players.map((p) => p.id)].sort(() => Math.random() - 0.5);
      const spyIndex = Math.floor(Math.random() * players.length);
      const spyId = turnOrder[spyIndex];
      const timerEnd = new Date(Date.now() + oooTimerMinutes * 60 * 1000).toISOString();

      const oooState: OddOneOutState = {
        phase: "location_reveal",
        location: location.name,
        spy_id: spyId,
        timer_end: timerEnd,
        timer_minutes: oooTimerMinutes,
        turn_order: turnOrder,
        turn_index: 0,
        votes: {},
        ready_players: [],
      };

      await supabase.from("games").update({
        status: "ready",
        game_type: "oddoneout",
        oddoneout_state: oooState,
      }).eq("id", game.id);

      router.push(`/oddoneout/${code}`);
    } else if (gameType === "wits") {
      const triviaQs = generateTriviaQuestions(7, wwCategory);
      await supabase.from("games").update({
        status: "ready",
        game_type: "wits",
        ww_category: wwCategory,
        ww_questions: triviaQs,
        ww_round: 1,
        ww_phase: "guess",
        ww_guesses: {},
        ww_ready: [],
        num_questions: 7,
      }).eq("id", game.id);
      router.push(`/ready/${code}`);
    } else {
      const questions = generateQuestions(500, difficulty);
      await supabase.from("games").update({
        status: "ready",
        game_type: "math",
        timer_seconds: timerSeconds,
        num_questions: 500,
        difficulty,
        answer_mode: answerMode,
        deduct_points: deductPoints,
        questions,
      }).eq("id", game.id);
      router.push(`/ready/${code}`);
    }
  }

  function copyLink() {
    navigator.clipboard.writeText(`${window.location.origin}/lobby/${code}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const gameTypeLabel = gameType === "wits" ? "Best Guess" : gameType === "avalon" ? "Undercover" : gameType === "oddoneout" ? "Odd One Out" : "Math Race";
  const gameTypeEmoji = gameType === "wits" ? "🎲" : gameType === "avalon" ? "🕵️" : gameType === "oddoneout" ? "🔍" : "🧮";

  // Odd One Out player count validation
  const oooMinPlayers = 4;
  const oooMaxPlayers = 10;
  const oooValid = players.length >= oooMinPlayers && players.length <= oooMaxPlayers;

  // Avalon player count validation
  const avalonMinPlayers = 5;
  const avalonMaxPlayers = 10;
  const avalonPlayerCount = players.length;
  const avalonValid = avalonPlayerCount >= avalonMinPlayers && avalonPlayerCount <= avalonMaxPlayers;
  const teamCounts = AVALON_TEAM_COUNTS[avalonPlayerCount] || { good: 0, evil: 0 };

  // Check which optional evil roles can still be added
  function canAddRole(role: AvalonRole): boolean {
    if (!avalonValid) return false;
    const info = AVALON_OPTIONAL_ROLES.find((o) => o.role === role);
    if (!info) return false;
    if (avalonRoles.includes(role)) return true; // already selected, can toggle off

    const currentOptional = avalonRoles.filter((r) => {
      const i = AVALON_OPTIONAL_ROLES.find((o) => o.role === r);
      return i && i.team === info.team;
    });

    const maxSlots = info.team === "good" ? teamCounts.good - 1 : teamCounts.evil - 1; // -1 for merlin/assassin
    return currentOptional.length < maxSlots;
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><div className="text-4xl">🎲</div></div>;
  }

  // ── JOIN FORM (not yet a player) ──
  if (!hasJoined) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center px-6 py-8">
        <div className="text-5xl mb-3 pointer-events-none select-none">🎲</div>
        <h1 className="text-2xl font-bold text-center mb-1 text-white">Join Game</h1>
        <p className="text-[#7C3AED] font-bold text-3xl tracking-[0.3em] mb-6">{code}</p>

        {players.length > 0 && (
          <div className="w-full max-w-xs mb-4">
            <p className="text-[10px] text-[#A78BFA] uppercase tracking-wide mb-1.5 font-semibold text-center">
              {players.length} player{players.length !== 1 ? "s" : ""} in lobby
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {players.map((p) => (
                <div key={p.id} className="flex items-center gap-1 bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-full px-2.5 py-1">
                  <span className="text-sm">{p.emoji || "😎"}</span>
                  <span className="text-xs text-white font-medium">{p.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 w-full max-w-xs animate-slide-up">
          <label className="sr-only" htmlFor="join-name">Your name</label>
          <input
            id="join-name"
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
          {joinError && (
            <p className="text-[#F43F5E] text-sm text-center animate-error-shake" role="alert">
              {joinError}
            </p>
          )}
          <button
            type="button"
            onClick={handleJoinGame}
            disabled={joining}
            className="bg-[#7C3AED] active:bg-[#6D28D9] disabled:opacity-50 text-white font-semibold py-4 px-6 rounded-xl text-lg transition-colors duration-200"
          >
            {joining ? "Joining..." : "Join Game"}
          </button>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="text-[#A78BFA] active:text-white text-sm py-2 transition-colors duration-200"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // ── LOBBY (already joined) ──
  return (
    <div className="h-[100dvh] flex flex-col bg-[#0F0F23]">
<div className="flex-1 overflow-y-auto px-4 pt-5 pb-3">
        <div className="max-w-sm mx-auto">
          {/* Header + Code */}
          <div className="text-center mb-3 relative">
<h1 className="text-lg font-bold text-white mb-1">Game Lobby</h1>
            <div className="bg-[#1E1B4B] border border-[#7C3AED]/30 rounded-xl px-5 py-2 inline-block">
              <p className="text-[10px] text-[#A78BFA] uppercase tracking-widest">Code</p>
              <p className="text-3xl font-black tracking-[0.3em] text-[#7C3AED]">{code}</p>
            </div>
            <div>
              <button type="button" onClick={copyLink} className="text-xs text-[#A78BFA] active:text-white py-1 mt-1">
                {copied ? "Copied!" : "Copy invite link"}
              </button>
            </div>
          </div>

          {/* Players */}
          <div className="mb-3">
            <p className="text-[10px] text-[#A78BFA] uppercase tracking-wide mb-1.5 font-semibold">
              Players ({players.length})
            </p>
            <div className="flex flex-col gap-1">
              {players.map((p) => (
                <div key={p.id} className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg px-3 py-2 flex items-center gap-2">
                  <span className="text-lg">{p.emoji || "😎"}</span>
                  <span className="font-medium flex-1 text-sm">{p.name}</span>
                  {p.is_bot && <span className="text-[10px] text-[#A78BFA]/60 font-medium">🤖 Bot</span>}
                  {p.is_host && <span className="text-[10px] bg-[#7C3AED] px-2 py-0.5 rounded-full font-bold">Host</span>}
                </div>
              ))}
            </div>
            {isHost && (
              <button
                type="button"
                onClick={handleFillWithBots}
                disabled={fillingBots}
                className="mt-2 w-full bg-[#1E1B4B] border border-[#7C3AED]/20 active:bg-[#312E81] disabled:opacity-50 text-[#A78BFA] font-semibold py-2.5 rounded-xl text-sm transition-colors duration-200"
              >
                {fillingBots ? "Adding bots…" : "🤖 Fill with Bots"}
              </button>
            )}
          </div>

          {/* Host: Pick a game */}
          {isHost && !gameType && (
            <div className="space-y-2">
              <p className="text-[10px] text-[#A78BFA] uppercase tracking-wide font-semibold text-center">Pick a game</p>
              <button
                type="button"
                onClick={() => setGameType("math")}
                className="w-full bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl p-4 flex items-center gap-4 active:bg-[#312E81] transition-colors duration-200"
              >
                <span className="text-3xl">🧮</span>
                <div className="text-left">
                  <p className="text-lg font-bold text-white">Math Race</p>
                  <p className="text-xs text-[#A78BFA]">Solve math problems as fast as you can</p>
                  <p className="text-[10px] text-[#7C3AED]/60 mt-0.5">2–20 players · ~2–5 min</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setGameType("wits")}
                className="w-full bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl p-4 flex items-center gap-4 active:bg-[#312E81] transition-colors duration-200"
              >
                <span className="text-3xl">🎯</span>
                <div className="text-left">
                  <p className="text-lg font-bold text-white">Best Guess</p>
                  <p className="text-xs text-[#A78BFA]">Guess the answer and bet on the best one</p>
                  <p className="text-[10px] text-[#7C3AED]/60 mt-0.5">2–20 players · ~15–20 min</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setGameType("avalon")}
                className="w-full bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl p-4 flex items-center gap-4 active:bg-[#312E81] transition-colors duration-200"
              >
                <span className="text-3xl">🕵️</span>
                <div className="text-left">
                  <p className="text-lg font-bold text-white">Undercover</p>
                  <p className="text-xs text-[#A78BFA]">Detective, Godfather, Shadow — find the moles before they sabotage your missions</p>
                  <p className="text-[10px] text-[#7C3AED]/60 mt-0.5">5–10 players · ~20–40 min</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setGameType("oddoneout")}
                className="w-full bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl p-4 flex items-center gap-4 active:bg-[#312E81] transition-colors duration-200"
              >
                <span className="text-3xl">🔍</span>
                <div className="text-left">
                  <p className="text-lg font-bold text-white">Odd One Out</p>
                  <p className="text-xs text-[#A78BFA]">One player doesn&apos;t know the secret location. Find them or bluff your way through</p>
                  <p className="text-[10px] text-[#7C3AED]/60 mt-0.5">4–10 players · ~5–8 min</p>
                </div>
              </button>
            </div>
          )}

          {/* Host: Game settings */}
          {isHost && gameType && (
            <div className="space-y-2">
              {/* Change game button */}
              <button
                type="button"
                onClick={() => setGameType(null)}
                className="w-full bg-[#1E1B4B] border border-[#7C3AED]/30 rounded-xl px-4 py-3 flex items-center justify-between mb-2 active:bg-[#312E81] transition-colors duration-200"
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{gameTypeEmoji}</span>
                  <span className="text-white font-bold">{gameTypeLabel}</span>
                </div>
                <span className="text-xs text-[#A78BFA]">Change ›</span>
              </button>

              {/* Odd One Out settings */}
              {gameType === "oddoneout" && (
                <>
                  {!oooValid && (
                    <div className="bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-lg p-3">
                      <p className="text-sm text-[#F59E0B] text-center font-medium">
                        Need {oooMinPlayers}–{oooMaxPlayers} players to play Odd One Out
                      </p>
                      <p className="text-xs text-[#F59E0B]/70 text-center mt-0.5">
                        Currently {players.length} player{players.length !== 1 ? "s" : ""}
                      </p>
                    </div>
                  )}
                  <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                    <label className="text-[10px] text-[#A78BFA] block mb-1 font-semibold">
                      Discussion Timer: {oooTimerMinutes} min
                    </label>
                    <input
                      type="range"
                      min={3}
                      max={8}
                      step={1}
                      value={oooTimerMinutes}
                      onChange={(e) => setOooTimerMinutes(Number(e.target.value))}
                      className="w-full"
                    />
                    <div className="flex justify-between text-[10px] text-[#A78BFA]/60 mt-0.5">
                      <span>3 min</span>
                      <span>8 min</span>
                    </div>
                  </div>
                  <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                    <p className="text-[10px] text-[#A78BFA] font-semibold mb-1">How it works</p>
                    <ul className="text-xs text-[#A78BFA]/80 space-y-0.5">
                      <li>• Everyone sees the secret location — except one player</li>
                      <li>• Ask questions to prove you know where you are</li>
                      <li>• Vote to find the Odd One Out before time runs out</li>
                      <li>• The spy can guess the location to win instantly</li>
                    </ul>
                  </div>
                </>
              )}

              {/* Avalon settings */}
              {gameType === "avalon" && (
                <>
                  {!avalonValid && (
                    <div className="bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-lg p-3">
                      <p className="text-sm text-[#F59E0B] text-center font-medium">
                        Need {avalonMinPlayers}-{avalonMaxPlayers} players to play Undercover
                      </p>
                      <p className="text-xs text-[#F59E0B]/70 text-center mt-0.5">
                        Currently {avalonPlayerCount} player{avalonPlayerCount !== 1 ? "s" : ""}
                      </p>
                    </div>
                  )}

                  {avalonValid && (
                    <>
                      {/* Team breakdown */}
                      <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                        <p className="text-[10px] text-[#A78BFA] mb-1.5 font-semibold">Teams</p>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="bg-[#3B82F6]/10 border border-[#3B82F6]/30 rounded-lg p-2 text-center">
                            <p className="text-lg font-bold text-[#3B82F6]">{teamCounts.good}</p>
                            <p className="text-[10px] text-[#3B82F6]">Agents</p>
                          </div>
                          <div className="bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg p-2 text-center">
                            <p className="text-lg font-bold text-[#EF4444]">{teamCounts.evil}</p>
                            <p className="text-[10px] text-[#EF4444]">Moles</p>
                          </div>
                        </div>
                      </div>

                      {/* Always-on roles */}
                      <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                        <p className="text-[10px] text-[#A78BFA] mb-1.5 font-semibold">Always Included</p>
                        <div className="flex gap-2">
                          <div className="flex-1 bg-[#3B82F6]/10 border border-[#3B82F6]/30 rounded-lg px-3 py-2">
                            <p className="text-sm font-bold text-[#3B82F6]">🔍 Detective</p>
                            <p className="text-[10px] text-[#3B82F6]/70">Knows who are the Moles</p>
                          </div>
                          <div className="flex-1 bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg px-3 py-2">
                            <p className="text-sm font-bold text-[#EF4444]">🎯 Godfather</p>
                            <p className="text-[10px] text-[#EF4444]/70">Can expose the Detective</p>
                          </div>
                        </div>
                      </div>

                      {/* Optional roles */}
                      <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                        <p className="text-[10px] text-[#A78BFA] mb-1.5 font-semibold">Optional Roles</p>
                        <div className="flex flex-col gap-1.5">
                          {AVALON_OPTIONAL_ROLES.map((r) => {
                            const selected = avalonRoles.includes(r.role);
                            const disabled = !selected && !canAddRole(r.role);
                            const isGood = r.team === "good";
                            return (
                              <button
                                key={r.role}
                                type="button"
                                onClick={() => !disabled && toggleAvalonRole(r.role)}
                                disabled={disabled}
                                className={`w-full rounded-lg px-3 py-2 flex items-center justify-between border transition-colors duration-200 ${
                                  selected
                                    ? isGood
                                      ? "bg-[#3B82F6]/10 border-[#3B82F6]/30"
                                      : "bg-[#EF4444]/10 border-[#EF4444]/30"
                                    : disabled
                                    ? "bg-[#0F0F23]/50 border-[#7C3AED]/10 opacity-40"
                                    : "bg-[#0F0F23] border-[#7C3AED]/15 active:bg-[#312E81]"
                                }`}
                              >
                                <div className="text-left">
                                  <p className={`text-sm font-bold ${isGood ? "text-[#3B82F6]" : "text-[#EF4444]"}`}>
                                    {r.label}
                                  </p>
                                  <p className="text-[10px] text-[#A78BFA]">{r.description}</p>
                                </div>
                                <div className={`w-8 h-5 rounded-full transition-colors duration-200 flex items-center ${
                                  selected
                                    ? isGood ? "bg-[#3B82F6] justify-end" : "bg-[#EF4444] justify-end"
                                    : "bg-[#312E81] justify-start"
                                }`}>
                                  <div className="w-4 h-4 bg-white rounded-full mx-0.5 shadow" />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Quest sizes preview */}
                      <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                        <p className="text-[10px] text-[#A78BFA] mb-1.5 font-semibold">Mission Team Sizes</p>
                        <div className="flex gap-1.5">
                          {AVALON_QUEST_SIZES[avalonPlayerCount]?.map((size, i) => (
                            <div key={i} className="flex-1 bg-[#0F0F23] rounded-lg py-2 text-center">
                              <p className="text-[10px] text-[#A78BFA]">M{i + 1}</p>
                              <p className="text-sm font-bold text-white">{size}</p>
                              {i === 3 && avalonPlayerCount >= 7 && (
                                <p className="text-[8px] text-[#F59E0B]">2 fails</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}

              {/* Best Guess settings */}
              {gameType === "wits" && (
                <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                  <p className="text-[10px] text-[#A78BFA] mb-1.5 font-semibold">Category</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {WW_CATEGORIES.map((cat) => (
                      <button key={cat.value} type="button" onClick={() => setWwCategory(cat.value)}
                        className={`py-2 rounded-lg text-xs font-bold transition-colors duration-200 ${
                          wwCategory === cat.value
                            ? "bg-[#7C3AED] text-white"
                            : "bg-[#0F0F23] text-[#A78BFA] active:bg-[#312E81]"
                        }`}>
                        {cat.emoji} {cat.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Math Race settings */}
              {gameType === "math" && (
                <>
                  <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                    <label className="text-[10px] text-[#A78BFA] block mb-1 font-semibold">
                      Timer: {Math.floor(timerSeconds / 60)}m{timerSeconds % 60 > 0 ? ` ${timerSeconds % 60}s` : ""}
                    </label>
                    <input type="range" min={30} max={180} step={15} value={timerSeconds}
                      onChange={(e) => setTimerSeconds(Number(e.target.value))} className="w-full" />
                  </div>

                  <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                    <p className="text-[10px] text-[#A78BFA] mb-1.5 font-semibold">Difficulty</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(["easy", "medium", "hard"] as Difficulty[]).map((d) => (
                        <button key={d} type="button" onClick={() => setDifficulty(d)}
                          className={`py-1.5 rounded-lg text-sm font-bold capitalize transition-colors duration-200 ${
                            difficulty === d
                              ? d === "easy" ? "bg-[#10B981] text-white" : d === "medium" ? "bg-[#F59E0B] text-white" : "bg-[#F43F5E] text-white"
                              : "bg-[#0F0F23] text-[#A78BFA] active:bg-[#312E81]"
                          }`}
                        >{d}</button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg p-2.5">
                    <p className="text-[10px] text-[#A78BFA] mb-1.5 font-semibold">Answer Mode</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button type="button" onClick={() => setAnswerMode("open")}
                        className={`py-2 rounded-lg text-sm font-bold transition-colors duration-200 ${
                          answerMode === "open" ? "bg-[#7C3AED] text-white" : "bg-[#0F0F23] text-[#A78BFA] active:bg-[#312E81]"
                        }`}>Type Answer</button>
                      <button type="button" onClick={() => setAnswerMode("choice")}
                        className={`py-2 rounded-lg text-sm font-bold transition-colors duration-200 ${
                          answerMode === "choice" ? "bg-[#7C3AED] text-white" : "bg-[#0F0F23] text-[#A78BFA] active:bg-[#312E81]"
                        }`}>Multiple Choice</button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeductPoints(!deductPoints)}
                    className={`w-full rounded-lg p-2.5 flex items-center justify-between border transition-colors duration-200 ${
                      deductPoints
                        ? "bg-[#F43F5E]/10 border-[#F43F5E]/30"
                        : "bg-[#1E1B4B] border-[#7C3AED]/15"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-base">⚠️</span>
                      <div className="text-left">
                        <p className="text-sm font-bold text-white">Penalty Mode</p>
                        <p className="text-[10px] text-[#A78BFA]">Wrong answers deduct 1 point</p>
                      </div>
                    </div>
                    <div className={`w-10 h-6 rounded-full transition-colors duration-200 flex items-center ${
                      deductPoints ? "bg-[#F43F5E] justify-end" : "bg-[#312E81] justify-start"
                    }`}>
                      <div className="w-5 h-5 bg-white rounded-full mx-0.5 shadow" />
                    </div>
                  </button>
                </>
              )}
            </div>
          )}

          {!isHost && (
            <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-lg px-5 py-3 mt-1">
              <p className="text-[#A78BFA] text-center text-sm animate-pulse-soft">Waiting for host to start...</p>
            </div>
          )}
        </div>
      </div>

      {/* Sticky bottom button */}
      {isHost && gameType && (gameType !== "avalon" || avalonValid) && (gameType !== "oddoneout" || oooValid) && (
        <div className="shrink-0 px-4 pb-4 pt-2 bg-[#0F0F23]">
          <div className="max-w-sm mx-auto">
            <button type="button" onClick={startGame} disabled={starting || players.length < 1}
              className="w-full bg-[#10B981] active:bg-[#059669] disabled:opacity-50 text-white font-bold py-4 rounded-xl text-lg transition-colors duration-200">
              {starting ? "Starting..." : `Start ${gameTypeLabel}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
