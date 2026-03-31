"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  Game, Player, AvalonState, AvalonRole, AVALON_QUEST_SIZES, AVALON_TEAM_COUNTS,
} from "@/lib/types";
import AvalonGuide from "@/components/AvalonGuide";

const GOOD_ROLES: AvalonRole[] = ["merlin", "percival", "loyal"];
const EVIL_ROLES: AvalonRole[] = ["assassin", "morgana", "mordred", "oberon", "minion"];

function isGoodRole(role: AvalonRole): boolean { return GOOD_ROLES.includes(role); }

function getRoleLabel(role: AvalonRole): string {
  const labels: Record<AvalonRole, string> = {
    merlin: "Detective", percival: "Deputy", loyal: "Agent",
    assassin: "Godfather", morgana: "Impostor", mordred: "Shadow", oberon: "Lone Wolf", minion: "Henchman",
  };
  return labels[role];
}

function getRoleEmoji(role: AvalonRole): string {
  const emojis: Record<AvalonRole, string> = {
    merlin: "🔍", percival: "🛡️", loyal: "🪪",
    assassin: "🎯", morgana: "🎭", mordred: "🌑", oberon: "🐺", minion: "💀",
  };
  return emojis[role];
}

function getStrategyTip(role: AvalonRole): string {
  const tips: Record<AvalonRole, string> = {
    merlin: "Drop subtle hints without being too obvious. If the Moles suspect you're the Detective, the Godfather wins even after 3 successful missions.",
    percival: "Watch how both suspects behave over time. The real Detective guides wisely; the Impostor misdirects. Trust your reads.",
    loyal: "Watch who keeps ending up on failed missions and who votes against good teams. Moles often over-explain their innocence.",
    assassin: "Blend in. Even if Moles lose, you can still win. Watch for the operative who seems to know too much — that's the Detective.",
    morgana: "Act wise and helpful, like you're secretly guiding the Agents. Make the Deputy believe you're the real Detective.",
    mordred: "The Detective can't see you — use this to build trust with the Agents and infiltrate missions undetected.",
    oberon: "You're alone. Find Mole allies through deduction just like Agents do. Sabotage missions whenever you make it onto one.",
    minion: "Stay subtle. Too many Moles on one mission raises suspicion. Support your allies without being obvious.",
  };
  return tips[role];
}

function getRoleDescription(role: AvalonRole, allPlayers: Player[], allRoles: Record<string, AvalonRole>): string {
  const evilPlayerNames = Object.entries(allRoles)
    .filter(([, r]) => EVIL_ROLES.includes(r) && r !== "oberon")
    .map(([id]) => allPlayers.find((p) => p.id === id)?.name)
    .filter(Boolean);

  const oberonName = Object.entries(allRoles)
    .filter(([, r]) => r === "oberon")
    .map(([id]) => allPlayers.find((p) => p.id === id)?.name)
    .filter(Boolean);

  // What Merlin sees: all evil except Mordred
  const merlinSees = Object.entries(allRoles)
    .filter(([, r]) => EVIL_ROLES.includes(r) && r !== "mordred")
    .map(([id]) => allPlayers.find((p) => p.id === id)?.name)
    .filter(Boolean);

  // What Percival sees: Merlin + Morgana (but doesn't know which is which)
  const percivalSees = Object.entries(allRoles)
    .filter(([, r]) => r === "merlin" || r === "morgana")
    .map(([id]) => allPlayers.find((p) => p.id === id)?.name)
    .filter(Boolean);

  switch (role) {
    case "merlin":
      return merlinSees.length > 0
        ? `Your intel on the Moles: ${merlinSees.join(", ")}. Stay hidden — if Moles lose, the Godfather will try to expose you.`
        : "You have no Moles in your sights (the Shadow is hidden from you).";
    case "percival":
      return percivalSees.length === 2
        ? `Your briefing shows two suspects: ${percivalSees.join(" and ")}. One is the real Detective, one is the Impostor — figure out which!`
        : percivalSees.length === 1
        ? `The Detective is: ${percivalSees[0]}.`
        : "You sense the Detective's presence but cannot identify them.";
    case "loyal":
      return "You have no classified intel. Use observation and logic to identify the Moles.";
    case "assassin":
      return evilPlayerNames.length > 1
        ? `Your Mole allies: ${evilPlayerNames.filter((n) => n !== allPlayers.find((p) => allRoles[p.id] === "assassin")?.name).join(", ")}. If Agents win 3 missions, you get one shot to expose the Detective.`
        : "If Agents win 3 missions, you get one shot to expose the Detective and steal the victory.";
    case "morgana":
      return `Your Mole allies: ${evilPlayerNames.filter((n) => n !== allPlayers.find((p) => allRoles[p.id] === "morgana")?.name).join(", ")}. The Deputy sees you as a possible Detective — use that to confuse the Agents.`;
    case "mordred":
      return `Your Mole allies: ${evilPlayerNames.filter((n) => n !== allPlayers.find((p) => allRoles[p.id] === "mordred")?.name).join(", ")}. The Detective cannot see you — you are hidden.`;
    case "oberon":
      return "You are a Mole but you don't know your allies, and they don't know you. Work alone.";
    case "minion":
      return evilPlayerNames.length > 1
        ? `Your Mole allies: ${evilPlayerNames.filter((n) => n !== allPlayers.find((p) => allRoles[p.id] === "minion")?.name).join(", ")}.`
        : "You answer to the Godfather.";
  }
}

export default function AvalonPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [myId, setMyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Local UI state
  const [selectedTeam, setSelectedTeam] = useState<string[]>([]);
  const [myVote, setMyVote] = useState<"approve" | "reject" | null>(null);
  const [myQuestVote, setMyQuestVote] = useState<"success" | "fail" | null>(null);
  const [assassinTarget, setAssassinTarget] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showRole, setShowRole] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const avalon = game?.avalon_state as AvalonState | undefined;
  const me = players.find((p) => p.id === myId);
  const myRole = me?.avalon_role as AvalonRole | undefined;
  const isHost = me?.is_host || false;

  // Build a map of player ID -> role for role info
  const roleMap: Record<string, AvalonRole> = {};
  if (players.length > 0) {
    for (const p of players) {
      if (p.avalon_role) roleMap[p.id] = p.avalon_role as AvalonRole;
    }
  }

  const playerById = useCallback((id: string) => players.find((p) => p.id === id), [players]);

  // Load game data
  useEffect(() => {
    const playerId = localStorage.getItem("playerId");
    setMyId(playerId);

    async function load() {
      const { data: gameData } = await supabase.from("games").select().eq("code", code).single();
      if (!gameData || gameData.game_type !== "avalon") { router.push("/"); return; }
      setGame(gameData);

      const { data: playerData } = await supabase.from("players").select().eq("game_id", gameData.id);
      setPlayers(playerData || []);
      setLoading(false);
    }

    load();

    const gameChannel = supabase.channel(`avalon-game-${code}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `code=eq.${code}` }, (payload) => {
        const updated = payload.new as Game;
        setGame(updated);
        if (updated.status === "waiting") router.push(`/lobby/${code}`);
      })
      .subscribe();

    const playerChannel = supabase.channel(`avalon-players-${code}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "players" }, (payload) => {
        setPlayers((prev) => prev.map((p) => p.id === payload.new.id ? (payload.new as Player) : p));
      })
      .subscribe();

    const poll = setInterval(async () => {
      const { data: gd } = await supabase.from("games").select().eq("code", code).single();
      if (!gd) return;
      if (gd.status === "waiting") { router.push(`/lobby/${code}`); return; }
      setGame(gd);
      const { data: pd } = await supabase.from("players").select().eq("game_id", gd.id);
      if (pd) setPlayers(pd);
    }, 3000);

    return () => {
      supabase.removeChannel(gameChannel);
      supabase.removeChannel(playerChannel);
      clearInterval(poll);
    };
  }, [code, router]);

  // Reset local state when phase changes
  useEffect(() => {
    setMyVote(null);
    setMyQuestVote(null);
    setSelectedTeam(avalon?.team || []);
    setSubmitting(false);
  }, [avalon?.phase, avalon?.quest_number, avalon?.vote_track]);

  if (loading || !game || !avalon || !me || !myRole) {
    return <div className="min-h-screen flex items-center justify-center"><div className="text-4xl">🕵️</div></div>;
  }

  const currentLeaderId = avalon.player_order[avalon.leader_index];
  const isLeader = myId === currentLeaderId;
  const questSizes = AVALON_QUEST_SIZES[avalon.player_order.length] || [];
  const currentQuestSize = questSizes[avalon.quest_number - 1] || 2;
  const goodWins = avalon.quest_results.filter((r) => r === "success").length;
  const evilWins = avalon.quest_results.filter((r) => r === "fail").length;

  // Does this quest require 2 fails? (Quest 4 in 7+ player games)
  const requiresTwoFails = avalon.quest_number === 4 && avalon.player_order.length >= 7;

  async function updateAvalonState(newState: Partial<AvalonState>) {
    if (!game || !avalon) return;
    await supabase.from("games").update({
      avalon_state: { ...avalon, ...newState },
    }).eq("id", game.id);
  }

  // Fetch fresh avalon state to avoid race conditions when multiple players act simultaneously
  async function fetchFreshAvalon(): Promise<AvalonState | null> {
    if (!game) return null;
    const { data } = await supabase.from("games").select("avalon_state").eq("id", game.id).single();
    return (data?.avalon_state as AvalonState) || null;
  }

  // ── ROLE REVEAL ──
  async function handleRoleReady() {
    if (!myId || !game) return;
    setSubmitting(true);

    const fresh = await fetchFreshAvalon();
    if (!fresh || fresh.phase !== "role_reveal") { setSubmitting(false); return; }

    const newReady = [...(fresh.ready_players || [])];
    if (!newReady.includes(myId)) newReady.push(myId);

    // If all players ready, move to team proposal
    if (newReady.length >= fresh.player_order.length) {
      await supabase.from("games").update({
        avalon_state: { ...fresh, phase: "team_proposal", ready_players: newReady },
        status: "playing",
      }).eq("id", game.id);
    } else {
      await supabase.from("games").update({
        avalon_state: { ...fresh, ready_players: newReady },
      }).eq("id", game.id);
    }
    setSubmitting(false);
  }

  // ── TEAM PROPOSAL ──
  function toggleTeamMember(playerId: string) {
    setSelectedTeam((prev) => {
      if (prev.includes(playerId)) return prev.filter((id) => id !== playerId);
      if (prev.length >= currentQuestSize) return prev;
      return [...prev, playerId];
    });
  }

  async function submitTeam() {
    if (selectedTeam.length !== currentQuestSize) return;
    setSubmitting(true);
    await updateAvalonState({
      phase: "team_vote",
      team: selectedTeam,
      votes: {},
    });
    setSubmitting(false);
  }

  // ── TEAM VOTE ──
  async function submitVote(vote: "approve" | "reject") {
    if (!myId || !game || submitting) return;
    setMyVote(vote);
    setSubmitting(true);

    // Re-fetch fresh state to avoid race conditions with simultaneous votes
    const fresh = await fetchFreshAvalon();
    if (!fresh || fresh.phase !== "team_vote") { setSubmitting(false); return; }

    const newVotes = { ...fresh.votes, [myId]: vote };

    // Check if all players have voted
    if (Object.keys(newVotes).length >= fresh.player_order.length) {
      const approves = Object.values(newVotes).filter((v) => v === "approve").length;
      const approved = approves > fresh.player_order.length / 2;

      const historyEntry = {
        team: fresh.team,
        leader: fresh.player_order[fresh.leader_index],
        votes: newVotes,
        approved,
      };

      if (approved) {
        // Move to quest phase
        await supabase.from("games").update({
          avalon_state: {
            ...fresh,
            phase: "quest",
            votes: newVotes,
            vote_history: [...fresh.vote_history, historyEntry],
            vote_track: 0,
            quest_votes: {},
          },
        }).eq("id", game.id);
      } else {
        const newVoteTrack = fresh.vote_track + 1;

        if (newVoteTrack >= 5) {
          // 5th rejection = Moles win
          const revealedRoles: Record<string, AvalonRole> = {};
          for (const p of players) {
            if (p.avalon_role) revealedRoles[p.id] = p.avalon_role as AvalonRole;
          }
          await supabase.from("games").update({
            status: "finished",
            avalon_state: {
              ...fresh,
              phase: "game_over",
              votes: newVotes,
              vote_history: [...fresh.vote_history, historyEntry],
              vote_track: newVoteTrack,
              winner: "evil",
              win_reason: "5 team proposals rejected in a row",
              revealed_roles: revealedRoles,
            },
          }).eq("id", game.id);
        } else {
          // Move to next leader
          const nextLeader = (fresh.leader_index + 1) % fresh.player_order.length;
          await supabase.from("games").update({
            avalon_state: {
              ...fresh,
              phase: "team_proposal",
              votes: newVotes,
              vote_history: [...fresh.vote_history, historyEntry],
              vote_track: newVoteTrack,
              leader_index: nextLeader,
              team: [],
            },
          }).eq("id", game.id);
        }
      }
    } else {
      await supabase.from("games").update({
        avalon_state: { ...fresh, votes: newVotes },
      }).eq("id", game.id);
    }
    setSubmitting(false);
  }

  // ── QUEST VOTE ──
  async function submitQuestVote(vote: "success" | "fail") {
    if (!myId || !game || submitting) return;
    // Good players MUST play success
    if (isGoodRole(myRole!) && vote === "fail") return;
    setMyQuestVote(vote);
    setSubmitting(true);

    // Re-fetch fresh state to avoid race conditions with simultaneous quest votes
    const fresh = await fetchFreshAvalon();
    if (!fresh || fresh.phase !== "quest") { setSubmitting(false); return; }

    const newQuestVotes = { ...fresh.quest_votes, [myId]: vote };
    const freshRequiresTwoFails = fresh.quest_number === 4 && fresh.player_order.length >= 7;

    if (Object.keys(newQuestVotes).length >= fresh.team.length) {
      // Resolve quest
      const failCount = Object.values(newQuestVotes).filter((v) => v === "fail").length;
      const questFailed = freshRequiresTwoFails ? failCount >= 2 : failCount >= 1;
      const result = questFailed ? "fail" : "success";
      const newResults = [...fresh.quest_results, result] as ("success" | "fail")[];

      const newGoodWins = newResults.filter((r) => r === "success").length;
      const newEvilWins = newResults.filter((r) => r === "fail").length;

      if (newEvilWins >= 3) {
        // Moles win by failing 3 missions
        const revealedRoles: Record<string, AvalonRole> = {};
        for (const p of players) {
          if (p.avalon_role) revealedRoles[p.id] = p.avalon_role as AvalonRole;
        }
        await supabase.from("games").update({
          status: "finished",
          avalon_state: {
            ...fresh,
            phase: "game_over",
            quest_votes: newQuestVotes,
            quest_results: newResults,
            winner: "evil",
            win_reason: "3 missions sabotaged",
            revealed_roles: revealedRoles,
          },
        }).eq("id", game.id);
      } else if (newGoodWins >= 3) {
        // Good wins 3 quests — assassination phase
        await supabase.from("games").update({
          avalon_state: {
            ...fresh,
            phase: "assassination",
            quest_votes: newQuestVotes,
            quest_results: newResults,
          },
        }).eq("id", game.id);
      } else {
        // Next quest
        const nextLeader = (fresh.leader_index + 1) % fresh.player_order.length;
        await supabase.from("games").update({
          avalon_state: {
            ...fresh,
            phase: "team_proposal",
            quest_votes: newQuestVotes,
            quest_results: newResults,
            quest_number: fresh.quest_number + 1,
            leader_index: nextLeader,
            team: [],
            votes: {},
            vote_track: 0,
          },
        }).eq("id", game.id);
      }
    } else {
      await supabase.from("games").update({
        avalon_state: { ...fresh, quest_votes: newQuestVotes },
      }).eq("id", game.id);
    }
    setSubmitting(false);
  }

  // ── ASSASSINATION ──
  async function submitAssassination() {
    if (!assassinTarget || submitting) return;
    setSubmitting(true);

    const targetRole = players.find((p) => p.id === assassinTarget)?.avalon_role;
    const assassinatedMerlin = targetRole === "merlin";

    const revealedRoles: Record<string, AvalonRole> = {};
    for (const p of players) {
      if (p.avalon_role) revealedRoles[p.id] = p.avalon_role as AvalonRole;
    }

    await updateAvalonState({
      phase: "game_over",
      assassination_target: assassinTarget,
      winner: assassinatedMerlin ? "evil" : "good",
      win_reason: assassinatedMerlin ? "Godfather identified the Detective" : "Godfather missed — Detective survives",
      revealed_roles: revealedRoles,
    });
    await supabase.from("games").update({ status: "finished" }).eq("id", game!.id);
    setSubmitting(false);
  }

  // ── BOT LOGIC (host-driven) ─────────────────────────────────────────────

  // Role reveal: bots mark ready
  useEffect(() => {
    if (!isHost || !avalon || avalon.phase !== "role_reveal" || !game) return;
    const gameId = game.id;
    const bots = players.filter((p) => p.is_bot && !avalon.ready_players.includes(p.id));
    if (!bots.length) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const bot of bots) {
      const t = setTimeout(async () => {
        if (cancelled) return;
        const fresh = await fetchFreshAvalon();
        if (!fresh || fresh.phase !== "role_reveal") return;
        if (fresh.ready_players.includes(bot.id)) return;
        const newReady = [...fresh.ready_players, bot.id];
        if (newReady.length >= fresh.player_order.length) {
          await supabase.from("games").update({
            avalon_state: { ...fresh, phase: "team_proposal", ready_players: newReady },
            status: "playing",
          }).eq("id", gameId);
        } else {
          await supabase.from("games").update({
            avalon_state: { ...fresh, ready_players: newReady },
          }).eq("id", gameId);
        }
      }, 2000 + Math.random() * 4000);
      timers.push(t);
    }
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, avalon?.phase, game?.id]);

  // Team proposal: if the leader is a bot, they pick a random team
  useEffect(() => {
    if (!isHost || !avalon || avalon.phase !== "team_proposal" || !game) return;
    const gameId = game.id;
    const leaderId = avalon.player_order[avalon.leader_index];
    const leader = players.find((p) => p.id === leaderId);
    if (!leader?.is_bot) return;
    const questSize = (AVALON_QUEST_SIZES[avalon.player_order.length] || [])[avalon.quest_number - 1] || 2;
    let cancelled = false;
    const t = setTimeout(async () => {
      if (cancelled) return;
      const fresh = await fetchFreshAvalon();
      if (!fresh || fresh.phase !== "team_proposal") return;
      if (fresh.player_order[fresh.leader_index] !== leaderId) return;
      const shuffled = [...fresh.player_order].sort(() => Math.random() - 0.5);
      const team = shuffled.slice(0, questSize);
      await supabase.from("games").update({
        avalon_state: { ...fresh, phase: "team_vote", team, votes: {} },
      }).eq("id", gameId);
    }, 3000 + Math.random() * 5000);
    return () => { cancelled = true; clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, avalon?.phase, avalon?.leader_index, avalon?.quest_number, game?.id]);

  // Team vote: bots vote sequentially
  useEffect(() => {
    if (!isHost || !avalon || avalon.phase !== "team_vote" || !game) return;
    const gameId = game.id;
    const bots = players.filter((p) => p.is_bot && !(p.id in (avalon.votes || {})));
    if (!bots.length) return;
    let cancelled = false;

    async function processBotVotes() {
      for (const bot of bots) {
        if (cancelled) return;
        await new Promise((r) => setTimeout(r, 800 + Math.random() * 2200));
        if (cancelled) return;
        const fresh = await fetchFreshAvalon();
        if (!fresh || fresh.phase !== "team_vote") return;
        if (bot.id in fresh.votes) continue;
        const vote: "approve" | "reject" = Math.random() < 0.6 ? "approve" : "reject";
        const newVotes = { ...fresh.votes, [bot.id]: vote };
        if (Object.keys(newVotes).length >= fresh.player_order.length) {
          const approves = Object.values(newVotes).filter((v) => v === "approve").length;
          const approved = approves > fresh.player_order.length / 2;
          const historyEntry = { team: fresh.team, leader: fresh.player_order[fresh.leader_index], votes: newVotes, approved };
          if (approved) {
            await supabase.from("games").update({
              avalon_state: { ...fresh, phase: "quest", votes: newVotes, vote_history: [...fresh.vote_history, historyEntry], vote_track: 0, quest_votes: {} },
            }).eq("id", gameId);
          } else {
            const newVoteTrack = fresh.vote_track + 1;
            if (newVoteTrack >= 5) {
              const revealedRoles: Record<string, AvalonRole> = {};
              for (const p of players) { if (p.avalon_role) revealedRoles[p.id] = p.avalon_role as AvalonRole; }
              await supabase.from("games").update({
                status: "finished",
                avalon_state: { ...fresh, phase: "game_over", votes: newVotes, vote_history: [...fresh.vote_history, historyEntry], vote_track: newVoteTrack, winner: "evil", win_reason: "5 team proposals rejected in a row", revealed_roles: revealedRoles },
              }).eq("id", gameId);
            } else {
              const nextLeader = (fresh.leader_index + 1) % fresh.player_order.length;
              await supabase.from("games").update({
                avalon_state: { ...fresh, phase: "team_proposal", votes: newVotes, vote_history: [...fresh.vote_history, historyEntry], vote_track: newVoteTrack, leader_index: nextLeader, team: [] },
              }).eq("id", gameId);
            }
          }
        } else {
          await supabase.from("games").update({
            avalon_state: { ...fresh, votes: newVotes },
          }).eq("id", gameId);
        }
      }
    }

    const t = setTimeout(processBotVotes, 500);
    return () => { cancelled = true; clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, avalon?.phase, avalon?.vote_track, avalon?.quest_number, game?.id]);

  // Quest vote: bots on the team vote sequentially
  useEffect(() => {
    if (!isHost || !avalon || avalon.phase !== "quest" || !game) return;
    const gameId = game.id;
    const botsOnTeam = players.filter((p) => p.is_bot && avalon.team.includes(p.id) && !(p.id in (avalon.quest_votes || {})));
    if (!botsOnTeam.length) return;
    let cancelled = false;

    async function processBotQuestVotes() {
      for (const bot of botsOnTeam) {
        if (cancelled) return;
        await new Promise((r) => setTimeout(r, 800 + Math.random() * 2200));
        if (cancelled) return;
        const fresh = await fetchFreshAvalon();
        if (!fresh || fresh.phase !== "quest") return;
        if (bot.id in fresh.quest_votes) continue;
        const botRole = bot.avalon_role as AvalonRole | undefined;
        const isEvilBot = botRole ? EVIL_ROLES.includes(botRole) : false;
        const vote: "success" | "fail" = isEvilBot && Math.random() < 0.7 ? "fail" : "success";
        const newQuestVotes = { ...fresh.quest_votes, [bot.id]: vote };
        const freshRequiresTwoFails = fresh.quest_number === 4 && fresh.player_order.length >= 7;
        if (Object.keys(newQuestVotes).length >= fresh.team.length) {
          const failCount = Object.values(newQuestVotes).filter((v) => v === "fail").length;
          const questFailed = freshRequiresTwoFails ? failCount >= 2 : failCount >= 1;
          const result = questFailed ? "fail" : "success";
          const newResults = [...fresh.quest_results, result] as ("success" | "fail")[];
          const newGoodWins = newResults.filter((r) => r === "success").length;
          const newEvilWins = newResults.filter((r) => r === "fail").length;
          if (newEvilWins >= 3) {
            const revealedRoles: Record<string, AvalonRole> = {};
            for (const p of players) { if (p.avalon_role) revealedRoles[p.id] = p.avalon_role as AvalonRole; }
            await supabase.from("games").update({
              status: "finished",
              avalon_state: { ...fresh, phase: "game_over", quest_votes: newQuestVotes, quest_results: newResults, winner: "evil", win_reason: "3 missions sabotaged", revealed_roles: revealedRoles },
            }).eq("id", gameId);
          } else if (newGoodWins >= 3) {
            await supabase.from("games").update({
              avalon_state: { ...fresh, phase: "assassination", quest_votes: newQuestVotes, quest_results: newResults },
            }).eq("id", gameId);
          } else {
            const nextLeader = (fresh.leader_index + 1) % fresh.player_order.length;
            await supabase.from("games").update({
              avalon_state: { ...fresh, phase: "team_proposal", quest_votes: newQuestVotes, quest_results: newResults, quest_number: fresh.quest_number + 1, leader_index: nextLeader, team: [], votes: {}, vote_track: 0 },
            }).eq("id", gameId);
          }
        } else {
          await supabase.from("games").update({
            avalon_state: { ...fresh, quest_votes: newQuestVotes },
          }).eq("id", gameId);
        }
      }
    }

    const t = setTimeout(processBotQuestVotes, 500);
    return () => { cancelled = true; clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, avalon?.phase, avalon?.quest_number, game?.id]);

  // Assassination: if the assassin is a bot, pick a random good player
  useEffect(() => {
    if (!isHost || !avalon || avalon.phase !== "assassination" || !game) return;
    const gameId = game.id;
    const assassinEntry = Object.entries(roleMap).find(([, r]) => r === "assassin");
    if (!assassinEntry) return;
    const assassinId = assassinEntry[0];
    const assassin = players.find((p) => p.id === assassinId);
    if (!assassin?.is_bot) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      if (cancelled) return;
      const fresh = await fetchFreshAvalon();
      if (!fresh || fresh.phase !== "assassination") return;
      const goodPlayers = players.filter((p) => {
        const role = p.avalon_role as AvalonRole | undefined;
        return role && isGoodRole(role);
      });
      if (!goodPlayers.length) return;
      const target = goodPlayers[Math.floor(Math.random() * goodPlayers.length)];
      const targetRole = target.avalon_role;
      const assassinatedMerlin = targetRole === "merlin";
      const revealedRoles: Record<string, AvalonRole> = {};
      for (const p of players) { if (p.avalon_role) revealedRoles[p.id] = p.avalon_role as AvalonRole; }
      await supabase.from("games").update({
        status: "finished",
        avalon_state: { ...fresh, phase: "game_over", assassination_target: target.id, winner: assassinatedMerlin ? "evil" : "good", win_reason: assassinatedMerlin ? "Godfather identified the Detective" : "Godfather missed — Detective survives", revealed_roles: revealedRoles },
      }).eq("id", gameId);
    }, 3000 + Math.random() * 5000);
    return () => { cancelled = true; clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, avalon?.phase, game?.id]);

  // ── BACK TO LOBBY ──
  async function handleBackToLobby() {
    if (!game) return;
    setSubmitting(true);
    await supabase.from("games").update({
      status: "waiting",
      started_at: null,
      avalon_state: null,
    }).eq("id", game.id);
    for (const p of players) {
      await supabase.from("players").update({
        score: 0, avalon_role: null, is_ready: false, finished_at: null,
      }).eq("id", p.id);
    }
    router.push(`/lobby/${code}`);
  }

  // ── QUEST TRACKER (shared UI) ──
  function QuestTracker() {
    if (!avalon) return null;
    return (
      <div className="flex gap-1.5 justify-center mb-4">
        {questSizes.map((size, i) => {
          const questNum = i + 1;
          const result = avalon.quest_results[i];
          const isCurrent = questNum === avalon.quest_number && avalon.phase !== "game_over" && avalon.phase !== "assassination";
          return (
            <div key={i} className={`w-12 h-12 rounded-lg flex flex-col items-center justify-center border-2 transition-all ${
              result === "success" ? "bg-[#3B82F6]/20 border-[#3B82F6]" :
              result === "fail" ? "bg-[#EF4444]/20 border-[#EF4444]" :
              isCurrent ? "bg-[#7C3AED]/20 border-[#7C3AED] ring-2 ring-[#7C3AED]/50" :
              "bg-[#1E1B4B] border-[#1E1B4B]"
            }`}>
              {result === "success" ? <span className="text-lg">✅</span> :
               result === "fail" ? <span className="text-lg">❌</span> :
               <span className="text-xs font-bold text-[#A78BFA]">{size}</span>}
              <span className="text-[8px] text-[#A78BFA]">M{questNum}</span>
            </div>
          );
        })}
      </div>
    );
  }

  // ── VOTE TRACK ──
  function VoteTrack() {
    if (!avalon || (avalon.phase !== "team_proposal" && avalon.phase !== "team_vote")) return null;
    return (
      <div className="flex gap-1 justify-center mb-3">
        {[1, 2, 3, 4, 5].map((n) => (
          <div key={n} className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
            n <= avalon.vote_track ? "bg-[#F43F5E] text-white" : "bg-[#1E1B4B] text-[#A78BFA]"
          }`}>
            {n}
          </div>
        ))}
        <span className="text-[10px] text-[#A78BFA] ml-1 self-center">rejections</span>
      </div>
    );
  }

  // ── ROLE PEEK BUTTON ──
  function RolePeek() {
    if (!avalon || avalon.phase === "role_reveal" || avalon.phase === "game_over") return null;
    return (
      <>
        {/* Guide button — top left */}
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="fixed top-4 left-4 z-50 w-10 h-10 rounded-full bg-[#1E1B4B] border border-[#7C3AED]/30 flex items-center justify-center font-bold text-[#A78BFA] text-base active:bg-[#312E81] touch-manipulation"
          aria-label="How to Play"
        >
          ?
        </button>
        {/* Role peek button — top right */}
        <button
          type="button"
          onClick={() => setShowRole(!showRole)}
          className="fixed top-4 right-4 z-50 w-10 h-10 rounded-full bg-[#1E1B4B] border border-[#7C3AED]/30 flex items-center justify-center text-lg active:bg-[#312E81] touch-manipulation"
        >
          {showRole ? "✕" : getRoleEmoji(myRole!)}
        </button>
        {showRole && (
          <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center px-6" onClick={() => setShowRole(false)}>
            <div className={`w-full max-w-xs rounded-2xl p-6 text-center border-2 ${
              isGoodRole(myRole!) ? "bg-[#3B82F6]/10 border-[#3B82F6]/30" : "bg-[#EF4444]/10 border-[#EF4444]/30"
            }`} onClick={(e) => e.stopPropagation()}>
              <p className="text-4xl mb-2">{getRoleEmoji(myRole!)}</p>
              <p className={`text-xl font-bold ${isGoodRole(myRole!) ? "text-[#3B82F6]" : "text-[#EF4444]"}`}>
                {getRoleLabel(myRole!)}
              </p>
              <p className={`text-xs mt-1 ${isGoodRole(myRole!) ? "text-[#3B82F6]" : "text-[#EF4444]"}`}>
                {isGoodRole(myRole!) ? "Agents" : "Moles"}
              </p>
              <p className="text-sm text-[#A78BFA] mt-3">
                {getRoleDescription(myRole!, players, roleMap)}
              </p>
            </div>
          </div>
        )}
      </>
    );
  }

  // ══════════════════════════════════════════
  // PHASE: ROLE REVEAL
  // ══════════════════════════════════════════
  if (avalon.phase === "role_reveal") {
    const iAmReady = avalon.ready_players?.includes(myId!) || false;
    const readyCount = avalon.ready_players?.length || 0;
    const isGood = isGoodRole(myRole!);
    const description = getRoleDescription(myRole!, players, roleMap);
    const strategyTip = getStrategyTip(myRole!);

    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center px-5 py-8 bg-[#0F0F23]">
        {showGuide && <AvalonGuide onClose={() => setShowGuide(false)} />}

        {/* Mystery card → revealed card */}
        {!revealed ? (
          <div className="w-full max-w-xs animate-fade-in-slow">
            <p className="text-center text-[10px] text-[#A78BFA] uppercase tracking-widest mb-6">
              The game has begun
            </p>
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="w-full rounded-2xl border-2 border-[#7C3AED]/40 bg-[#1E1B4B] p-10 flex flex-col items-center gap-4 active:scale-[0.98] transition-transform touch-manipulation"
            >
              <span className="text-7xl">🕵️</span>
              <div className="text-center">
                <p className="text-white font-bold text-lg">Classified Briefing</p>
                <p className="text-[#A78BFA] text-sm mt-1">Tap to reveal — show no one</p>
              </div>
              <div className="flex gap-1 mt-2">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="w-1.5 h-1.5 rounded-full bg-[#7C3AED]/50" />
                ))}
              </div>
            </button>
            <p className="text-center text-[10px] text-[#7C3AED]/40 mt-4">
              Keep your screen private
            </p>
          </div>
        ) : (
          <div className="w-full max-w-xs animate-card-reveal">
            {/* Role card */}
            <div className={`rounded-2xl border-2 p-6 mb-5 ${
              isGood ? "bg-[#3B82F6]/8 border-[#3B82F6]/40" : "bg-[#EF4444]/8 border-[#EF4444]/40"
            }`} style={{ background: isGood ? "rgba(59,130,246,0.06)" : "rgba(239,68,68,0.06)" }}>
              {/* Top label */}
              <p className="text-[10px] uppercase tracking-widest text-center mb-4"
                style={{ color: isGood ? "#3B82F6" : "#EF4444", opacity: 0.7 }}>
                Classified Briefing
              </p>

              {/* Role identity */}
              <div className="text-center mb-5">
                <p className="text-6xl mb-3">{getRoleEmoji(myRole!)}</p>
                <p className={`text-3xl font-black tracking-wide ${isGood ? "text-[#3B82F6]" : "text-[#EF4444]"}`}>
                  {getRoleLabel(myRole!).toUpperCase()}
                </p>
                <span className={`inline-block mt-2 text-[11px] font-bold px-3 py-1 rounded-full ${
                  isGood ? "bg-[#3B82F6]/20 text-[#3B82F6]" : "bg-[#EF4444]/20 text-[#EF4444]"
                }`}>
                  {isGood ? "🔵 Agents" : "🔴 Moles"}
                </span>
              </div>

              {/* Divider */}
              <div className={`h-px mb-4 ${isGood ? "bg-[#3B82F6]/20" : "bg-[#EF4444]/20"}`} />

              {/* What you know */}
              <div className="mb-4">
                <p className={`text-[10px] font-bold uppercase tracking-wider mb-2 ${isGood ? "text-[#3B82F6]" : "text-[#EF4444]"}`}>
                  Your Intel
                </p>
                <p className="text-sm text-gray-300 leading-relaxed">{description}</p>
              </div>

              {/* Strategy tip */}
              <div className={`rounded-xl px-3.5 py-3 ${isGood ? "bg-[#3B82F6]/10" : "bg-[#EF4444]/10"}`}>
                <p className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${isGood ? "text-[#3B82F6]" : "text-[#EF4444]"}`}>
                  Your Cover
                </p>
                <p className="text-xs text-[#A78BFA] leading-relaxed">{strategyTip}</p>
              </div>
            </div>

            {/* Ready section */}
            <p className="text-xs text-[#A78BFA] text-center mb-3">
              {readyCount} / {avalon.player_order.length} players ready
            </p>

            {!iAmReady ? (
              <button
                type="button"
                onClick={handleRoleReady}
                disabled={submitting}
                className={`w-full font-bold py-4 px-8 rounded-xl text-lg touch-manipulation disabled:opacity-50 ${
                  isGood
                    ? "bg-[#3B82F6] active:bg-[#2563EB] text-white"
                    : "bg-[#EF4444] active:bg-[#DC2626] text-white"
                }`}
              >
                {submitting ? "..." : "Briefing Received"}
              </button>
            ) : (
              <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl py-4 px-8">
                <p className="text-[#A78BFA] text-center text-sm animate-pulse-soft">Waiting for others...</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="w-full mt-3 text-[#7C3AED]/60 text-xs py-2 text-center active:text-[#A78BFA]"
            >
              ? How to Play Undercover
            </button>
          </div>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════
  // PHASE: TEAM PROPOSAL
  // ══════════════════════════════════════════
  if (avalon.phase === "team_proposal") {
    const leader = playerById(currentLeaderId);

    return (
      <div className="h-[100dvh] flex flex-col bg-[#0F0F23]">
        <RolePeek />
        {showGuide && <AvalonGuide onClose={() => setShowGuide(false)} />}
        <div className="flex-1 overflow-y-auto px-4 pt-5 pb-3">
          <div className="max-w-sm mx-auto">
            <QuestTracker />
            <VoteTrack />

            {/* Show last rejected vote results */}
            {avalon.vote_history.length > 0 && avalon.vote_track > 0 && (() => {
              const lastVote = avalon.vote_history[avalon.vote_history.length - 1];
              const approveCount = Object.values(lastVote.votes).filter((v) => v === "approve").length;
              const rejectCount = Object.values(lastVote.votes).filter((v) => v === "reject").length;
              return (
                <div className="bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-xl p-3 mb-3">
                  <p className="text-[10px] text-[#F59E0B] uppercase tracking-wide font-semibold mb-2 text-center">
                    Last Vote — Rejected ({approveCount} Approve, {rejectCount} Reject)
                  </p>
                  <div className="space-y-1">
                    {avalon.player_order.map((pid) => {
                      const p = playerById(pid);
                      const vote = lastVote.votes[pid];
                      if (!vote) return null;
                      return (
                        <div key={pid} className={`rounded-lg px-3 py-1.5 flex items-center gap-2 border ${
                          vote === "approve" ? "bg-[#3B82F6]/10 border-[#3B82F6]/20" : "bg-[#F59E0B]/10 border-[#F59E0B]/20"
                        }`}>
                          <span>{p?.emoji || "😎"}</span>
                          <span className="text-sm text-white flex-1">{p?.name}</span>
                          <span className={`text-xs font-bold ${vote === "approve" ? "text-[#3B82F6]" : "text-[#F59E0B]"}`}>
                            {vote === "approve" ? "👍 Approve" : "👎 Reject"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <div className="text-center mb-4">
              <p className="text-[10px] text-[#A78BFA] uppercase tracking-wide font-semibold">Mission {avalon.quest_number}</p>
              {isLeader ? (
                <>
                  <p className="text-[#F59E0B] font-bold text-base mt-1">You are the Leader</p>
                  <div className="bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-lg px-4 py-2 mt-2 inline-block">
                    <p className="text-[#F59E0B] font-bold text-lg">Select {currentQuestSize} operatives for this mission</p>
                    <p className="text-[10px] text-[#A78BFA] mt-0.5">Everyone will vote to approve or reject your team</p>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-white text-sm mt-1">
                    <span className="font-bold">{leader?.emoji} {leader?.name}</span> is proposing a team of {currentQuestSize} for this mission
                  </p>
                  <p className="text-[10px] text-[#A78BFA] mt-1">You&apos;ll vote to approve or reject the team</p>
                </>
              )}
              {requiresTwoFails && (
                <p className="text-[10px] text-[#F59E0B] mt-2">⚠️ This mission needs 2 fails to fail</p>
              )}
            </div>

            {/* Player grid */}
            <div className="space-y-1.5">
              {avalon.player_order.map((pid) => {
                const p = playerById(pid);
                if (!p) return null;
                const selected = selectedTeam.includes(pid);
                const isCurrentLeader = pid === currentLeaderId;

                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => isLeader && toggleTeamMember(pid)}
                    disabled={!isLeader}
                    className={`w-full rounded-xl px-4 py-3 flex items-center gap-3 border-2 transition-all duration-200 touch-manipulation ${
                      selected
                        ? "bg-[#7C3AED]/20 border-[#7C3AED]"
                        : "bg-[#1E1B4B] border-[#1E1B4B] disabled:opacity-70"
                    } ${isLeader ? "active:bg-[#312E81]" : ""}`}
                  >
                    <span className="text-xl">{p.emoji || "😎"}</span>
                    <span className="font-medium text-sm text-white flex-1 text-left">{p.name}</span>
                    {isCurrentLeader && <span className="text-[10px] bg-[#F59E0B] text-black px-2 py-0.5 rounded-full font-bold">👑</span>}
                    {selected && <span className="text-[#7C3AED] text-lg">✓</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {isLeader && (
          <div className="shrink-0 px-4 pb-4 pt-2 bg-[#0F0F23]">
            <div className="max-w-sm mx-auto">
              <p className="text-xs text-[#A78BFA] text-center mb-2">
                {selectedTeam.length} / {currentQuestSize} selected
              </p>
              <button
                type="button"
                onClick={submitTeam}
                disabled={selectedTeam.length !== currentQuestSize || submitting}
                className="w-full bg-[#7C3AED] active:bg-[#6D28D9] disabled:opacity-50 text-white font-bold py-4 rounded-xl text-lg touch-manipulation"
              >
                {submitting ? "..." : "Propose Team"}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════
  // PHASE: TEAM VOTE
  // ══════════════════════════════════════════
  if (avalon.phase === "team_vote") {
    const leader = playerById(currentLeaderId);
    const allVoted = Object.keys(avalon.votes).length >= avalon.player_order.length;
    const myVoteSubmitted = avalon.votes[myId!];
    const votedCount = Object.keys(avalon.votes).length;

    return (
      <div className="h-[100dvh] flex flex-col bg-[#0F0F23]">
        <RolePeek />
        {showGuide && <AvalonGuide onClose={() => setShowGuide(false)} />}
        <div className="flex-1 overflow-y-auto px-4 pt-5 pb-3">
          <div className="max-w-sm mx-auto">
            <QuestTracker />
            <VoteTrack />

            <div className="text-center mb-4">
              <p className="text-[10px] text-[#A78BFA] uppercase tracking-wide font-semibold">
                {allVoted ? "Vote Results" : "Vote on Team"}
              </p>
              <p className="text-white text-xs mt-1">
                {leader?.emoji} {leader?.name}&apos;s team for Mission {avalon.quest_number}
              </p>
            </div>

            {/* Proposed team */}
            <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl p-3 mb-4">
              <div className="flex flex-wrap gap-2 justify-center">
                {avalon.team.map((pid) => {
                  const p = playerById(pid);
                  return (
                    <div key={pid} className="flex items-center gap-1.5 bg-[#7C3AED]/20 border border-[#7C3AED]/30 rounded-full px-3 py-1.5">
                      <span className="text-lg">{p?.emoji || "😎"}</span>
                      <span className="text-sm text-white font-medium">{p?.name}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Vote status / results */}
            {allVoted ? (
              <div className="space-y-1.5 mb-4">
                {avalon.player_order.map((pid) => {
                  const p = playerById(pid);
                  const vote = avalon.votes[pid];
                  return (
                    <div key={pid} className={`rounded-lg px-3 py-2 flex items-center gap-2 border ${
                      vote === "approve" ? "bg-[#3B82F6]/10 border-[#3B82F6]/30" : "bg-[#F59E0B]/10 border-[#F59E0B]/30"
                    }`}>
                      <span className="text-lg">{p?.emoji || "😎"}</span>
                      <span className="font-medium text-sm text-white flex-1">{p?.name}</span>
                      <span className={`text-xs font-bold ${vote === "approve" ? "text-[#3B82F6]" : "text-[#F59E0B]"}`}>
                        {vote === "approve" ? "👍 Approve" : "👎 Reject"}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center mb-4">
                <p className="text-sm text-[#A78BFA]">{votedCount} / {avalon.player_order.length} voted</p>
              </div>
            )}
          </div>
        </div>

        {/* Vote buttons */}
        {!myVoteSubmitted && !allVoted && (
          <div className="shrink-0 px-4 pb-4 pt-2 bg-[#0F0F23]">
            <div className="max-w-sm mx-auto grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => submitVote("approve")}
                disabled={submitting}
                className={`py-4 rounded-xl text-lg font-bold transition-colors duration-200 touch-manipulation ${
                  myVote === "approve"
                    ? "bg-[#3B82F6] text-white"
                    : "bg-[#3B82F6]/20 border-2 border-[#3B82F6] text-[#3B82F6] active:bg-[#3B82F6]/40"
                }`}
              >
                👍 Approve
              </button>
              <button
                type="button"
                onClick={() => submitVote("reject")}
                disabled={submitting}
                className={`py-4 rounded-xl text-lg font-bold transition-colors duration-200 touch-manipulation ${
                  myVote === "reject"
                    ? "bg-[#F59E0B] text-white"
                    : "bg-[#F59E0B]/20 border-2 border-[#F59E0B] text-[#F59E0B] active:bg-[#F59E0B]/40"
                }`}
              >
                👎 Reject
              </button>
            </div>
          </div>
        )}

        {myVoteSubmitted && !allVoted && (
          <div className="shrink-0 px-4 pb-4 pt-2 bg-[#0F0F23]">
            <div className="max-w-sm mx-auto bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl py-4 px-6">
              <p className="text-[#A78BFA] text-center text-sm animate-pulse-soft">Waiting for votes...</p>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════
  // PHASE: QUEST
  // ══════════════════════════════════════════
  if (avalon.phase === "quest") {
    const onTeam = avalon.team.includes(myId!);
    const myQuestSubmitted = avalon.quest_votes[myId!];
    const allVotedQuest = Object.keys(avalon.quest_votes).length >= avalon.team.length;
    const votedQuestCount = Object.keys(avalon.quest_votes).length;

    return (
      <div className="h-[100dvh] flex flex-col bg-[#0F0F23]">
        <RolePeek />
        {showGuide && <AvalonGuide onClose={() => setShowGuide(false)} />}
        <div className="flex-1 overflow-y-auto px-4 pt-5 pb-3">
          <div className="max-w-sm mx-auto">
            <QuestTracker />

            {/* Show approval vote results for this quest's team */}
            {avalon.vote_history.length > 0 && (() => {
              const lastVote = avalon.vote_history[avalon.vote_history.length - 1];
              if (!lastVote.approved) return null;
              const approveCount = Object.values(lastVote.votes).filter((v) => v === "approve").length;
              const rejectCount = Object.values(lastVote.votes).filter((v) => v === "reject").length;
              return (
                <div className="bg-[#3B82F6]/10 border border-[#3B82F6]/20 rounded-xl p-3 mb-3">
                  <p className="text-[10px] text-[#3B82F6] uppercase tracking-wide font-semibold mb-2 text-center">
                    Team Approved ({approveCount} Approve, {rejectCount} Reject)
                  </p>
                  <div className="space-y-1">
                    {avalon.player_order.map((pid) => {
                      const p = playerById(pid);
                      const vote = lastVote.votes[pid];
                      if (!vote) return null;
                      return (
                        <div key={pid} className={`rounded-lg px-3 py-1.5 flex items-center gap-2 border ${
                          vote === "approve" ? "bg-[#3B82F6]/10 border-[#3B82F6]/20" : "bg-[#F59E0B]/10 border-[#F59E0B]/20"
                        }`}>
                          <span>{p?.emoji || "😎"}</span>
                          <span className="text-sm text-white flex-1">{p?.name}</span>
                          <span className={`text-xs font-bold ${vote === "approve" ? "text-[#3B82F6]" : "text-[#F59E0B]"}`}>
                            {vote === "approve" ? "👍 Approve" : "👎 Reject"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <div className="text-center mb-4">
              <p className="text-[10px] text-[#A78BFA] uppercase tracking-wide font-semibold">Mission {avalon.quest_number}</p>
              <p className={`text-[10px] mt-1 font-semibold ${requiresTwoFails ? "text-[#F59E0B]" : "text-[#A78BFA]"}`}>
                {requiresTwoFails ? "⚠️ Needs 2 fails to sabotage this mission" : "1 fail is enough to sabotage this mission"}
              </p>
            </div>

            {/* Team on quest */}
            <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl p-3 mb-4">
              <p className="text-[10px] text-[#A78BFA] mb-2 font-semibold text-center">Mission Team</p>
              <div className="flex flex-wrap gap-2 justify-center">
                {avalon.team.map((pid) => {
                  const p = playerById(pid);
                  const hasVoted = !!avalon.quest_votes[pid];
                  return (
                    <div key={pid} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 border ${
                      hasVoted ? "bg-[#7C3AED]/20 border-[#7C3AED]/30" : "bg-[#1E1B4B] border-[#7C3AED]/15"
                    }`}>
                      <span className="text-lg">{p?.emoji || "😎"}</span>
                      <span className="text-sm text-white font-medium">{p?.name}</span>
                      {hasVoted && <span className="text-xs">✓</span>}
                    </div>
                  );
                })}
              </div>
            </div>

            {!onTeam && !allVotedQuest && (
              <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl py-4 px-6">
                <p className="text-[#A78BFA] text-center text-sm animate-pulse-soft">
                  Waiting for quest team... ({votedQuestCount}/{avalon.team.length})
                </p>
              </div>
            )}

            {allVotedQuest && (
              <div className="text-center">
                {(() => {
                  const failCount = Object.values(avalon.quest_votes).filter((v) => v === "fail").length;
                  const questFailed = requiresTwoFails ? failCount >= 2 : failCount >= 1;
                  return (
                    <div className={`rounded-2xl p-6 border-2 ${
                      questFailed ? "bg-[#EF4444]/10 border-[#EF4444]/30" : "bg-[#3B82F6]/10 border-[#3B82F6]/30"
                    }`}>
                      <p className="text-4xl mb-2">{questFailed ? "❌" : "✅"}</p>
                      <p className={`text-xl font-bold ${questFailed ? "text-[#EF4444]" : "text-[#3B82F6]"}`}>
                        Mission {questFailed ? "Sabotaged" : "Succeeded"}!
                      </p>
                      <div className="flex gap-4 justify-center mt-2">
                        <span className="text-sm text-[#3B82F6] font-bold">✅ {Object.values(avalon.quest_votes).filter((v) => v === "success").length} Success</span>
                        <span className="text-sm text-[#EF4444] font-bold">❌ {failCount} Fail</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        {/* Quest vote buttons (only for team members who haven't voted) */}
        {onTeam && !myQuestSubmitted && !allVotedQuest && (
          <div className="shrink-0 px-4 pb-4 pt-2 bg-[#0F0F23]">
            <div className="max-w-sm mx-auto">
              <p className="text-xs text-[#A78BFA] text-center mb-2">Play your mission card</p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => submitQuestVote("success")}
                  disabled={submitting}
                  className="py-4 rounded-xl text-lg font-bold bg-[#3B82F6]/20 border-2 border-[#3B82F6] text-[#3B82F6] active:bg-[#3B82F6]/40 touch-manipulation"
                >
                  ✅ Success
                </button>
                {!isGoodRole(myRole!) && (
                  <button
                    type="button"
                    onClick={() => submitQuestVote("fail")}
                    disabled={submitting}
                    className="py-4 rounded-xl text-lg font-bold bg-[#F43F5E]/20 border-2 border-[#F43F5E] text-[#F43F5E] active:bg-[#F43F5E]/40 touch-manipulation"
                  >
                    ❌ Fail
                  </button>
                )}
              </div>
              {isGoodRole(myRole!) && (
                <p className="text-[10px] text-[#3B82F6] text-center mt-2">Agents must play Success</p>
              )}
            </div>
          </div>
        )}

        {onTeam && myQuestSubmitted && !allVotedQuest && (
          <div className="shrink-0 px-4 pb-4 pt-2 bg-[#0F0F23]">
            <div className="max-w-sm mx-auto bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl py-4 px-6">
              <p className="text-[#A78BFA] text-center text-sm animate-pulse-soft">Card played. Waiting for others...</p>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════
  // PHASE: ASSASSINATION
  // ══════════════════════════════════════════
  if (avalon.phase === "assassination") {
    const isAssassin = myRole === "assassin";
    const goodPlayers = avalon.player_order.filter((pid) => {
      const p = players.find((pl) => pl.id === pid);
      return p && isGoodRole(p.avalon_role as AvalonRole);
    });

    return (
      <div className="h-[100dvh] flex flex-col bg-[#0F0F23]">
        <RolePeek />
        {showGuide && <AvalonGuide onClose={() => setShowGuide(false)} />}
        <div className="flex-1 overflow-y-auto px-4 pt-5 pb-3">
          <div className="max-w-sm mx-auto">
            <QuestTracker />

            <div className="text-center mb-4">
              <p className="text-3xl mb-2">🎯</p>
              <p className="text-xl font-bold text-[#EF4444]">Final Identification</p>
              <p className="text-sm text-[#A78BFA] mt-1">
                {isAssassin
                  ? "Agents won 3 missions. Pick who you think is the Detective!"
                  : "The Godfather is choosing their target..."}
              </p>
            </div>

            {isAssassin ? (
              <div className="space-y-1.5">
                {goodPlayers.map((pid) => {
                  const p = playerById(pid);
                  if (!p) return null;
                  const selected = assassinTarget === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setAssassinTarget(pid)}
                      className={`w-full rounded-xl px-4 py-3 flex items-center gap-3 border-2 transition-all duration-200 touch-manipulation ${
                        selected
                          ? "bg-[#F43F5E]/20 border-[#F43F5E]"
                          : "bg-[#1E1B4B] border-[#1E1B4B] active:bg-[#312E81]"
                      }`}
                    >
                      <span className="text-xl">{p.emoji || "😎"}</span>
                      <span className="font-medium text-sm text-white flex-1 text-left">{p.name}</span>
                      {selected && <span className="text-[#EF4444] text-lg">🎯</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="bg-[#1E1B4B] border border-[#7C3AED]/15 rounded-xl py-6 px-6">
                <p className="text-[#A78BFA] text-center text-sm animate-pulse-soft">
                  The Godfather is deciding...
                </p>
              </div>
            )}
          </div>
        </div>

        {isAssassin && (
          <div className="shrink-0 px-4 pb-4 pt-2 bg-[#0F0F23]">
            <div className="max-w-sm mx-auto">
              <button
                type="button"
                onClick={submitAssassination}
                disabled={!assassinTarget || submitting}
                className="w-full bg-[#EF4444] active:bg-[#DC2626] disabled:opacity-50 text-white font-bold py-4 rounded-xl text-lg touch-manipulation"
              >
                {submitting ? "..." : "Expose the Detective"}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════
  // PHASE: GAME OVER
  // ══════════════════════════════════════════
  if (avalon.phase === "game_over") {
    const isGoodWinner = avalon.winner === "good";
    const revealedRoles = avalon.revealed_roles || {};

    return (
      <div className="min-h-[100dvh] flex flex-col items-center px-5 pt-6 pb-8">
        <QuestTracker />

        <div className={`rounded-2xl p-6 w-full max-w-sm text-center border-2 mb-4 ${
          isGoodWinner ? "bg-[#3B82F6]/10 border-[#3B82F6]/30" : "bg-[#EF4444]/10 border-[#EF4444]/30"
        }`}>
          <p className="text-4xl mb-2">{isGoodWinner ? "🔵" : "🔴"}</p>
          <p className={`text-2xl font-bold ${isGoodWinner ? "text-[#3B82F6]" : "text-[#EF4444]"}`}>
            {isGoodWinner ? "Agents Win!" : "Moles Win!"}
          </p>
          <p className="text-sm text-[#A78BFA] mt-1">{avalon.win_reason}</p>
          {avalon.assassination_target && (
            <p className="text-xs text-[#A78BFA] mt-2">
              🎯 Godfather targeted: {playerById(avalon.assassination_target)?.name}
              {revealedRoles[avalon.assassination_target] === "merlin" ? " (was the Detective!)" : " (not the Detective)"}
            </p>
          )}
        </div>

        {/* Revealed roles */}
        <div className="w-full max-w-sm mb-6">
          <p className="text-[10px] text-[#A78BFA] uppercase tracking-wide font-semibold mb-2">All Identities Revealed</p>
          <div className="space-y-1.5">
            {avalon.player_order.map((pid) => {
              const p = playerById(pid);
              const role = revealedRoles[pid];
              if (!p || !role) return null;
              const good = isGoodRole(role);
              return (
                <div key={pid} className={`rounded-xl px-3 py-2.5 flex items-center gap-2.5 border ${
                  good ? "bg-[#3B82F6]/10 border-[#3B82F6]/30" : "bg-[#EF4444]/10 border-[#EF4444]/30"
                }`}>
                  <span className="text-xl">{p.emoji || "😎"}</span>
                  <div className="flex-1">
                    <p className="font-medium text-sm text-white">{p.name}</p>
                    <p className={`text-xs ${good ? "text-[#3B82F6]" : "text-[#EF4444]"}`}>
                      {getRoleEmoji(role)} {getRoleLabel(role)}
                    </p>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    good ? "bg-[#3B82F6]/20 text-[#3B82F6]" : "bg-[#EF4444]/20 text-[#EF4444]"
                  }`}>
                    {good ? "Agents" : "Moles"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="w-full max-w-sm space-y-2">
          {isHost ? (
            <>
              <button type="button" onClick={handleBackToLobby} disabled={submitting}
                className="w-full bg-[#7C3AED] active:bg-[#6D28D9] disabled:opacity-50 text-white font-bold py-4 rounded-xl text-lg touch-manipulation">
                {submitting ? "..." : "Play Again"}
              </button>
              <button type="button" onClick={() => router.push(`/lobby/${code}`)}
                className="w-full text-[#A78BFA] active:text-white text-sm py-3 touch-manipulation">
                Back to Lobby
              </button>
            </>
          ) : (
            <button type="button" onClick={() => router.push(`/lobby/${code}`)}
              className="w-full bg-[#7C3AED] active:bg-[#6D28D9] text-white font-bold py-4 rounded-xl text-lg touch-manipulation">
              Back to Lobby
            </button>
          )}
        </div>
      </div>
    );
  }

  // Fallback
  return <div className="min-h-screen flex items-center justify-center"><div className="text-4xl">🕵️</div></div>;
}
