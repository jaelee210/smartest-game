// Bot player helpers — used by lobby (creation) and game pages (simulation)

export const BOT_FIRST_NAMES = [
  "Alex", "Sam", "Max", "Jordan", "Casey",
  "Morgan", "Riley", "Taylor", "Quinn", "Avery",
  "Blake", "Charlie", "Drew", "Emery", "Finley",
];

export const BOT_EMOJIS = ["🤖", "👾", "🦾", "🧠", "⚡", "🎲", "🔮", "🚀", "🎯", "💫"];

/** Returns a unique "Bot <Name>" not already in existingNames */
export function randomBotName(existingNames: string[]): string {
  const available = BOT_FIRST_NAMES.filter((n) => !existingNames.includes(`Bot ${n}`));
  if (available.length === 0) {
    let i = 1;
    while (existingNames.includes(`Bot ${i}`)) i++;
    return `Bot ${i}`;
  }
  return `Bot ${available[Math.floor(Math.random() * available.length)]}`;
}

export function randomBotEmoji(): string {
  return BOT_EMOJIS[Math.floor(Math.random() * BOT_EMOJIS.length)];
}

/** Random delay in ms between min and max */
export function randMs(minMs: number, maxMs: number): number {
  return minMs + Math.random() * (maxMs - minMs);
}

/** Minimum player counts per game type */
export const BOT_MIN_PLAYERS: Record<string, number> = {
  math: 2,
  wits: 2,
  avalon: 5,
  oddoneout: 4,
};
