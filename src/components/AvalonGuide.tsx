"use client";

const ROLES = [
  {
    name: "Merlin",
    emoji: "⭐",
    team: "good" as const,
    shortDesc: "Knows who the Evil players are",
    fullDesc:
      "Merlin knows all Evil players except Mordred. He must guide the Good team to victory without being identified — if Good wins 3 quests, the Assassin gets one final chance to guess who Merlin is.",
    strategy:
      "Drop subtle hints without being too obvious. If Evil suspects you're Merlin, the Assassin wins even after 3 successful quests.",
  },
  {
    name: "Percival",
    emoji: "🛡️",
    team: "good" as const,
    shortDesc: "Sees Merlin and Morgana — doesn't know which is which",
    fullDesc:
      "Percival can identify two players — one is Merlin, the other is Morgana posing as Merlin. Percival must figure out which is the real Merlin.",
    strategy:
      "Watch how both players behave. The real Merlin guides wisely; Morgana misdirects. Trust the one with better reads.",
  },
  {
    name: "Loyal Servant",
    emoji: "⚔️",
    team: "good" as const,
    shortDesc: "No special knowledge — use logic and observation",
    fullDesc:
      "A Loyal Servant of Arthur has no secret knowledge. They must identify Evil players through behavior, voting patterns, and deduction.",
    strategy:
      "Watch who keeps getting on failed quests, who votes to reject good teams, and who seems suspiciously confident.",
  },
  {
    name: "Assassin",
    emoji: "🗡️",
    team: "evil" as const,
    shortDesc: "Knows Evil allies. Can assassinate Merlin if Good wins",
    fullDesc:
      "The Assassin knows all Evil players except Oberon. If Good completes 3 quests, the Assassin gets one shot to identify and kill Merlin. A correct guess means Evil wins.",
    strategy:
      "Blend in. Watch for the player who seems to know too much — that's likely Merlin. Save your read for the assassination.",
  },
  {
    name: "Morgana",
    emoji: "🎭",
    team: "evil" as const,
    shortDesc: "Appears as a possible Merlin to Percival",
    fullDesc:
      "Morgana shows up in Percival's vision alongside the real Merlin. Her goal is to confuse Percival into trusting the wrong person.",
    strategy:
      "Act wise and helpful, like you're secretly guiding Good. Make Percival believe you're the real Merlin.",
  },
  {
    name: "Mordred",
    emoji: "👹",
    team: "evil" as const,
    shortDesc: "Hidden from Merlin — the invisible threat",
    fullDesc:
      "Mordred is the only Evil player that Merlin cannot see. This gives Mordred total freedom — Merlin won't point suspicion at them.",
    strategy:
      "You have ultimate cover — Merlin is blind to you. Build trust with the Good team and sneak onto quests undetected.",
  },
  {
    name: "Oberon",
    emoji: "👻",
    team: "evil" as const,
    shortDesc: "Lone wolf — doesn't know Evil allies, and is visible to Merlin",
    fullDesc:
      "Oberon doesn't know who the other Evil players are, and they don't know Oberon. Oberon must find their allies through deduction alone — and Merlin can see Oberon.",
    strategy:
      "Work alone. Figure out who else is Evil the same way Good players do. Fail quests when you make it onto one.",
  },
  {
    name: "Minion of Mordred",
    emoji: "💀",
    team: "evil" as const,
    shortDesc: "Knows Evil allies. Works together to sabotage quests",
    fullDesc:
      "A Minion of Mordred knows all Evil players except Oberon. They coordinate with their allies to get onto quests and vote to fail them.",
    strategy:
      "Stay subtle. Too many Evil players on one quest raises suspicion. Support your allies without being obvious about it.",
  },
];

const QUEST_SIZES: Record<number, number[]> = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
};

interface Props {
  onClose: () => void;
}

export default function AvalonGuide({ onClose }: Props) {
  return (
    <div
      className="fixed inset-0 z-[100] bg-black/90 flex flex-col"
      onClick={onClose}
    >
      <div
        className="flex-1 overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky header */}
        <div className="sticky top-0 bg-[#0A0A1A] border-b border-[#7C3AED]/25 px-4 py-3 flex items-center justify-between z-10">
          <div className="flex items-center gap-2">
            <span className="text-xl">🏰</span>
            <h2 className="text-base font-bold text-white">How to Play Avalon</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-[#1E1B4B] text-[#A78BFA] text-sm font-bold active:bg-[#312E81]"
          >
            ✕
          </button>
        </div>

        <div className="px-4 py-5 max-w-sm mx-auto space-y-6 pb-10">
          {/* Game Overview */}
          <section>
            <h3 className="text-[10px] font-semibold text-[#A78BFA] uppercase tracking-widest mb-3">
              Game Overview
            </h3>
            <div className="bg-[#1E1B4B] border border-[#7C3AED]/20 rounded-xl p-4 space-y-3">
              {[
                {
                  icon: "⚔️",
                  title: "Team Proposals",
                  desc: "The Leader picks players for a quest. Everyone votes to approve or reject the team.",
                },
                {
                  icon: "🗳️",
                  title: "Team Voting",
                  desc: "Majority approves → team goes on quest. 5 consecutive rejections = Evil wins automatically.",
                },
                {
                  icon: "🏰",
                  title: "Quests",
                  desc: "Quest members secretly play Success or Fail. Good must play Success; Evil can play either. One Fail = quest fails (Quest 4 in 7+ player games needs 2 fails).",
                },
                {
                  icon: "🗡️",
                  title: "Assassination",
                  desc: "If Good wins 3 quests, the Assassin gets one final shot to identify Merlin. Correct guess = Evil wins.",
                },
              ].map((step) => (
                <div key={step.title} className="flex gap-3 items-start">
                  <span className="text-lg mt-0.5 shrink-0">{step.icon}</span>
                  <div>
                    <p className="text-xs font-bold text-white">{step.title}</p>
                    <p className="text-xs text-[#A78BFA] mt-0.5 leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}
              <div className="border-t border-[#7C3AED]/20 pt-3">
                <p className="text-xs text-[#A78BFA] leading-relaxed">
                  <span className="text-[#10B981] font-bold">Good wins</span>{" "}
                  by completing 3 quests AND the Assassin failing to find Merlin.{" "}
                  <span className="text-[#F43F5E] font-bold">Evil wins</span>{" "}
                  by failing 3 quests, 5 vote rejections in a row, or assassinating Merlin.
                </p>
              </div>
            </div>
          </section>

          {/* Characters */}
          <section>
            <h3 className="text-[10px] font-semibold text-[#A78BFA] uppercase tracking-widest mb-3">
              Characters
            </h3>
            <div className="space-y-2">
              {ROLES.map((role) => {
                const isGood = role.team === "good";
                return (
                  <div
                    key={role.name}
                    className={`rounded-xl p-3.5 border ${
                      isGood
                        ? "bg-[#10B981]/5 border-[#10B981]/25"
                        : "bg-[#F43F5E]/5 border-[#F43F5E]/25"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 mb-2">
                      <span className="text-2xl">{role.emoji}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p
                            className={`text-sm font-bold ${
                              isGood ? "text-[#10B981]" : "text-[#F43F5E]"
                            }`}
                          >
                            {role.name}
                          </p>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ${
                              isGood
                                ? "bg-[#10B981]/20 text-[#10B981]"
                                : "bg-[#F43F5E]/20 text-[#F43F5E]"
                            }`}
                          >
                            {isGood ? "Good" : "Evil"}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#A78BFA] mt-0.5">
                          {role.shortDesc}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-gray-300 leading-relaxed mb-2">
                      {role.fullDesc}
                    </p>
                    <div
                      className={`rounded-lg px-3 py-2 ${
                        isGood ? "bg-[#10B981]/10" : "bg-[#F43F5E]/10"
                      }`}
                    >
                      <p
                        className={`text-[10px] font-bold mb-0.5 ${
                          isGood ? "text-[#10B981]" : "text-[#F43F5E]"
                        }`}
                      >
                        Strategy
                      </p>
                      <p className="text-[11px] text-[#A78BFA] leading-relaxed">
                        {role.strategy}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Quest Sizes */}
          <section>
            <h3 className="text-[10px] font-semibold text-[#A78BFA] uppercase tracking-widest mb-3">
              Quest Team Sizes
            </h3>
            <div className="bg-[#1E1B4B] border border-[#7C3AED]/20 rounded-xl p-3">
              <div className="grid grid-cols-6 gap-1 text-center mb-2">
                <p className="text-[10px] text-[#A78BFA] font-bold">Players</p>
                {[1, 2, 3, 4, 5].map((q) => (
                  <p key={q} className="text-[10px] text-[#A78BFA] font-bold">
                    Q{q}
                  </p>
                ))}
              </div>
              {[5, 6, 7, 8, 9, 10].map((count) => {
                const sizes = QUEST_SIZES[count];
                const twoFail = count >= 7;
                return (
                  <div
                    key={count}
                    className="grid grid-cols-6 gap-1 text-center py-1.5 border-t border-[#7C3AED]/10"
                  >
                    <p className="text-xs text-white font-bold">{count}</p>
                    {sizes.map((size, i) => (
                      <p
                        key={i}
                        className={`text-xs font-bold ${
                          i === 3 && twoFail ? "text-[#F59E0B]" : "text-white"
                        }`}
                      >
                        {size}
                        {i === 3 && twoFail ? "*" : ""}
                      </p>
                    ))}
                  </div>
                );
              })}
              <p className="text-[10px] text-[#F59E0B] mt-2 leading-relaxed">
                * Quest 4 in 7+ player games requires 2 Fail cards to fail
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
