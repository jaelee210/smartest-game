export interface Question {
  id: number;
  text: string;
  options: number[];
  answer: number;
}

export interface Game {
  id: string;
  code: string;
  host_id: string;
  status: "waiting" | "playing" | "finished";
  timer_seconds: number;
  num_questions: number;
  questions: Question[] | null;
  started_at: string | null;
  created_at: string;
}

export interface Player {
  id: string;
  game_id: string;
  name: string;
  is_host: boolean;
  score: number;
  answers: { questionId: number; selected: number; correct: boolean }[];
  finished_at: string | null;
  created_at: string;
}
