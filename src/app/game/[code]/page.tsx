"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Game, Question } from "@/lib/types";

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
  const finishedRef = useRef(false);

  const finishGame = useCallback(
    async (finalScore: number, finalAnswers: typeof answers) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setFinished(true);

      const playerId = localStorage.getItem("playerId");
      if (playerId) {
        await supabase
          .from("players")
          .update({
            score: finalScore,
            answers: finalAnswers,
            finished_at: new Date().toISOString(),
          })
          .eq("id", playerId);
      }

      router.push(`/results/${code}`);
    },
    [code, router]
  );

  useEffect(() => {
    async function loadGame() {
      const { data: gameData } = await supabase
        .from("games")
        .select()
        .eq("code", code)
        .single();

      if (!gameData || gameData.status !== "playing") {
        router.push("/");
        return;
      }

      setGame(gameData);
      const qs = (gameData.questions as Question[]).slice(
        0,
        gameData.num_questions
      );
      setQuestions(qs);

      // Calculate time left based on when game started
      const startedAt = new Date(gameData.started_at!).getTime();
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const remaining = Math.max(0, gameData.timer_seconds - elapsed);
      setTimeLeft(remaining);

      if (remaining === 0) {
        finishGame(0, []);
        return;
      }

      setLoading(false);
    }

    loadGame();
  }, [code, router, finishGame]);

  // Timer countdown
  useEffect(() => {
    if (loading || finished || timeLeft <= 0) return;

    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [loading, finished]);

  // When time runs out
  useEffect(() => {
    if (!loading && timeLeft === 0 && !finished) {
      finishGame(score, answers);
    }
  }, [timeLeft, loading, finished, finishGame, score, answers]);

  function handleAnswer(option: number) {
    if (finished || selected !== null) return;

    const question = questions[currentIndex];
    const correct = option === question.answer;
    const newScore = correct ? score + 1 : score;
    const newAnswer = {
      questionId: question.id,
      selected: option,
      correct,
    };
    const newAnswers = [...answers, newAnswer];

    setSelected(option);
    setScore(newScore);
    setAnswers(newAnswers);

    // Brief highlight then move to next
    setTimeout(() => {
      setSelected(null);
      if (currentIndex + 1 >= questions.length) {
        finishGame(newScore, newAnswers);
      } else {
        setCurrentIndex((prev) => prev + 1);
      }
    }, 300);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-400">Loading game...</p>
      </div>
    );
  }

  const question = questions[currentIndex];
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const timerPercent = game
    ? (timeLeft / game.timer_seconds) * 100
    : 100;

  return (
    <div className="min-h-screen flex flex-col p-4">
      {/* Timer bar */}
      <div className="w-full bg-gray-800 rounded-full h-3 mb-2">
        <div
          className={`h-3 rounded-full transition-all duration-1000 ${
            timerPercent < 20 ? "bg-red-500" : timerPercent < 50 ? "bg-yellow-500" : "bg-green-500"
          }`}
          style={{ width: `${timerPercent}%` }}
        />
      </div>

      {/* Timer + progress */}
      <div className="flex justify-between items-center mb-6">
        <span className="text-sm text-gray-400">
          {currentIndex + 1} / {questions.length}
        </span>
        <span
          className={`text-lg font-bold ${
            timeLeft < 10 ? "text-red-400" : "text-white"
          }`}
        >
          {minutes}:{seconds.toString().padStart(2, "0")}
        </span>
        <span className="text-sm text-gray-400">
          Score: {score}
        </span>
      </div>

      {/* Question */}
      <div className="flex-1 flex flex-col items-center justify-center">
        <p className="text-5xl font-bold mb-10 text-center">{question.text}</p>

        <div className="grid grid-cols-2 gap-3 w-full max-w-sm">
          {question.options.map((option, i) => {
            let bg = "bg-gray-800 hover:bg-gray-700";
            if (selected !== null) {
              if (option === question.answer) {
                bg = "bg-green-600";
              } else if (option === selected) {
                bg = "bg-red-600";
              }
            }

            return (
              <button
                key={i}
                onClick={() => handleAnswer(option)}
                disabled={selected !== null}
                className={`${bg} rounded-xl py-5 text-2xl font-semibold transition`}
              >
                {option}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
