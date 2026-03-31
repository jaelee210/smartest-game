"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Game, Player, OddOneOutState, OddOneOutPhase } from "@/lib/types";
import { getLocationNames } from "@/lib/locations";

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatTime(seconds: number): string {
  const m = Math.floor(Math.max(0, seconds) / 60);
  const s = Math.max(0, seconds) % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function haptic(style: "light" | "medium" | "heavy" = "light") {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    navigator.vibrate(style === "heavy" ? 100 : style === "medium" ? 50 : 20);
  }
}

// ─── Connection status dot ───────────────────────────────────────────────────

function ConnectionDot({ connected }: { connected: boolean }) {
  return (
    <div className="flex items-center gap-1">
      <div className={`w-2 h-2 rounded-full ${connected ? "bg-[#10B981]" : "bg-[#F43F5E] animate-pulse"}`} />
      <span className="text-[10px] text-[#A78BFA]">{connected ? "Live" : "Reconnecting…"}</span>
    </div>
  );
}

// ─── Phase components ────────────────────────────────────────────────────────

// --- Location Reveal Phase ---
function LocationRevealPhase({
  ooo,
  me,
  players,
  submitting,
  onReady,
}: {
  ooo: OddOneOutState;
  me: Player;
  players: Player[];
  submitting: boolean;
  onReady: () => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const isSpy = me.id === ooo.spy_id;
  const hasReady = ooo.ready_players.includes(me.id);

  return (
    <div className="flex flex-col items-center justify-center flex-1 px-6 py-8 gap-6">
      <div className="text-center">
        <p className="text-4xl mb-2">🔍</p>
        <h1 className="text-2xl font-black text-white mb-1">Secret Briefing</h1>
        <p className="text-[#A78BFA] text-sm">Tap the card to reveal your role</p>
      </div>

      {/* Card */}
      <div
        className="w-full max-w-xs"
        style={{ perspective: "600px" }}
        onClick={() => { if (!flipped) { setFlipped(true); haptic("medium"); } }}
      >
        <div
          className="relative w-full transition-transform duration-500"
          style={{ transformStyle: "preserve-3d", transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)", minHeight: "200px" }}
        >
          {/* Front (face-down) */}
          <div
            className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[#1E1B4B] to-[#312E81] border-2 border-[#7C3AED]/40 flex flex-col items-center justify-center gap-3 cursor-pointer"
            style={{ backfaceVisibility: "hidden" }}
          >
            <div className="text-6xl">❓</div>
            <p className="text-[#A78BFA] font-semibold text-sm">Tap to reveal</p>
          </div>

          {/* Back (revealed) */}
          <div
            className={`absolute inset-0 rounded-2xl flex flex-col items-center justify-center gap-3 border-2 p-6 ${
              isSpy
                ? "bg-gradient-to-br from-[#1a0a0a] to-[#2d0a0a] border-[#EF4444]/50"
                : "bg-gradient-to-br from-[#0a1a0a] to-[#0a2d0a] border-[#10B981]/50"
            }`}
            style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
          >
            {isSpy ? (
              <>
                <div className="text-6xl">🕵️</div>
                <p className="text-[#EF4444] font-black text-xl text-center">You are the<br />Odd One Out</p>
                <p className="text-[#EF4444]/70 text-sm text-center">You don't know the location.<br />Blend in. Find the answer. Survive.</p>
              </>
            ) : (
              <>
                <div className="text-5xl">📍</div>
                <p className="text-[#10B981]/80 text-xs font-semibold uppercase tracking-widest">Location</p>
                <p className="text-[#10B981] font-black text-2xl text-center">{ooo.location}</p>
                <p className="text-[#10B981]/70 text-sm text-center">Prove you know the location<br />without giving it away.</p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Ready button */}
      {flipped && (
        <div className="w-full max-w-xs animate-slide-up">
          <button
            type="button"
            disabled={hasReady || submitting}
            onClick={onReady}
            style={{ touchAction: "manipulation" }}
            className="w-full bg-[#7C3AED] active:bg-[#6D28D9] disabled:opacity-50 text-white font-bold py-4 rounded-xl text-lg transition-colors duration-200"
          >
            {hasReady ? "Waiting for others…" : submitting ? "…" : "I'm Ready"}
          </button>
          <p className="text-center text-[#A78BFA] text-xs mt-2">
            {ooo.ready_players.length} / {players.length} ready
          </p>
        </div>
      )}
    </div>
  );
}

// --- Discussion Phase ---
function DiscussionPhase({
  ooo,
  me,
  players,
  submitting,
  onCallVote,
  onGuessLocation,
  onAdvanceTurn,
  secondsLeft,
}: {
  ooo: OddOneOutState;
  me: Player;
  players: Player[];
  submitting: boolean;
  onCallVote: () => void;
  onGuessLocation: () => void;
  onAdvanceTurn: () => void;
  secondsLeft: number;
}) {
  const isSpy = me.id === ooo.spy_id;
  const currentTurnId = ooo.turn_order[ooo.turn_index % ooo.turn_order.length];
  const isMyTurn = me.id === currentTurnId;
  const currentPlayer = players.find((p) => p.id === currentTurnId);
  const timerRed = secondsLeft < 60;
  const timerOrange = secondsLeft < 120 && !timerRed;

  function playerName(id: string) {
    return players.find((p) => p.id === id)?.name ?? "?";
  }
  function playerEmoji(id: string) {
    return players.find((p) => p.id === id)?.emoji ?? "😶";
  }

  return (
    <div className="flex flex-col h-full">
      {/* Timer bar */}
      <div className="px-4 pt-4 pb-2">
        <div className="flex items-center justify-between mb-1.5">
          <p className="text-[10px] text-[#A78BFA] uppercase tracking-widest font-semibold">Time Remaining</p>
          <span className={`font-black text-2xl tabular-nums ${timerRed ? "text-[#EF4444]" : timerOrange ? "text-[#F59E0B]" : "text-white"}`}>
            {formatTime(secondsLeft)}
          </span>
        </div>
        <div className="w-full h-1.5 bg-[#1E1B4B] rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-1000 ${timerRed ? "bg-[#EF4444]" : timerOrange ? "bg-[#F59E0B]" : "bg-[#7C3AED]"}`}
            style={{ width: `${Math.max(0, (secondsLeft / (ooo.timer_minutes * 60)) * 100)}%` }}
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-3">
        {/* Current turn */}
        <div className={`rounded-xl p-4 border text-center ${
          isMyTurn
            ? "bg-[#7C3AED]/20 border-[#7C3AED]/50"
            : "bg-[#1E1B4B] border-[#7C3AED]/15"
        }`}>
          <p className="text-[10px] text-[#A78BFA] uppercase tracking-widest font-semibold mb-1">Asking Now</p>
          <div className="flex items-center justify-center gap-2">
            <span className="text-2xl">{playerEmoji(currentTurnId)}</span>
            <p className={`font-bold text-lg ${isMyTurn ? "text-[#A78BFA]" : "text-white"}`}>
              {isMyTurn ? "You" : playerName(currentTurnId)}
            </p>
          </div>
          {isMyTurn && (
            <p className="text-xs text-[#A78BFA] mt-1">Ask any player a question about the location</p>
          )}
        </div>

        {/* Players list */}
        <div>
          <p className="text-[10px] text-[#A78BFA] uppercase tracking-wide font-semibold mb-1.5">Players</p>
          <div className="space-y-1.5">
            {players.map((p) => (
              <div key={p.id} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 border ${
                p.id === currentTurnId
                  ? "bg-[#7C3AED]/10 border-[#7C3AED]/40"
                  : "bg-[#1E1B4B] border-[#7C3AED]/10"
              }`}>
                <span className="text-lg">{p.emoji || "😶"}</span>
                <span className="font-medium text-sm flex-1 text-white">{p.name}</span>
                {p.id === me.id && <span className="text-[10px] text-[#A78BFA] font-semibold">You</span>}
                {p.id === currentTurnId && p.id !== me.id && <span className="text-[10px] text-[#7C3AED] font-bold">🎤 Asking</span>}
              </div>
            ))}
          </div>
        </div>

        {/* Spy hint */}
        {isSpy && (
          <div className="bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-xl p-3">
            <p className="text-[#EF4444] text-xs font-semibold text-center">
              🕵️ You are the Odd One Out — blend in, or guess the location to win!
            </p>
          </div>
        )}
      </div>

      {/* Action buttons */}
      <div className="px-4 pb-6 space-y-2.5">
        {isMyTurn && (
          <button
            type="button"
            onClick={onAdvanceTurn}
            disabled={submitting}
            style={{ touchAction: "manipulation" }}
            className="w-full bg-[#1E1B4B] active:bg-[#312E81] border border-[#7C3AED]/30 text-white font-semibold py-3.5 rounded-xl transition-colors duration-200"
          >
            Done Asking → Pass Turn
          </button>
        )}
        {isSpy && (
          <button
            type="button"
            onClick={onGuessLocation}
            disabled={submitting}
            style={{ touchAction: "manipulation" }}
            className="w-full bg-[#EF4444] active:bg-[#DC2626] disabled:opacity-50 text-white font-bold py-3.5 rounded-xl transition-colors duration-200"
          >
            🎯 Guess the Location
          </button>
        )}
        <button
          type="button"
          onClick={onCallVote}
          disabled={submitting}
          style={{ touchAction: "manipulation" }}
          className="w-full bg-[#F59E0B] active:bg-[#D97706] disabled:opacity-50 text-white font-bold py-3.5 rounded-xl transition-colors duration-200"
        >
          🗳️ Call a Vote
        </button>
      </div>
    </div>
  );
}

// --- Voting Phase ---
function VotingPhase({
  ooo,
  me,
  players,
  submitting,
  onVote,
}: {
  ooo: OddOneOutState;
  me: Player;
  players: Player[];
  submitting: boolean;
  onVote: (vote: "guilty" | "innocent") => void;
}) {
  const accused = players.find((p) => p.id === ooo.vote_accusation);
  const caller = players.find((p) => p.id === ooo.vote_caller);
  const myVote = ooo.votes[me.id];
  const totalVotes = Object.keys(ooo.votes).length;
  const guiltyCount = Object.values(ooo.votes).filter((v) => v === "guilty").length;
  const innocentCount = Object.values(ooo.votes).filter((v) => v === "innocent").length;

  return (
    <div className="flex flex-col items-center justify-center flex-1 px-6 py-8 gap-5">
      <div className="text-center">
        <div className="text-4xl mb-2">⚖️</div>
        <h2 className="text-xl font-black text-white">Vote!</h2>
        {caller && (
          <p className="text-[#A78BFA] text-sm mt-1">
            {caller.id === me.id ? "You called" : `${caller.name} called`} a vote
          </p>
        )}
      </div>

      {/* Accused player */}
      {accused && (
        <div className="w-full max-w-xs bg-[#F59E0B]/10 border-2 border-[#F59E0B]/50 rounded-2xl p-5 text-center">
          <p className="text-[10px] text-[#F59E0B] uppercase tracking-widest font-bold mb-2">Accused</p>
          <div className="text-5xl mb-2">{accused.emoji || "😶"}</div>
          <p className="text-white font-black text-xl">{accused.name}</p>
          <p className="text-[#F59E0B]/70 text-sm mt-1">Is this the Odd One Out?</p>
        </div>
      )}

      {/* Vote tally */}
      <div className="w-full max-w-xs flex gap-3">
        <div className="flex-1 bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-xl p-3 text-center">
          <p className="text-[#EF4444] font-black text-2xl">{guiltyCount}</p>
          <p className="text-xs text-[#EF4444]/70">Guilty</p>
        </div>
        <div className="flex-1 bg-[#10B981]/10 border border-[#10B981]/30 rounded-xl p-3 text-center">
          <p className="text-[#10B981] font-black text-2xl">{innocentCount}</p>
          <p className="text-xs text-[#10B981]/70">Innocent</p>
        </div>
      </div>
      <p className="text-[#A78BFA] text-xs">{totalVotes} / {players.length} voted</p>

      {/* Vote buttons */}
      {!myVote ? (
        <div className="w-full max-w-xs space-y-2.5">
          <button
            type="button"
            onClick={() => onVote("guilty")}
            disabled={submitting || accused?.id === me.id}
            style={{ touchAction: "manipulation" }}
            className="w-full bg-[#EF4444] active:bg-[#DC2626] disabled:opacity-50 text-white font-bold py-4 rounded-xl text-lg transition-colors duration-200"
          >
            👎 Guilty
          </button>
          <button
            type="button"
            onClick={() => onVote("innocent")}
            disabled={submitting || accused?.id === me.id}
            style={{ touchAction: "manipulation" }}
            className="w-full bg-[#10B981] active:bg-[#059669] disabled:opacity-50 text-white font-bold py-4 rounded-xl text-lg transition-colors duration-200"
          >
            👍 Innocent
          </button>
          {accused?.id === me.id && (
            <p className="text-center text-[#A78BFA] text-sm">You can't vote on yourself</p>
          )}
        </div>
      ) : (
        <div className="w-full max-w-xs text-center">
          <p className="text-white font-bold text-lg">
            You voted {myVote === "guilty" ? "👎 Guilty" : "👍 Innocent"}
          </p>
          <p className="text-[#A78BFA] text-sm mt-1">Waiting for others…</p>
        </div>
      )}
    </div>
  );
}

// --- Results Phase ---
function ResultsPhase({
  ooo,
  players,
  me,
  isHost,
  onPlayAgain,
}: {
  ooo: OddOneOutState;
  players: Player[];
  me: Player;
  isHost: boolean;
  onPlayAgain: () => void;
}) {
  const spy = players.find((p) => p.id === ooo.spy_id);
  const spyWon = ooo.winner === "spy";

  function reasonText() {
    switch (ooo.win_reason) {
      case "survived": return "The Odd One Out survived the timer!";
      case "guessed_location": return `The Odd One Out correctly guessed "${ooo.location}"!`;
      case "voted_out": return spyWon
        ? "The wrong player was voted out — Odd One Out escapes!"
        : "Players successfully voted out the Odd One Out!";
      case "wrong_guess": return `The Odd One Out guessed wrong${ooo.spy_guess ? ` ("${ooo.spy_guess}")` : ""}!`;
      default: return "";
    }
  }

  return (
    <div className="flex flex-col items-center justify-center flex-1 px-6 py-8 gap-5">
      {/* Winner banner */}
      <div className={`text-center animate-pop-in`}>
        <div className="text-6xl mb-3">{spyWon ? "🕵️" : "🎉"}</div>
        <h2 className={`text-3xl font-black mb-1 ${spyWon ? "text-[#EF4444]" : "text-[#10B981]"}`}>
          {spyWon ? "Odd One Out Wins!" : "Players Win!"}
        </h2>
        <p className="text-[#A78BFA] text-sm px-4">{reasonText()}</p>
      </div>

      {/* Location reveal */}
      <div className="w-full max-w-xs bg-[#1E1B4B] border border-[#7C3AED]/30 rounded-2xl p-5 text-center">
        <p className="text-[10px] text-[#A78BFA] uppercase tracking-widest font-semibold mb-1">The Location Was</p>
        <p className="text-white font-black text-2xl">📍 {ooo.location}</p>
      </div>

      {/* Spy reveal */}
      {spy && (
        <div className={`w-full max-w-xs rounded-2xl p-5 text-center border-2 ${
          spyWon
            ? "bg-[#EF4444]/10 border-[#EF4444]/40"
            : "bg-[#1E1B4B] border-[#7C3AED]/20"
        }`}>
          <p className="text-[10px] text-[#A78BFA] uppercase tracking-widest font-semibold mb-2">The Odd One Out</p>
          <div className="text-4xl mb-1">{spy.emoji || "🕵️"}</div>
          <p className="text-white font-bold text-lg">{spy.name}</p>
          {spy.id === me.id && <p className="text-[#A78BFA] text-xs mt-1">That was you!</p>}
        </div>
      )}

      {isHost && (
        <button
          type="button"
          onClick={onPlayAgain}
          style={{ touchAction: "manipulation" }}
          className="w-full max-w-xs bg-[#7C3AED] active:bg-[#6D28D9] text-white font-bold py-4 rounded-xl text-lg transition-colors duration-200"
        >
          Play Again
        </button>
      )}
    </div>
  );
}

// ─── Modals ──────────────────────────────────────────────────────────────────

function VoteCallerModal({
  players,
  myId,
  onSelect,
  onCancel,
}: {
  players: Player[];
  myId: string;
  onSelect: (id: string) => void;
  onCancel: () => void;
}) {
  const candidates = players.filter((p) => p.id !== myId);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60">
      <div className="w-full max-w-sm bg-[#0F0F23] rounded-t-2xl border border-[#7C3AED]/30 p-5 pb-8">
        <h3 className="text-white font-black text-lg text-center mb-1">Who do you suspect?</h3>
        <p className="text-[#A78BFA] text-sm text-center mb-4">Accuse a player of being the Odd One Out</p>
        <div className="space-y-2">
          {candidates.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p.id)}
              style={{ touchAction: "manipulation" }}
              className="w-full flex items-center gap-3 bg-[#1E1B4B] active:bg-[#312E81] border border-[#7C3AED]/15 rounded-xl px-4 py-3 transition-colors duration-200"
            >
              <span className="text-2xl">{p.emoji || "😶"}</span>
              <span className="text-white font-semibold">{p.name}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onCancel}
          style={{ touchAction: "manipulation" }}
          className="w-full mt-3 text-[#A78BFA] active:text-white text-sm py-2 transition-colors duration-200"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function LocationGuessModal({
  onSelect,
  onCancel,
}: {
  onSelect: (location: string) => void;
  onCancel: () => void;
}) {
  const allLocations = getLocationNames();
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60">
      <div className="w-full max-w-sm bg-[#0F0F23] rounded-t-2xl border border-[#7C3AED]/30 flex flex-col" style={{ maxHeight: "75dvh" }}>
        <div className="p-5 pb-3 border-b border-[#7C3AED]/15">
          <h3 className="text-white font-black text-lg text-center">Guess the Location</h3>
          <p className="text-[#A78BFA] text-sm text-center mt-1">Pick what you think the location is</p>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-1.5">
          {allLocations.map((loc) => (
            <button
              key={loc}
              type="button"
              onClick={() => onSelect(loc)}
              style={{ touchAction: "manipulation" }}
              className="w-full text-left bg-[#1E1B4B] active:bg-[#312E81] border border-[#7C3AED]/15 rounded-xl px-4 py-3 text-white font-medium transition-colors duration-200"
            >
              📍 {loc}
            </button>
          ))}
        </div>
        <div className="p-4 border-t border-[#7C3AED]/15">
          <button
            type="button"
            onClick={onCancel}
            style={{ touchAction: "manipulation" }}
            className="w-full text-[#A78BFA] active:text-white text-sm py-2 transition-colors duration-200"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main page ───────────────────────────────────────────────────────────────

export default function OddOneOutPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [myId, setMyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Modal state
  const [showVoteModal, setShowVoteModal] = useState(false);
  const [showGuessModal, setShowGuessModal] = useState(false);

  // Timer state
  const [secondsLeft, setSecondsLeft] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerExpiredRef = useRef(false);
  const submittingRef = useRef(false);

  const ooo = game?.oddoneout_state as OddOneOutState | undefined;
  const me = players.find((p) => p.id === myId);
  const isHost = me?.is_host ?? false;

  // ── Data loading ────────────────────────────────────────────────────────────

  useEffect(() => {
    const playerId = localStorage.getItem("playerId");
    setMyId(playerId);

    // Player channel is set up inside load() once we have the game ID,
    // so we can add a game_id filter and avoid receiving unrelated updates.
    let playerChannel: ReturnType<typeof supabase.channel> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;

    const gameChannel = supabase
      .channel(`ooo-game-${code}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `code=eq.${code}` }, (payload) => {
        const updated = payload.new as Game;
        setGame(updated);
        if (updated.status === "waiting") router.push(`/lobby/${code}`);
      })
      .on("system", {}, (status) => {
        setConnected(status === "SUBSCRIBED");
      })
      .subscribe((status) => setConnected(status === "SUBSCRIBED"));

    async function load() {
      const { data: gameData } = await supabase.from("games").select().eq("code", code).single();
      if (!gameData || gameData.game_type !== "oddoneout") { router.push("/"); return; }
      setGame(gameData);
      const { data: playerData } = await supabase.from("players").select().eq("game_id", gameData.id);
      setPlayers(playerData || []);
      setLoading(false);

      // Set up player subscription with game_id filter now that we have the ID.
      playerChannel = supabase
        .channel(`ooo-players-${code}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "players", filter: `game_id=eq.${gameData.id}` }, (payload) => {
          setPlayers((prev) => prev.map((p) => p.id === payload.new.id ? (payload.new as Player) : p));
        })
        .subscribe();

      poll = setInterval(async () => {
        const { data: gd } = await supabase.from("games").select().eq("code", code).single();
        if (!gd) return;
        if (gd.status === "waiting") { router.push(`/lobby/${code}`); return; }
        setGame(gd);
        const { data: pd } = await supabase.from("players").select().eq("game_id", gd.id);
        if (pd) setPlayers(pd);
      }, 3000);
    }

    load();

    return () => {
      supabase.removeChannel(gameChannel);
      if (playerChannel) supabase.removeChannel(playerChannel);
      if (poll) clearInterval(poll);
    };
  }, [code, router]);

  // ── Timer countdown ─────────────────────────────────────────────────────────

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!ooo || ooo.phase !== "discussion") return;

    timerExpiredRef.current = false;

    function tick() {
      const remaining = Math.floor((new Date(ooo!.timer_end).getTime() - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, remaining));

      if (remaining <= 0 && !timerExpiredRef.current) {
        timerExpiredRef.current = true;
        handleTimerExpired();
      }
    }

    tick();
    timerRef.current = setInterval(tick, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ooo?.timer_end, ooo?.phase]);

  // ── Fresh state fetcher ─────────────────────────────────────────────────────

  const fetchFresh = useCallback(async (): Promise<OddOneOutState | null> => {
    if (!game) return null;
    const { data } = await supabase.from("games").select("oddoneout_state").eq("id", game.id).single();
    return (data?.oddoneout_state as OddOneOutState) ?? null;
  }, [game]);

  // ── Timer expired → spy wins ────────────────────────────────────────────────

  async function handleTimerExpired() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    const fresh = await fetchFresh();
    if (!fresh || fresh.phase !== "discussion") { submittingRef.current = false; return; }
    await supabase.from("games").update({
      status: "finished",
      oddoneout_state: {
        ...fresh,
        phase: "results",
        winner: "spy",
        win_reason: "survived",
      },
    }).eq("id", game!.id);
    submittingRef.current = false;
  }

  // ── Role ready ──────────────────────────────────────────────────────────────

  async function handleRoleReady() {
    if (!myId || !game) return;
    setSubmitting(true);

    // Use the RPC for an atomic append — prevents two simultaneous clicks from
    // overwriting each other's ready state.
    await supabase.rpc("ooo_mark_ready", { p_game_id: game.id, p_player_id: myId });

    // Fetch fresh state AND a live player count to avoid stale closure reads.
    const [fresh, countResult] = await Promise.all([
      fetchFresh(),
      supabase.from("players").select("id", { count: "exact", head: true }).eq("game_id", game.id),
    ]);
    if (!fresh || fresh.phase !== "location_reveal") { setSubmitting(false); return; }

    const playerCount = countResult.count ?? players.length;
    if (fresh.ready_players.length >= playerCount) {
      haptic("heavy");
      await supabase.from("games").update({
        status: "playing",
        oddoneout_state: { ...fresh, phase: "discussion" },
      }).eq("id", game.id);
    }
    setSubmitting(false);
  }

  // ── Advance turn ────────────────────────────────────────────────────────────

  async function handleAdvanceTurn() {
    if (!game || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    const fresh = await fetchFresh();
    if (!fresh || fresh.phase !== "discussion") { setSubmitting(false); submittingRef.current = false; return; }
    await supabase.from("games").update({
      oddoneout_state: { ...fresh, turn_index: fresh.turn_index + 1 },
    }).eq("id", game.id);
    submittingRef.current = false;
    setSubmitting(false);
  }

  // ── Call vote ───────────────────────────────────────────────────────────────

  async function handleCallVote(accusedId: string) {
    if (!myId || !game || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setShowVoteModal(false);
    haptic("medium");
    const fresh = await fetchFresh();
    if (!fresh || fresh.phase !== "discussion") { setSubmitting(false); submittingRef.current = false; return; }
    await supabase.from("games").update({
      oddoneout_state: {
        ...fresh,
        phase: "voting",
        vote_accusation: accusedId,
        vote_caller: myId,
        votes: {},
      },
    }).eq("id", game.id);
    submittingRef.current = false;
    setSubmitting(false);
  }

  // ── Submit vote ─────────────────────────────────────────────────────────────

  async function handleVote(vote: "guilty" | "innocent") {
    if (!myId || !game || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    haptic("medium");

    // Use the RPC for atomic vote merge — prevents simultaneous votes from
    // overwriting each other's entry in the votes record.
    await supabase.rpc("ooo_submit_vote", { p_game_id: game.id, p_player_id: myId, p_vote: vote });

    // Fetch fresh state AND live player count after the atomic write.
    const [fresh, countResult] = await Promise.all([
      fetchFresh(),
      supabase.from("players").select("id", { count: "exact", head: true }).eq("game_id", game.id),
    ]);
    if (!fresh || fresh.phase !== "voting") { setSubmitting(false); submittingRef.current = false; return; }

    const totalPlayers = countResult.count ?? players.length;
    const guiltyCount = Object.values(fresh.votes).filter((v) => v === "guilty").length;
    const innocentCount = Object.values(fresh.votes).filter((v) => v === "innocent").length;
    const majority = Math.ceil(totalPlayers / 2);
    const allVoted = Object.keys(fresh.votes).length >= totalPlayers - 1; // accused can't vote

    // Majority guilty → vote outcome determined
    if (guiltyCount >= majority) {
      haptic("heavy");
      const spyWasAccused = fresh.vote_accusation === fresh.spy_id;
      await supabase.from("games").update({
        status: "finished",
        oddoneout_state: {
          ...fresh,
          phase: "results",
          winner: spyWasAccused ? "players" : "spy",
          win_reason: "voted_out",
        },
      }).eq("id", game.id);
    } else if (innocentCount >= majority || allVoted) {
      // Not enough guilty — resume discussion
      await supabase.from("games").update({
        oddoneout_state: {
          ...fresh,
          phase: "discussion",
          vote_accusation: undefined,
          vote_caller: undefined,
          votes: {},
        },
      }).eq("id", game.id);
    }
    // else: vote is in flight, other players still need to vote — no write needed
    submittingRef.current = false;
    setSubmitting(false);
  }

  // ── Spy guesses location ────────────────────────────────────────────────────

  async function handleGuessLocation(guessedLocation: string) {
    if (!myId || !game || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setShowGuessModal(false);
    haptic("heavy");
    const fresh = await fetchFresh();
    if (!fresh || fresh.phase !== "discussion") { setSubmitting(false); submittingRef.current = false; return; }

    const correct = guessedLocation.toLowerCase().trim() === fresh.location.toLowerCase().trim();
    await supabase.from("games").update({
      status: "finished",
      oddoneout_state: {
        ...fresh,
        phase: "results",
        spy_guess: guessedLocation,
        winner: correct ? "spy" : "players",
        win_reason: correct ? "guessed_location" : "wrong_guess",
      },
    }).eq("id", game.id);
    submittingRef.current = false;
    setSubmitting(false);
  }

  // ── Bot logic (host-driven) ─────────────────────────────────────────────

  // Location reveal: bots mark ready
  useEffect(() => {
    if (!isHost || !ooo || ooo.phase !== "location_reveal" || !game) return;
    const bots = players.filter((p) => p.is_bot && !ooo.ready_players.includes(p.id));
    if (!bots.length) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const bot of bots) {
      const t = setTimeout(async () => {
        if (cancelled) return;
        await supabase.rpc("ooo_mark_ready", { p_game_id: game.id, p_player_id: bot.id });
        const [fresh, countResult] = await Promise.all([
          fetchFresh(),
          supabase.from("players").select("id", { count: "exact", head: true }).eq("game_id", game.id),
        ]);
        if (!fresh || fresh.phase !== "location_reveal") return;
        const playerCount = countResult.count ?? players.length;
        if (fresh.ready_players.length >= playerCount) {
          await supabase.from("games").update({
            status: "playing",
            oddoneout_state: { ...fresh, phase: "discussion" },
          }).eq("id", game.id);
        }
      }, 2000 + Math.random() * 4000);
      timers.push(t);
    }
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, ooo?.phase, game?.id]);

  // Discussion: auto-pass turn when it's a bot's turn
  useEffect(() => {
    if (!isHost || !ooo || ooo.phase !== "discussion" || !game) return;
    const currentTurnId = ooo.turn_order[ooo.turn_index % ooo.turn_order.length];
    const currentBot = players.find((p) => p.is_bot && p.id === currentTurnId);
    if (!currentBot) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      if (cancelled) return;
      const fresh = await fetchFresh();
      if (!fresh || fresh.phase !== "discussion") return;
      if (fresh.turn_order[fresh.turn_index % fresh.turn_order.length] !== currentBot.id) return;
      await supabase.from("games").update({
        oddoneout_state: { ...fresh, turn_index: fresh.turn_index + 1 },
      }).eq("id", game.id);
    }, 5000 + Math.random() * 5000);
    return () => { cancelled = true; clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, ooo?.turn_index, ooo?.phase, game?.id]);

  // Discussion: bot spy randomly guesses the location
  useEffect(() => {
    if (!isHost || !ooo || ooo.phase !== "discussion" || !game) return;
    const spyBot = players.find((p) => p.is_bot && p.id === ooo.spy_id);
    if (!spyBot) return;
    const timerEnd = new Date(ooo.timer_end).getTime();
    const now = Date.now();
    const remaining = timerEnd - now;
    if (remaining <= 0) return;
    // Guess at 40-70% through the remaining time
    const guessAt = remaining * (0.4 + Math.random() * 0.3);
    let cancelled = false;
    const t = setTimeout(async () => {
      if (cancelled) return;
      const fresh = await fetchFresh();
      if (!fresh || fresh.phase !== "discussion") return;
      const allLocations = getLocationNames();
      const guessedLocation = allLocations[Math.floor(Math.random() * allLocations.length)];
      const correct = guessedLocation.toLowerCase().trim() === fresh.location.toLowerCase().trim();
      await supabase.from("games").update({
        status: "finished",
        oddoneout_state: { ...fresh, phase: "results", spy_guess: guessedLocation, winner: correct ? "spy" : "players", win_reason: correct ? "guessed_location" : "wrong_guess" },
      }).eq("id", game.id);
    }, guessAt);
    return () => { cancelled = true; clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, ooo?.phase, ooo?.spy_id, game?.id]);

  // Voting: bots submit votes sequentially
  useEffect(() => {
    if (!isHost || !ooo || ooo.phase !== "voting" || !game) return;
    const accusedId = ooo.vote_accusation;
    const bots = players.filter((p) => p.is_bot && p.id !== accusedId && !(p.id in ooo.votes));
    if (!bots.length) return;
    let cancelled = false;

    async function processBotVotes() {
      for (const bot of bots) {
        if (cancelled) return;
        await new Promise((r) => setTimeout(r, 800 + Math.random() * 2200));
        if (cancelled) return;
        await supabase.rpc("ooo_submit_vote", {
          p_game_id: game!.id,
          p_player_id: bot.id,
          p_vote: ooo!.spy_id === accusedId ? (Math.random() < 0.5 ? "guilty" : "innocent") : (Math.random() < 0.3 ? "guilty" : "innocent"),
        });
        const [fresh, countResult] = await Promise.all([
          fetchFresh(),
          supabase.from("players").select("id", { count: "exact", head: true }).eq("game_id", game!.id),
        ]);
        if (!fresh || fresh.phase !== "voting") return;
        const totalPlayers = countResult.count ?? players.length;
        const guiltyCount = Object.values(fresh.votes).filter((v) => v === "guilty").length;
        const innocentCount = Object.values(fresh.votes).filter((v) => v === "innocent").length;
        const majority = Math.ceil(totalPlayers / 2);
        const allVoted = Object.keys(fresh.votes).length >= totalPlayers - 1;
        if (guiltyCount >= majority) {
          const spyWasAccused = fresh.vote_accusation === fresh.spy_id;
          await supabase.from("games").update({
            status: "finished",
            oddoneout_state: { ...fresh, phase: "results", winner: spyWasAccused ? "players" : "spy", win_reason: "voted_out" },
          }).eq("id", game!.id);
          return;
        } else if (innocentCount >= majority || allVoted) {
          await supabase.from("games").update({
            oddoneout_state: { ...fresh, phase: "discussion", vote_accusation: undefined, vote_caller: undefined, votes: {} },
          }).eq("id", game!.id);
          return;
        }
      }
    }

    const t = setTimeout(processBotVotes, 500);
    return () => { cancelled = true; clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, ooo?.phase, ooo?.vote_accusation, game?.id]);

  // ── Play again ──────────────────────────────────────────────────────────────

  async function handlePlayAgain() {
    if (!game) return;
    setSubmitting(true);
    await supabase.from("games").update({
      status: "waiting",
      oddoneout_state: null,
    }).eq("id", game.id);
    for (const p of players) {
      await supabase.from("players").update({
        score: 0, is_ready: false, finished_at: null, answers: [], ww_my_bets: {},
      }).eq("id", p.id);
    }
    router.push(`/lobby/${code}`);
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0F0F23]">
        <div className="text-4xl animate-pulse">🔍</div>
      </div>
    );
  }

  if (!game || !ooo || !me) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0F0F23] gap-3">
        <div className="text-4xl">😕</div>
        <p className="text-[#A78BFA]">Game not found.</p>
        <button type="button" onClick={() => router.push("/")} className="text-[#7C3AED] underline text-sm">Go Home</button>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] flex flex-col bg-[#0F0F23] text-white overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#7C3AED]/15 flex-shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xl">🔍</span>
          <span className="font-black text-sm text-white">Odd One Out</span>
        </div>
        <ConnectionDot connected={connected} />
      </div>

      {/* Error toast */}
      {error && (
        <div className="mx-4 mt-2 bg-[#F43F5E]/20 border border-[#F43F5E]/40 rounded-lg px-3 py-2 animate-error-shake flex-shrink-0" role="alert">
          <p className="text-[#F43F5E] text-sm text-center">{error}</p>
        </div>
      )}

      {/* Phase content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {ooo.phase === "location_reveal" && (
          <LocationRevealPhase
            ooo={ooo}
            me={me}
            players={players}
            submitting={submitting}
            onReady={handleRoleReady}
          />
        )}

        {ooo.phase === "discussion" && (
          <DiscussionPhase
            ooo={ooo}
            me={me}
            players={players}
            submitting={submitting}
            secondsLeft={secondsLeft}
            onCallVote={() => setShowVoteModal(true)}
            onGuessLocation={() => setShowGuessModal(true)}
            onAdvanceTurn={handleAdvanceTurn}
          />
        )}

        {ooo.phase === "voting" && (
          <VotingPhase
            ooo={ooo}
            me={me}
            players={players}
            submitting={submitting}
            onVote={handleVote}
          />
        )}

        {ooo.phase === "results" && (
          <ResultsPhase
            ooo={ooo}
            players={players}
            me={me}
            isHost={isHost}
            onPlayAgain={handlePlayAgain}
          />
        )}
      </div>

      {/* Modals */}
      {showVoteModal && (
        <VoteCallerModal
          players={players}
          myId={me.id}
          onSelect={handleCallVote}
          onCancel={() => setShowVoteModal(false)}
        />
      )}

      {showGuessModal && (
        <LocationGuessModal
          onSelect={handleGuessLocation}
          onCancel={() => setShowGuessModal(false)}
        />
      )}
    </div>
  );
}
