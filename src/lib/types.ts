export type Difficulty = "easy" | "medium" | "hard";
export type AnswerMode = "choice" | "open";
export type GameType = "math" | "wits" | "avalon" | "oddoneout";
export type WWCategory = "mixed" | "general" | "science" | "history" | "geography" | "pop_culture";
export type WWPhase = "guess" | "bet" | "reveal";

// Odd One Out types
export type OddOneOutPhase = "location_reveal" | "discussion" | "voting" | "results";

export interface OddOneOutState {
  phase: OddOneOutPhase;
  location: string;         // e.g. "Hospital"
  spy_id: string;           // player ID of the Odd One Out
  timer_end: string;        // ISO timestamp when discussion timer expires
  timer_minutes: number;    // configured 3–8
  turn_order: string[];     // player IDs in question order (spy included)
  turn_index: number;       // whose turn it is to ask

  // Voting
  vote_accusation?: string; // player ID being accused
  vote_caller?: string;     // player ID who called the vote
  votes: Record<string, "guilty" | "innocent">;

  // Results
  winner?: "spy" | "players";
  win_reason?: "survived" | "guessed_location" | "voted_out" | "wrong_guess";
  spy_guess?: string;       // what the spy guessed (if they tried)

  // Phase-transition gating
  ready_players: string[];  // players who've acknowledged their role card
}

// Avalon types
export type AvalonRole = "merlin" | "percival" | "loyal" | "assassin" | "morgana" | "mordred" | "oberon" | "minion";
export type AvalonPhase = "role_reveal" | "team_proposal" | "team_vote" | "quest" | "assassination" | "game_over";

export interface AvalonState {
  phase: AvalonPhase;
  quest_number: number; // 1-5
  quest_results: ("success" | "fail")[]; // results of completed quests
  leader_index: number; // index into player order
  player_order: string[]; // player IDs in seat order
  team: string[]; // player IDs on current proposed team
  votes: Record<string, "approve" | "reject">; // team vote
  quest_votes: Record<string, "success" | "fail">; // quest cards played
  vote_track: number; // consecutive rejections (0-4)
  vote_history: { team: string[]; leader: string; votes: Record<string, "approve" | "reject">; approved: boolean }[];
  roles_config: AvalonRole[]; // which roles are in the game
  assassination_target?: string; // player ID the assassin picks
  winner?: "good" | "evil";
  win_reason?: string;
  revealed_roles?: Record<string, AvalonRole>; // shown at game over
  ready_players: string[]; // players who've seen their role
}

// Quest team sizes per player count
export const AVALON_QUEST_SIZES: Record<number, number[]> = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
};

// Good vs Evil count per player count
export const AVALON_TEAM_COUNTS: Record<number, { good: number; evil: number }> = {
  5: { good: 3, evil: 2 },
  6: { good: 4, evil: 2 },
  7: { good: 4, evil: 3 },
  8: { good: 5, evil: 3 },
  9: { good: 6, evil: 3 },
  10: { good: 6, evil: 4 },
};

export interface Question {
  id: number;
  text: string;
  options: number[];
  answer: number;
}

export interface WWQuestion {
  id: number;
  text: string;
  answer: number;
  category: string;
  fun_fact: string;
}

export interface Game {
  id: string;
  code: string;
  host_id: string;
  status: "waiting" | "ready" | "playing" | "finished";
  timer_seconds: number;
  num_questions: number;
  questions: Question[] | null;
  answer_mode: AnswerMode;
  difficulty: Difficulty;
  deduct_points: boolean;
  started_at: string | null;
  created_at: string;
  game_type: GameType;
  ww_category?: WWCategory;
  ww_round?: number;
  ww_phase?: WWPhase;
  ww_guesses?: Record<string, number>;
  ww_bets?: Record<string, Record<string, number>>;
  ww_ready?: string[];
  ww_questions?: WWQuestion[];
  avalon_state?: AvalonState;
  oddoneout_state?: OddOneOutState;
}

export interface Player {
  id: string;
  game_id: string;
  name: string;
  emoji: string;
  is_host: boolean;
  is_bot: boolean;
  score: number;
  answers: { questionId: number; selected: number; correct: boolean }[];
  is_ready: boolean;
  ww_my_bets: Record<string, number>;
  finished_at: string | null;
  created_at: string;
  avalon_role?: AvalonRole;
}

export const EMOJI_OPTIONS = [
  "😎", "🔥", "⚡", "🎯", "🚀", "💪", "🌟", "🎲",
  "🦊", "🐱", "🐶", "🦁", "🐸", "🐼", "🦄", "🐙",
  "👑", "💎", "🎵", "🌈", "☀️", "🌙", "❄️", "🍕",
];
