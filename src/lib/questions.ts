import { Question, Difficulty } from "./types";

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffleArray<T>(arr: T[]): T[] {
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function generateWrongAnswers(correct: number): number[] {
  const wrongs = new Set<number>();
  const offset = Math.max(Math.abs(correct), 3);
  while (wrongs.size < 3) {
    const wrong = correct + randomInt(-offset, offset);
    if (wrong !== correct) {
      wrongs.add(wrong);
    }
  }
  return Array.from(wrongs);
}

const DIFFICULTY_RANGES = {
  easy: {
    add: { min: 1, max: 10 },
    sub: { min: 5, max: 20 },
    mul: { min: 1, max: 5 },
    div: { min: 1, max: 5 },
  },
  medium: {
    add: { min: 2, max: 50 },
    sub: { min: 10, max: 99 },
    mul: { min: 2, max: 12 },
    div: { min: 2, max: 12 },
  },
  hard: {
    add: { min: 50, max: 500 },
    sub: { min: 100, max: 999 },
    mul: { min: 5, max: 25 },
    div: { min: 3, max: 20 },
  },
};

function generateQuestion(id: number, difficulty: Difficulty): Question {
  const ranges = DIFFICULTY_RANGES[difficulty];
  const op = randomInt(0, 3);
  let a: number, b: number, answer: number, text: string;

  switch (op) {
    case 0: // addition
      a = randomInt(ranges.add.min, ranges.add.max);
      b = randomInt(ranges.add.min, ranges.add.max);
      answer = a + b;
      text = `${a} + ${b}`;
      break;
    case 1: // subtraction
      a = randomInt(ranges.sub.min, ranges.sub.max);
      b = randomInt(Math.max(1, ranges.sub.min - 5), a);
      answer = a - b;
      text = `${a} − ${b}`;
      break;
    case 2: // multiplication
      a = randomInt(ranges.mul.min, ranges.mul.max);
      b = randomInt(ranges.mul.min, ranges.mul.max);
      answer = a * b;
      text = `${a} × ${b}`;
      break;
    default: // division (no remainders)
      b = randomInt(ranges.div.min, ranges.div.max);
      answer = randomInt(ranges.div.min, ranges.div.max);
      a = b * answer;
      text = `${a} ÷ ${b}`;
      break;
  }

  const wrongs = generateWrongAnswers(answer);
  const options = shuffleArray([answer, ...wrongs]);

  return { id, text, options, answer };
}

export function generateQuestions(
  count: number,
  difficulty: Difficulty = "medium"
): Question[] {
  return Array.from({ length: count }, (_, i) =>
    generateQuestion(i, difficulty)
  );
}
