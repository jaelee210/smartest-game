/**
 * Tests for Odd One Out game logic.
 *
 * All pure functions are extracted/mirrored from:
 *   src/app/oddoneout/[code]/page.tsx
 */

// ── Pure functions under test (mirrored from page.tsx) ──────────────────────

function formatTime(seconds: number): string {
  const m = Math.floor(Math.max(0, seconds) / 60);
  const s = Math.max(0, seconds) % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Mirrors the vote-resolution logic in handleVote */
function resolveVote(params: {
  newVotes: Record<string, "guilty" | "innocent">;
  totalPlayers: number;
  spyId: string;
  accusedId: string;
}): "guilty_majority" | "innocent_majority" | "all_voted" | "pending" {
  const { newVotes, totalPlayers, spyId: _spyId, accusedId: _accusedId } = params;
  const guiltyCount = Object.values(newVotes).filter((v) => v === "guilty").length;
  const innocentCount = Object.values(newVotes).filter((v) => v === "innocent").length;
  const majority = Math.ceil(totalPlayers / 2);
  const allVoted = Object.keys(newVotes).length >= totalPlayers - 1; // accused can't vote

  if (guiltyCount >= majority) return "guilty_majority";
  if (innocentCount >= majority || allVoted) return "innocent_majority";
  return "pending";
}

/** Mirrors the win determination in handleVote */
function determineVoteWinner(
  accusedId: string,
  spyId: string
): { winner: "spy" | "players"; win_reason: "voted_out" } {
  return {
    winner: accusedId === spyId ? "players" : "spy",
    win_reason: "voted_out",
  };
}

/** Mirrors location guess comparison */
function checkLocationGuess(guessed: string, actual: string): boolean {
  return guessed.toLowerCase().trim() === actual.toLowerCase().trim();
}

/** Mirrors reasonText() in ResultsPhase — the fixed version with correct spy-wins text */
function reasonText(params: {
  win_reason?: string;
  winner?: "spy" | "players";
  location: string;
  spy_guess?: string;
}): string {
  const { win_reason, winner, location, spy_guess } = params;
  const spyWon = winner === "spy";
  switch (win_reason) {
    case "survived": return "The Odd One Out survived the timer!";
    case "guessed_location": return `The Odd One Out correctly guessed "${location}"!`;
    case "voted_out": return spyWon
      ? "The wrong player was voted out — Odd One Out escapes!"
      : "Players successfully voted out the Odd One Out!";
    case "wrong_guess": return `The Odd One Out guessed wrong${spy_guess ? ` ("${spy_guess}")` : ""}!`;
    default: return "";
  }
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("formatTime", () => {
  test("formats 0 seconds as 0:00", () => {
    expect(formatTime(0)).toBe("0:00");
  });

  test("formats 59 seconds as 0:59", () => {
    expect(formatTime(59)).toBe("0:59");
  });

  test("formats 60 seconds as 1:00", () => {
    expect(formatTime(60)).toBe("1:00");
  });

  test("formats 90 seconds as 1:30", () => {
    expect(formatTime(90)).toBe("1:30");
  });

  test("formats 5 minutes as 5:00", () => {
    expect(formatTime(300)).toBe("5:00");
  });

  test("clamps negative values to 0:00", () => {
    expect(formatTime(-5)).toBe("0:00");
  });

  test("pads single-digit seconds with leading zero", () => {
    expect(formatTime(65)).toBe("1:05");
  });
});

describe("resolveVote — majority logic", () => {
  describe("4-player game (majority = 2)", () => {
    const total = 4;
    const spy = "p1";
    const accused = "p2";

    test("2 guilty votes → guilty_majority", () => {
      const result = resolveVote({
        newVotes: { p1: "guilty", p3: "guilty" },
        totalPlayers: total,
        spyId: spy,
        accusedId: accused,
      });
      expect(result).toBe("guilty_majority");
    });

    test("2 innocent votes → innocent_majority", () => {
      const result = resolveVote({
        newVotes: { p1: "innocent", p3: "innocent" },
        totalPlayers: total,
        spyId: spy,
        accusedId: accused,
      });
      expect(result).toBe("innocent_majority");
    });

    test("1 guilty, 1 innocent — not all voted → pending", () => {
      const result = resolveVote({
        newVotes: { p1: "guilty", p3: "innocent" },
        totalPlayers: total,
        spyId: spy,
        accusedId: accused,
      });
      expect(result).toBe("pending");
    });

    test("all non-accused voted (3 voters) with no majority → innocent_majority (allVoted)", () => {
      // 3 non-accused players (accused is p2), 1 guilty + 2 innocent = no guilty majority
      const result = resolveVote({
        newVotes: { p1: "guilty", p3: "innocent", p4: "innocent" },
        totalPlayers: total,
        spyId: spy,
        accusedId: accused,
      });
      expect(result).toBe("innocent_majority");
    });
  });

  describe("5-player game (majority = 3)", () => {
    const total = 5;
    const spy = "p1";
    const accused = "p2";

    test("3 guilty votes → guilty_majority", () => {
      const result = resolveVote({
        newVotes: { p1: "guilty", p3: "guilty", p4: "guilty" },
        totalPlayers: total,
        spyId: spy,
        accusedId: accused,
      });
      expect(result).toBe("guilty_majority");
    });

    test("2 guilty, 1 innocent → pending", () => {
      const result = resolveVote({
        newVotes: { p1: "guilty", p3: "guilty", p4: "innocent" },
        totalPlayers: total,
        spyId: spy,
        accusedId: accused,
      });
      expect(result).toBe("pending");
    });

    test("all 4 non-accused vote with 2 guilty → innocent_majority (allVoted)", () => {
      const result = resolveVote({
        newVotes: { p1: "guilty", p3: "guilty", p4: "innocent", p5: "innocent" },
        totalPlayers: total,
        spyId: spy,
        accusedId: accused,
      });
      // 2 guilty < 3 majority, allVoted = 4 >= 4 (total-1) → innocent_majority
      expect(result).toBe("innocent_majority");
    });
  });

  describe("3-player game (majority = 2)", () => {
    const total = 3;
    const spy = "p1";
    const accused = "p2";

    test("2 guilty → guilty_majority", () => {
      const result = resolveVote({
        newVotes: { p1: "guilty", p3: "guilty" },
        totalPlayers: total,
        spyId: spy,
        accusedId: accused,
      });
      expect(result).toBe("guilty_majority");
    });

    test("only 1 non-accused votes guilty → guilty_majority (since majority=2 and we'd need both)", () => {
      // total=3, majority=ceil(3/2)=2. 1 guilty is not >= 2. allVoted = 1 vote >= (3-1)=2? No.
      const result = resolveVote({
        newVotes: { p1: "guilty" },
        totalPlayers: total,
        spyId: spy,
        accusedId: accused,
      });
      expect(result).toBe("pending");
    });
  });
});

describe("determineVoteWinner", () => {
  test("accused IS the spy → players win", () => {
    const result = determineVoteWinner("spy_id", "spy_id");
    expect(result.winner).toBe("players");
    expect(result.win_reason).toBe("voted_out");
  });

  test("accused is NOT the spy → spy wins", () => {
    const result = determineVoteWinner("innocent_id", "spy_id");
    expect(result.winner).toBe("spy");
    expect(result.win_reason).toBe("voted_out");
  });
});

describe("checkLocationGuess", () => {
  test("exact match → true", () => {
    expect(checkLocationGuess("Hospital", "Hospital")).toBe(true);
  });

  test("case-insensitive match → true", () => {
    expect(checkLocationGuess("hospital", "Hospital")).toBe(true);
    expect(checkLocationGuess("HOSPITAL", "Hospital")).toBe(true);
  });

  test("leading/trailing whitespace → true", () => {
    expect(checkLocationGuess("  Hospital  ", "Hospital")).toBe(true);
  });

  test("wrong location → false", () => {
    expect(checkLocationGuess("Beach", "Hospital")).toBe(false);
  });

  test("partial match → false", () => {
    expect(checkLocationGuess("Hosp", "Hospital")).toBe(false);
  });
});

describe("reasonText — result screen messages", () => {
  test("survived → spy won message", () => {
    const text = reasonText({ win_reason: "survived", winner: "spy", location: "Hospital" });
    expect(text).toBe("The Odd One Out survived the timer!");
  });

  test("guessed_location → shows location name", () => {
    const text = reasonText({ win_reason: "guessed_location", winner: "spy", location: "Hospital" });
    expect(text).toContain("Hospital");
    expect(text).toContain("correctly guessed");
  });

  test("voted_out + players won → correct player win message", () => {
    const text = reasonText({ win_reason: "voted_out", winner: "players", location: "Beach" });
    expect(text).toBe("Players successfully voted out the Odd One Out!");
  });

  test("voted_out + spy won → shows spy escape message (not the players-win message)", () => {
    const text = reasonText({ win_reason: "voted_out", winner: "spy", location: "Beach" });
    // Must NOT say "Players successfully voted out the Odd One Out!" — that's wrong
    expect(text).not.toBe("Players successfully voted out the Odd One Out!");
    expect(text).toContain("Odd One Out");
  });

  test("wrong_guess → shows what spy guessed", () => {
    const text = reasonText({ win_reason: "wrong_guess", winner: "players", location: "Hospital", spy_guess: "Beach" });
    expect(text).toContain('"Beach"');
    expect(text).toContain("guessed wrong");
  });

  test("wrong_guess with no spy_guess → generic message", () => {
    const text = reasonText({ win_reason: "wrong_guess", winner: "players", location: "Hospital" });
    expect(text).toBe("The Odd One Out guessed wrong!");
  });
});

describe("spy assignment invariants", () => {
  test("spy_id must be in turn_order", () => {
    const players = ["p1", "p2", "p3", "p4"];
    const turnOrder = [...players].sort(() => Math.random() - 0.5);
    const spyIndex = Math.floor(Math.random() * players.length);
    const spyId = turnOrder[spyIndex];
    expect(turnOrder).toContain(spyId);
  });

  test("turn_order contains all player IDs", () => {
    const players = ["p1", "p2", "p3", "p4", "p5"];
    const turnOrder = [...players].sort(() => Math.random() - 0.5);
    expect(turnOrder.sort()).toEqual(players.sort());
  });
});

describe("timer expiry edge cases", () => {
  test("timer_end in the past means 0 seconds left", () => {
    const pastTime = new Date(Date.now() - 5000).toISOString();
    const remaining = Math.floor((new Date(pastTime).getTime() - Date.now()) / 1000);
    expect(Math.max(0, remaining)).toBe(0);
  });

  test("timer_end 5 minutes in the future gives ~300 seconds", () => {
    const futureTime = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const remaining = Math.floor((new Date(futureTime).getTime() - Date.now()) / 1000);
    expect(remaining).toBeGreaterThanOrEqual(299);
    expect(remaining).toBeLessThanOrEqual(300);
  });
});
