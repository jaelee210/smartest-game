"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Game, Question, Player } from "@/lib/types";

const PLAYER_COLORS = [
  "from-[#7C3AED] to-[#A78BFA]",
  "from-[#3B82F6] to-[#60A5FA]",
  "from-[#10B981] to-[#34D399]",
  "from-[#F59E0B] to-[#FBBF24]",
  "from-[#F43F5E] to-[#FB7185]",
  "from-[#06B6D4] to-[#22D3EE]",
  "from-[#8B5CF6] to-[#C4B5FD]",
  "from-[#EC4899] to-[#F9A8D4]",
];

export default function GamePage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  const [game, setGame] = useState<Game | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answers, setAnswers] = useState<
    { questionId: number; selected: number; correct: boolean }[]
  >([]);
  const [timeLeft, setTimeLeft] = useState(0);
  const [finished, setFinished] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [players, setPlayers] = useState<Player[]>([]);
  const [questionKey, setQuestionKey] = useState(0);
  const [feedback, setFeedback] = useState<"correct" | "wrong" | null>(null);
  const finishedRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const botActiveRef = useRef(false); // prevent restarting bot loops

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

    const orig = {
      overflow: document.body.style.overflow,
      position: document.body.style.position,
      width: document.body.style.width,
    };
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.width = "100%";

    return () => {
      if (vv) {
        vv.removeEventListener("resize", sync);
        vv.removeEventListener("scroll", sync);
      }
      document.body.style.overflow = orig.overflow;
      document.body.style.position = orig.position;
      document.body.style.width = orig.width;
    };
  }, []);

  const finishGame = useCallback(
    async (finalScore: number, finalAnswers: typeof answers) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setFinished(true);

      const playerId = localStorage.getItem("playerId");
      if (playerId) {
        await supabase
          .from("players")
          .update({ score: finalScore, answers: finalAnswers, finished_at: new Date().toISOString() })
          .eq("id", playerId);
      }

      router.push(`/results/${code}`);
    },
    [code, router]
  );

  useEffect(() => {
    async function loadGame() {
      const { data: gameData } = await supabase.from("games").select().eq("code", code).single();
      if (!gameData) { router.push("/"); return; }
      // If game hasn't started yet, wait and retry (host may still be updating status)
      if (gameData.status !== "playing") {
        setTimeout(() => loadGame(), 1000);
        return;
      }

      setGame(gameData);
      // Load all questions — game ends when timer runs out, not when questions run out
      setQuestions(gameData.questions as Question[]);

      const elapsed = Math.floor((Date.now() - new Date(gameData.started_at!).getTime()) / 1000);
      const remaining = Math.max(0, gameData.timer_seconds - elapsed);
      setTimeLeft(remaining);
      if (remaining === 0) { finishGame(0, []); return; }

      const { data: playerData } = await supabase.from("players").select().eq("game_id", gameData.id);
      setPlayers(playerData || []);
      setLoading(false);
    }
    loadGame();
  }, [code, router, finishGame]);

  // Realtime + polling
  useEffect(() => {
    if (!game) return;
    const channel = supabase.channel(`race-${game.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "players", filter: `game_id=eq.${game.id}` },
        (payload) => { setPlayers((prev) => prev.map((p) => p.id === payload.new.id ? (payload.new as Player) : p)); }
      ).subscribe();
    const poll = setInterval(async () => {
      const { data } = await supabase.from("players").select().eq("game_id", game.id);
      if (data) setPlayers(data);
    }, 3000);
    return () => { supabase.removeChannel(channel); clearInterval(poll); };
  }, [game]);

  useEffect(() => {
    if (loading || finished || timeLeft <= 0) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => { if (prev <= 1) { clearInterval(interval); return 0; } return prev - 1; });
    }, 1000);
    return () => clearInterval(interval);
  }, [loading, finished]);

  useEffect(() => {
    if (!loading && timeLeft === 0 && !finished) finishGame(score, answers);
  }, [timeLeft, loading, finished, finishGame, score, answers]);

  // ── Bot simulation (host-driven) ──────────────────────────────────────────
  const myPlayerId = typeof window !== "undefined" ? localStorage.getItem("playerId") : null;
  const isHost = players.find((p) => p.id === myPlayerId)?.is_host ?? false;

  useEffect(() => {
    if (!isHost || loading || game?.status !== "playing" || !questions.length) return;
    const bots = players.filter((p) => p.is_bot);
    if (!bots.length || botActiveRef.current) return;
    botActiveRef.current = true;

    const deductPoints = game?.deduct_points ?? false;
    const cancelFlags: Record<string, boolean> = {};

    for (const bot of bots) {
      cancelFlags[bot.id] = false;
      let botScore = bot.score || 0;
      let qIdx = 0;

      function scheduleNext(id: string) {
        if (cancelFlags[id] || finishedRef.current) return;
        const delay = 1000 + Math.random() * 3000;
        setTimeout(() => {
          if (cancelFlags[id] || finishedRef.current || qIdx >= questions.length) return;
          const q = questions[qIdx++];
          const correct = Math.random() < 0.7;
          if (correct) botScore++;
          else if (deductPoints) botScore = Math.max(0, botScore - 1);
          supabase.from("players").update({ score: botScore }).eq("id", id);
          scheduleNext(id);
        }, delay);
      }

      scheduleNext(bot.id);
    }

    return () => {
      for (const id of Object.keys(cancelFlags)) cancelFlags[id] = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, loading, game?.status, game?.id]);

  // Mark bots as finished when game ends
  useEffect(() => {
    if (!isHost || !finished) return;
    const bots = players.filter((p) => p.is_bot);
    if (!bots.length) return;
    for (const bot of bots) {
      supabase.from("players").update({ finished_at: new Date().toISOString() }).eq("id", bot.id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, isHost]);

  async function updateScoreRealtime(newScore: number) {
    const pid = localStorage.getItem("playerId");
    if (pid) await supabase.from("players").update({ score: newScore }).eq("id", pid);
  }

  function processAnswer(userAnswer: number) {
    if (finished) return;
    const question = questions[currentIndex];
    const correct = userAnswer === question.answer;

    // Score: +1 for correct, -1 for wrong if deduct_points is on (min 0)
    let newScore = score;
    if (correct) {
      newScore = score + 1;
    } else if (game?.deduct_points) {
      newScore = Math.max(0, score - 1);
    }

    const newAnswers = [...answers, { questionId: question.id, selected: userAnswer, correct }];

    setScore(newScore);
    setAnswers(newAnswers);
    setFeedback(correct ? "correct" : "wrong");
    updateScoreRealtime(newScore);

    // Show feedback briefly then move on
    setTimeout(() => {
      setFeedback(null);
      // Always move to next question — there are 500 so they won't run out
      setCurrentIndex((prev) => prev + 1);
      setQuestionKey((prev) => prev + 1);
      setTypedAnswer("");
    }, 400);
  }

  function handleChoiceAnswer(option: number) {
    if (finished || selected !== null) return;
    setSelected(option);
    setTimeout(() => { setSelected(null); processAnswer(option); }, 250);
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><div className="text-4xl">🧠</div></div>;
  }

  const question = questions[currentIndex];

  // Safety: if we've somehow run out of questions, finish the game
  if (!question && !loading && questions.length > 0) {
    finishGame(score, answers);
    return <div className="min-h-screen flex items-center justify-center"><div className="text-4xl">🎉</div></div>;
  }

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const timerPercent = game ? (timeLeft / game.timer_seconds) * 100 : 100;
  const isUrgent = timeLeft <= 5 && timeLeft > 0;
  const playerId = localStorage.getItem("playerId");
  const hasRace = players.length > 1;
  const deducting = game?.deduct_points;

  // For the horse race, use highest score as the "100%" reference
  const allScores = players.map((p) => p.id === playerId ? score : (p.score || 0));
  const maxScore = Math.max(...allScores, 1);

  return (
    <div
      ref={containerRef}
      className={`fixed inset-x-0 top-0 flex flex-col bg-[#0F0F23] overflow-hidden ${
        isUrgent ? "urgency-active" : ""
      } ${
        feedback === "correct" ? "animate-flash-correct" : feedback === "wrong" ? "animate-flash-wrong" : ""
      }`}
      style={{ height: "100dvh" }}
    >
      {/* === TOP BAR === */}
      <div className="shrink-0 px-4 pt-3 pb-2">
        {/* Timer - large and centered */}
        <div className="text-center mb-1">
          <span
            className={`font-bold transition-colors duration-200 tabular-nums ${
              isUrgent ? "text-[#F43F5E] text-3xl animate-shake" : "text-white text-2xl"
            }`}
            aria-live="polite"
            aria-label={`${minutes} minutes ${seconds} seconds remaining`}
          >
            {minutes}:{seconds.toString().padStart(2, "0")}
          </span>
        </div>

        {/* Progress bar */}
        <div className="w-full bg-[#1E1B4B] rounded-full h-1.5 overflow-hidden">
          <div
            className={`h-1.5 rounded-full transition-all duration-1000 ${
              timerPercent < 20 ? "bg-[#F43F5E]" : timerPercent < 50 ? "bg-[#F59E0B]" : "bg-[#10B981]"
            }`}
            style={{ width: `${timerPercent}%` }}
            role="progressbar"
            aria-valuenow={timeLeft}
            aria-valuemax={game?.timer_seconds || 60}
          />
        </div>

        {/* Score + question number */}
        <div className="flex justify-between items-center mt-1">
          <span className="text-xs text-[#A78BFA] font-medium">
            Q{currentIndex + 1}
          </span>
          <span className={`text-xs font-bold ${deducting ? "text-[#F59E0B]" : "text-[#10B981]"}`}>
            {score} pts{deducting ? " ⚠️" : ""}
          </span>
        </div>

        {/* Horse Race */}
        {hasRace && (
          <div className="mt-2 space-y-1" aria-label="Live race standings">
            {[...players]
              .map((p) => ({ ...p, _liveScore: p.id === playerId ? score : (p.score || 0) }))
              .sort((a, b) => b._liveScore - a._liveScore)
              .map((player, i) => {
                const playerScore = player._liveScore;
                const racePercent = Math.min((playerScore / maxScore) * 100, 100);
                return (
                  <div key={player.id} className="flex items-center gap-1">
                    <span className="text-[10px] w-10 truncate text-[#A78BFA] font-medium">
                      {player.id === playerId ? "You" : player.name}
                    </span>
                    <div className="flex-1 bg-[#1E1B4B] rounded-full h-4 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${PLAYER_COLORS[i % PLAYER_COLORS.length]} transition-all duration-500 flex items-center justify-end pr-0.5`}
                        style={{ width: `${Math.max(racePercent, 12)}%` }}
                      >
                        <span className="text-[10px]">{player.emoji || "😎"}</span>
                      </div>
                    </div>
                    <span className="text-[10px] text-[#A78BFA] w-4 text-right font-bold">
                      {playerScore}
                    </span>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* === CENTER: Question === */}
      <div
        key={questionKey}
        className="flex-1 flex flex-col items-center justify-center px-4 min-h-0 animate-slide-up"
      >
        <p className="text-4xl font-bold mb-6 text-center text-white" aria-live="polite">
          {question.text}
        </p>

        {game?.answer_mode === "choice" ? (
          <div className="grid grid-cols-2 gap-2.5 w-full max-w-sm">
            {question.options.map((option, i) => {
              let bg = "bg-[#1E1B4B] border-[#7C3AED]/20 active:bg-[#312E81]";
              if (selected !== null) {
                if (option === question.answer) bg = "bg-[#10B981] border-[#10B981]";
                else if (option === selected) bg = "bg-[#F43F5E] border-[#F43F5E]";
              }
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleChoiceAnswer(option)}
                  disabled={selected !== null}
                  aria-label={`Answer: ${option}`}
                  className={`${bg} border rounded-xl min-h-[56px] text-xl font-bold transition-colors duration-200 text-white`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        ) : (
          /* Custom number pad - no native keyboard */
          <div className="w-full max-w-xs">
            {/* Answer display */}
            <div
              className={`bg-[#1E1B4B] border-2 rounded-xl py-3 px-3 text-3xl text-center font-bold mb-3 min-h-[52px] transition-colors duration-200 ${
                typedAnswer ? "border-[#7C3AED] text-white" : "border-[#7C3AED]/30 text-[#A78BFA]/40"
              }`}
            >
              {typedAnswer || "?"}
            </div>

            {/* Number pad */}
            <div className="grid grid-cols-3 gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={feedback !== null}
                  onClick={() => setTypedAnswer((prev) => prev + n)}
                  className="bg-[#1E1B4B] active:bg-[#312E81] disabled:opacity-40 text-white font-bold text-xl rounded-xl h-12 transition-colors duration-150"
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                disabled={feedback !== null || !typedAnswer}
                onClick={() => setTypedAnswer((prev) => prev.slice(0, -1))}
                aria-label="Delete"
                className="bg-[#1E1B4B] active:bg-[#312E81] disabled:opacity-40 text-[#A78BFA] font-bold text-lg rounded-xl h-12 transition-colors duration-150"
              >
                ←
              </button>
              <button
                type="button"
                disabled={feedback !== null}
                onClick={() => setTypedAnswer((prev) => prev + "0")}
                className="bg-[#1E1B4B] active:bg-[#312E81] disabled:opacity-40 text-white font-bold text-xl rounded-xl h-12 transition-colors duration-150"
              >
                0
              </button>
              <button
                type="button"
                disabled={!typedAnswer || feedback !== null}
                onClick={() => {
                  const num = parseInt(typedAnswer, 10);
                  if (!isNaN(num)) processAnswer(num);
                }}
                className="bg-[#10B981] active:bg-[#059669] disabled:opacity-40 text-white font-bold text-lg rounded-xl h-12 transition-colors duration-150"
              >
                Go
              </button>
            </div>
          </div>
        )}

        {/* Feedback indicator */}
        {feedback && (
          <p className={`mt-3 text-lg font-bold ${feedback === "correct" ? "text-[#10B981]" : "text-[#F43F5E]"}`} aria-live="assertive">
            {feedback === "correct" ? "Correct! +1" : deducting ? `Wrong! −1 (answer: ${questions[currentIndex].answer})` : `Wrong — ${questions[currentIndex].answer}`}
          </p>
        )}
      </div>
    </div>
  );
}
