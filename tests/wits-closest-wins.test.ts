/**
 * Comprehensive tests for Wits & Wagers "closest to the answer" rules.
 *
 * Functions extracted from:
 *   /Users/jaelee/smartest-game/src/app/wits/[code]/page.tsx
 */

// ── Constants (mirrored from page.tsx) ──────────────────────────────

const STARTING_CHIPS = 10;

const PAYOUT_PATTERNS: Record<number, number[]> = {
  1: [2],
  2: [3, 3],
  3: [4, 2, 4],
  4: [4, 3, 3, 4],
  5: [5, 4, 2, 4, 5],
  6: [5, 4, 3, 3, 4, 5],
  7: [5, 4, 3, 2, 3, 4, 5],
};

// ── Types ───────────────────────────────────────────────────────────

interface GuessCard {
  val: number;
  players: { pid: string; player?: { id: string; name: string } }[];
}

// ── Functions under test (copied verbatim from page.tsx) ────────────

function getMultiplier(index: number, total: number): number {
  if (total <= 7) {
    return PAYOUT_PATTERNS[total]?.[index] ?? 2;
  }
  const distFromEdge = Math.min(index, total - 1 - index);
  if (distFromEdge === 0) return 5;
  if (distFromEdge === 1) return 4;
  if (distFromEdge === 2) return 3;
  return 2;
}

function getChipPool(currentScore: number): number {
  return Math.max(2, currentScore + STARTING_CHIPS);
}

function groupGuesses(
  guesses: Record<string, number>,
  allPlayers: { id: string; name: string }[]
): GuessCard[] {
  const map = new Map<number, { pid: string; player?: { id: string; name: string } }[]>();
  for (const [pid, val] of Object.entries(guesses)) {
    if (!map.has(val)) map.set(val, []);
    map.get(val)!.push({ pid, player: allPlayers.find((p) => p.id === pid) });
  }
  return [...map.entries()]
    .map(([val, players]) => ({ val, players }))
    .sort((a, b) => b.val - a.val);
}

function findWinningGuesses(answer: number, cards: GuessCard[]): number[] {
  if (cards.length === 0) return [];

  let minDist = Infinity;
  for (const c of cards) {
    const dist = Math.abs(c.val - answer);
    if (dist < minDist) minDist = dist;
  }

  return cards.filter((c) => Math.abs(c.val - answer) === minDist).map((c) => c.val);
}

/**
 * Scoring logic extracted from the reveal-phase handler in page.tsx.
 *
 * @param guesses  pid → guessed number
 * @param bets     pid → { slotKey → chipCount }
 * @param cards    sorted GuessCard[]
 * @param winners  array of winning values
 */
function scoreRound(
  guesses: Record<string, number>,
  bets: Record<string, Record<string, number>>,
  cards: GuessCard[],
  winners: number[]
): Record<string, number> {
  // multiplier for each winning slot
  const winnerMults: Record<string, number> = {};
  for (const wVal of winners) {
    const wIdx = cards.findIndex((c) => c.val === wVal);
    winnerMults[String(wVal)] = wIdx >= 0 ? getMultiplier(wIdx, cards.length) : 2;
  }

  const winnerKeys = new Set(winners.map(String));
  const scores: Record<string, number> = {};

  // chip-based scoring
  for (const [pid, playerBets] of Object.entries(bets)) {
    let totalBet = 0;
    let winnings = 0;
    for (const [slotKey, chipCount] of Object.entries(playerBets)) {
      totalBet += chipCount;
      if (winnerKeys.has(slotKey)) {
        const mult = winnerMults[slotKey] || 2;
        winnings += chipCount * mult;
      }
    }
    const losses =
      totalBet - [...winnerKeys].reduce((s, k) => s + (playerBets[k] || 0), 0);
    scores[pid] = winnings - losses;
  }

  // bonus: +3 if your guess was one of the winning values
  for (const [pid, guessVal] of Object.entries(guesses)) {
    if (winners.includes(guessVal)) {
      scores[pid] = (scores[pid] || 0) + 3;
    }
  }

  return scores;
}

// ── Helper to build cards quickly ───────────────────────────────────

function makeCards(values: number[]): GuessCard[] {
  return values
    .map((v, i) => ({ val: v, players: [{ pid: `p${i + 1}` }] }))
    .sort((a, b) => b.val - a.val);
}

// ════════════════════════════════════════════════════════════════════
//  TESTS
// ════════════════════════════════════════════════════════════════════

describe("findWinningGuesses — closest by absolute distance", () => {
  test("basic: answer=50, guesses=[40,45,55,60] → 45 and 55 both win (distance 5)", () => {
    const cards = makeCards([40, 45, 55, 60]);
    expect(findWinningGuesses(50, cards).sort()).toEqual([45, 55]);
  });

  test("answer below all guesses: answer=5, guesses=[10,20,30] → 10 wins", () => {
    const cards = makeCards([10, 20, 30]);
    expect(findWinningGuesses(5, cards)).toEqual([10]);
  });

  test("answer above all guesses: answer=100, guesses=[10,20,30] → 30 wins", () => {
    const cards = makeCards([10, 20, 30]);
    expect(findWinningGuesses(100, cards)).toEqual([30]);
  });

  test("exact match: answer=42, guesses=[30,42,50] → 42 wins", () => {
    const cards = makeCards([30, 42, 50]);
    expect(findWinningGuesses(42, cards)).toEqual([42]);
  });

  test("all same guess: answer=50, guesses=[42,42,42] → all tie at 42", () => {
    // groupGuesses would collapse these into a single card with 3 players
    const cards: GuessCard[] = [
      { val: 42, players: [{ pid: "p1" }, { pid: "p2" }, { pid: "p3" }] },
    ];
    expect(findWinningGuesses(50, cards)).toEqual([42]);
  });

  test("zero answer: answer=0, guesses=[5,10,15] → 5 wins", () => {
    const cards = makeCards([5, 10, 15]);
    expect(findWinningGuesses(0, cards)).toEqual([5]);
  });

  test("single player: answer=50, guesses=[30] → 30 wins", () => {
    const cards = makeCards([30]);
    expect(findWinningGuesses(50, cards)).toEqual([30]);
  });

  test("empty cards → empty array", () => {
    expect(findWinningGuesses(50, [])).toEqual([]);
  });

  test("exact match with equidistant neighbours: answer=50, guesses=[45,50,55] → only 50 wins", () => {
    const cards = makeCards([45, 50, 55]);
    expect(findWinningGuesses(50, cards)).toEqual([50]);
  });

  test("negative values: answer=-5, guesses=[-10,0,10] → -10 and 0 both win (distance 5)", () => {
    const cards = makeCards([-10, 0, 10]);
    expect(findWinningGuesses(-5, cards).sort()).toEqual([-10, 0]);
  });
});

describe("getChipPool", () => {
  test("returns score + 10 chips at round start", () => {
    expect(getChipPool(0)).toBe(10);   // Round 1: 0 + 10
    expect(getChipPool(15)).toBe(25);  // Score 15 + 10 bonus
    expect(getChipPool(50)).toBe(60);  // Score 50 + 10 bonus
  });

  test("floor of 2 chips even if score is negative somehow", () => {
    expect(getChipPool(-20)).toBe(2);
  });

  test("floor of 2 when score is 0 — wait, 0+10=10, so only triggers on deep negative", () => {
    expect(getChipPool(-9)).toBe(2);  // -9 + 10 = 1, floor to 2
    expect(getChipPool(-8)).toBe(2);  // -8 + 10 = 2, exactly floor
    expect(getChipPool(-7)).toBe(3);  // -7 + 10 = 3, above floor
  });
});

describe("getMultiplier — symmetric center=2x, edges=5x", () => {
  test("1 card → 2x", () => {
    expect(getMultiplier(0, 1)).toBe(2);
  });

  test("2 cards → [3,3]", () => {
    expect([getMultiplier(0, 2), getMultiplier(1, 2)]).toEqual([3, 3]);
  });

  test("3 cards → [4,2,4]", () => {
    expect([0, 1, 2].map((i) => getMultiplier(i, 3))).toEqual([4, 2, 4]);
  });

  test("5 cards → [5,4,2,4,5]", () => {
    expect([0, 1, 2, 3, 4].map((i) => getMultiplier(i, 5))).toEqual([5, 4, 2, 4, 5]);
  });

  test("7 cards → [5,4,3,2,3,4,5]", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => getMultiplier(i, 7))).toEqual([
      5, 4, 3, 2, 3, 4, 5,
    ]);
  });

  test("9 cards (>7 fallback) → edges=5, inner=4, inner-inner=3, center=2", () => {
    const mults = Array.from({ length: 9 }, (_, i) => getMultiplier(i, 9));
    expect(mults).toEqual([5, 4, 3, 2, 2, 2, 3, 4, 5]);
  });
});

describe("groupGuesses", () => {
  test("collapses duplicate guesses into one card", () => {
    const players = [
      { id: "a", name: "Alice" },
      { id: "b", name: "Bob" },
      { id: "c", name: "Carol" },
    ];
    const guesses = { a: 42, b: 42, c: 99 };
    const cards = groupGuesses(guesses, players);

    expect(cards).toHaveLength(2);
    // sorted descending by val
    expect(cards[0].val).toBe(99);
    expect(cards[1].val).toBe(42);
    expect(cards[1].players).toHaveLength(2);
  });
});

describe("scoreRound — chip-based scoring", () => {
  test("chips on winner are multiplied, chips on loser are lost", () => {
    // 3 cards sorted desc: [60, 45, 40]. answer=50, winner=45 (distance 5 if no 55)
    // Actually let's be precise: answer=50, guesses 40,45,60
    const guesses: Record<string, number> = { p1: 40, p2: 45, p3: 60 };
    const players = [
      { id: "p1", name: "P1" },
      { id: "p2", name: "P2" },
      { id: "p3", name: "P3" },
    ];
    const cards = groupGuesses(guesses, players); // sorted desc: [60, 45, 40]
    const winners = findWinningGuesses(50, cards);  // 45 wins (dist=5 vs 10 vs 10)
    expect(winners).toEqual([45]);

    // p1 bets 6 chips on "45" (winner) and 4 on "60" (loser)
    const bets: Record<string, Record<string, number>> = {
      p1: { "45": 6, "60": 4 },
      p2: { "45": 10 },
      p3: { "60": 10 },
    };

    // cards sorted desc: [60, 45, 40] → multiplier for 45 is at index 1 of 3 → PAYOUT_PATTERNS[3][1] = 2
    const scores = scoreRound(guesses, bets, cards, winners);

    // p1: winnings = 6*2 = 12, losses = 4 (bet on 60, a loser), score = 12-4 = 8
    //     no bonus (p1 guessed 40, not a winner)
    expect(scores["p1"]).toBe(8);

    // p2: winnings = 10*2 = 20, losses = 0, score = 20
    //     bonus +3 (p2 guessed 45 which is a winner) → 23
    expect(scores["p2"]).toBe(23);

    // p3: winnings = 0, losses = 10, score = -10
    //     no bonus
    expect(scores["p3"]).toBe(-10);
  });

  test("edge multiplier (5x) on a winning edge slot", () => {
    // 5 cards sorted desc: [100, 80, 60, 40, 20]. answer=100, winner=100
    const guesses: Record<string, number> = {
      p1: 20, p2: 40, p3: 60, p4: 80, p5: 100,
    };
    const players = [
      { id: "p1", name: "P1" },
      { id: "p2", name: "P2" },
      { id: "p3", name: "P3" },
      { id: "p4", name: "P4" },
      { id: "p5", name: "P5" },
    ];
    const cards = groupGuesses(guesses, players); // desc: [100, 80, 60, 40, 20]
    const winners = findWinningGuesses(100, cards); // [100]
    expect(winners).toEqual([100]);

    // 100 is at index 0 of 5 → PAYOUT_PATTERNS[5][0] = 5
    const bets: Record<string, Record<string, number>> = {
      p5: { "100": 10 },
    };
    const scores = scoreRound(guesses, bets, cards, winners);
    // p5: 10*5 = 50, losses = 0, bonus +3 (guessed 100) → 53
    expect(scores["p5"]).toBe(53);
  });

  test("multiple winners (tie) — both slots pay out", () => {
    // answer=50, guesses=[45,55]. Both win (distance 5 each).
    const guesses: Record<string, number> = { p1: 45, p2: 55 };
    const players = [
      { id: "p1", name: "P1" },
      { id: "p2", name: "P2" },
    ];
    const cards = groupGuesses(guesses, players); // desc: [55, 45]
    const winners = findWinningGuesses(50, cards);
    expect(winners.sort()).toEqual([45, 55]);

    // Both are winners in a 2-card layout → PAYOUT_PATTERNS[2] = [3,3]
    // p1 bets 5 on "45" and 5 on "55"
    const bets: Record<string, Record<string, number>> = {
      p1: { "45": 5, "55": 5 },
      p2: { "55": 10 },
    };
    const scores = scoreRound(guesses, bets, cards, winners);

    // p1: winnings = 5*3 + 5*3 = 30, losses = 0 (both are winners), bonus +3 (guessed 45)
    expect(scores["p1"]).toBe(33);
    // p2: winnings = 10*3 = 30, losses = 0, bonus +3 (guessed 55)
    expect(scores["p2"]).toBe(33);
  });

  test("no bets placed → only bonus from guessing", () => {
    const guesses: Record<string, number> = { p1: 42 };
    const cards = makeCards([42]);
    const winners = findWinningGuesses(42, cards);
    const scores = scoreRound(guesses, {}, cards, winners);
    // p1 placed no bets, but guessed a winner → bonus +3
    expect(scores["p1"]).toBe(3);
  });

  test("full round with 9 players — bonuses, multipliers, chip losses", () => {
    // 9 distinct guesses
    const guesses: Record<string, number> = {
      p1: 10, p2: 20, p3: 30, p4: 40, p5: 50,
      p6: 60, p7: 70, p8: 80, p9: 90,
    };
    const players = Array.from({ length: 9 }, (_, i) => ({
      id: `p${i + 1}`,
      name: `P${i + 1}`,
    }));
    const cards = groupGuesses(guesses, players);
    // cards sorted desc: [90,80,70,60,50,40,30,20,10]
    // multipliers for 9 cards (>7): [5,4,3,2,2,2,3,4,5]

    const answer = 50;
    const winners = findWinningGuesses(answer, cards); // 50 wins (exact)
    expect(winners).toEqual([50]);

    // 50 is at index 4 of 9 (desc sorted) → mult = 2
    const bets: Record<string, Record<string, number>> = {
      p1: { "50": 10 },          // all on winner
      p2: { "90": 10 },          // all on loser
      p3: { "50": 5, "90": 5 },  // split: 5 on winner, 5 on loser
      p5: { "50": 10 },          // all on winner (+ bonus for guessing 50)
      p9: { "10": 5, "50": 5 },  // split: 5 on loser, 5 on winner
    };

    const scores = scoreRound(guesses, bets, cards, winners);

    // p1: 10*2 = 20 win, 0 loss → 20 (no bonus, guessed 10)
    expect(scores["p1"]).toBe(20);
    // p2: 0 win, 10 loss → -10 (no bonus)
    expect(scores["p2"]).toBe(-10);
    // p3: 5*2 = 10 win, 5 loss → 5 (no bonus, guessed 30)
    expect(scores["p3"]).toBe(5);
    // p5: 10*2 = 20 win, 0 loss, +3 bonus (guessed 50) → 23
    expect(scores["p5"]).toBe(23);
    // p9: 5*2 = 10 win, 5 loss → 5 (no bonus, guessed 90)
    expect(scores["p9"]).toBe(5);
    // p4,p6,p7,p8: no bets, no bonus → undefined or 0
    expect(scores["p4"] ?? 0).toBe(0);
  });

  test("player who did not bet and did not guess a winner scores 0", () => {
    const guesses: Record<string, number> = { p1: 10, p2: 50 };
    const players = [
      { id: "p1", name: "P1" },
      { id: "p2", name: "P2" },
    ];
    const cards = groupGuesses(guesses, players);
    const winners = findWinningGuesses(50, cards);
    const scores = scoreRound(guesses, {}, cards, winners);

    // p1: no bets, guessed 10 (not winner) → 0
    expect(scores["p1"] ?? 0).toBe(0);
    // p2: no bets, guessed 50 (winner) → +3
    expect(scores["p2"]).toBe(3);
  });
});
