"use client";

const ROLES = [
  {
    name: "Detective",
    emoji: "🔍",
    team: "good" as const,
    shortDesc: "Knows who the Moles are",
    fullDesc:
      "The Detective has identified all Moles except the Shadow. You must guide the Agents to victory without blowing your cover — if Agents win 3 missions, the Godfather gets one final chance to expose you.",
    strategy:
      "Drop subtle hints without being too obvious. If the Moles suspect you're the Detective, the Godfather wins even after 3 successful missions.",
  },
  {
    name: "Deputy",
    emoji: "🛡️",
    team: "good" as const,
    shortDesc: "Sees the Detective and the Impostor — doesn't know which is which",
    fullDesc:
      "The Deputy can identify two suspects — one is the real Detective, the other is the Impostor posing as the Detective. Your job is to figure out which is which before you're misled.",
    strategy:
      "Watch how both suspects behave. The real Detective guides the team wisely; the Impostor misdirects. Trust your reads over time.",
  },
  {
    name: "Agent",
    emoji: "🪪",
    team: "good" as const,
    shortDesc: "No special intel — use logic and observation",
    fullDesc:
      "A field Agent has no classified intel. You must identify the Moles through behavior, voting patterns, and deduction alone.",
    strategy:
      "Watch who keeps ending up on failed missions, who votes to block good teams, and who seems suspiciously confident.",
  },
  {
    name: "Godfather",
    emoji: "🎯",
    team: "evil" as const,
    shortDesc: "Knows Mole allies. Gets one shot to expose the Detective if Agents win",
    fullDesc:
      "The Godfather knows all Moles except the Lone Wolf. If Agents complete 3 missions, the Godfather gets one final shot to identify and expose the Detective. A correct guess means Moles win.",
    strategy:
      "Blend in. Watch for the operative who seems to know too much — that's likely the Detective. Save your read for the final identification.",
  },
  {
    name: "Impostor",
    emoji: "🎭",
    team: "evil" as const,
    shortDesc: "Appears as a possible Detective to the Deputy",
    fullDesc:
      "The Impostor appears in the Deputy's briefing alongside the real Detective. Your mission is to confuse the Deputy into trusting the wrong person.",
    strategy:
      "Act wise and helpful, like you're secretly guiding the Agents. Make the Deputy believe you're the real Detective.",
  },
  {
    name: "Shadow",
    emoji: "🌑",
    team: "evil" as const,
    shortDesc: "Hidden from the Detective — the invisible threat",
    fullDesc:
      "The Shadow is the only Mole the Detective cannot identify. This grants total freedom of movement — the Detective won't point suspicion at you.",
    strategy:
      "You have ultimate cover — the Detective is blind to you. Build trust with the Agents and infiltrate missions undetected.",
  },
  {
    name: "Lone Wolf",
    emoji: "🐺",
    team: "evil" as const,
    shortDesc: "Rogue operative — doesn't know other Moles, and is visible to the Detective",
    fullDesc:
      "The Lone Wolf doesn't know who the other Moles are, and they don't know the Lone Wolf. You must find your allies through deduction alone — and the Detective can see you.",
    strategy:
      "Work alone. Figure out who else is a Mole the same way Agents do. Sabotage missions whenever you make it onto one.",
  },
  {
    name: "Henchman",
    emoji: "💀",
    team: "evil" as const,
    shortDesc: "Knows Mole allies. Works together to sabotage missions",
    fullDesc:
      "A Henchman knows all Moles except the Lone Wolf. Coordinate with your allies to get onto missions and vote to fail them.",
    strategy:
      "Stay subtle. Too many Moles on one mission raises suspicion. Support your allies without making it obvious.",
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
            <span className="text-xl">🕵️</span>
            <h2 className="text-base font-bold text-white">How to Play Undercover</h2>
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
                  icon: "👥",
                  title: "Team Proposals",
                  desc: "The Handler picks operatives for a mission. Everyone votes to approve or reject the team.",
                },
                {
                  icon: "🗳️",
                  title: "Team Voting",
                  desc: "Majority approves → team goes on mission. 5 consecutive rejections = Moles win automatically.",
                },
                {
                  icon: "🕵️",
                  title: "Missions",
                  desc: "Mission members secretly play Success or Fail. Agents must play Success; Moles can play either. One Fail = mission fails (Mission 4 in 7+ player games needs 2 fails).",
                },
                {
                  icon: "🎯",
                  title: "Final Identification",
                  desc: "If Agents win 3 missions, the Godfather gets one final shot to identify the Detective. Correct guess = Moles win.",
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
                  <span className="text-[#3B82F6] font-bold">Agents win</span>{" "}
                  by completing 3 missions AND the Godfather failing to find the Detective.{" "}
                  <span className="text-[#EF4444] font-bold">Moles win</span>{" "}
                  by failing 3 missions, 5 vote rejections in a row, or the Godfather exposing the Detective.
                </p>
              </div>
            </div>
          </section>

          {/* Characters */}
          <section>
            <h3 className="text-[10px] font-semibold text-[#A78BFA] uppercase tracking-widest mb-3">
              Operatives
            </h3>
            <div className="space-y-2">
              {ROLES.map((role) => {
                const isGood = role.team === "good";
                return (
                  <div
                    key={role.name}
                    className={`rounded-xl p-3.5 border ${
                      isGood
                        ? "bg-[#3B82F6]/5 border-[#3B82F6]/25"
                        : "bg-[#EF4444]/5 border-[#EF4444]/25"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 mb-2">
                      <span className="text-2xl">{role.emoji}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p
                            className={`text-sm font-bold ${
                              isGood ? "text-[#3B82F6]" : "text-[#EF4444]"
                            }`}
                          >
                            {role.name}
                          </p>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ${
                              isGood
                                ? "bg-[#3B82F6]/20 text-[#3B82F6]"
                                : "bg-[#EF4444]/20 text-[#EF4444]"
                            }`}
                          >
                            {isGood ? "Agents" : "Moles"}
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
                        isGood ? "bg-[#3B82F6]/10" : "bg-[#EF4444]/10"
                      }`}
                    >
                      <p
                        className={`text-[10px] font-bold mb-0.5 ${
                          isGood ? "text-[#3B82F6]" : "text-[#EF4444]"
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

          {/* Mission Sizes */}
          <section>
            <h3 className="text-[10px] font-semibold text-[#A78BFA] uppercase tracking-widest mb-3">
              Mission Team Sizes
            </h3>
            <div className="bg-[#1E1B4B] border border-[#7C3AED]/20 rounded-xl p-3">
              <div className="grid grid-cols-6 gap-1 text-center mb-2">
                <p className="text-[10px] text-[#A78BFA] font-bold">Players</p>
                {[1, 2, 3, 4, 5].map((q) => (
                  <p key={q} className="text-[10px] text-[#A78BFA] font-bold">
                    M{q}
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
                * Mission 4 in 7+ player games requires 2 Fail cards to fail
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
