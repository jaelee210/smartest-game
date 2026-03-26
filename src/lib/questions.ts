import { Question } from "./types";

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

function generateQuestion(id: number): Question {
  const op = randomInt(0, 3);
  let a: number, b: number, answer: number, text: string;

  switch (op) {
    case 0: // addition
      a = randomInt(2, 50);
      b = randomInt(2, 50);
      answer = a + b;
      text = `${a} + ${b}`;
      break;
    case 1: // subtraction
      a = randomInt(10, 99);
      b = randomInt(2, a);
      answer = a - b;
      text = `${a} - ${b}`;
      break;
    case 2: // multiplication
      a = randomInt(2, 12);
      b = randomInt(2, 12);
      answer = a * b;
      text = `${a} × ${b}`;
      break;
    default: // division (no remainders)
      b = randomInt(2, 12);
      answer = randomInt(2, 12);
      a = b * answer;
      text = `${a} ÷ ${b}`;
      break;
  }

  const wrongs = generateWrongAnswers(answer);
  const options = shuffleArray([answer, ...wrongs]);

  return { id, text, options, answer };
}

export function generateQuestions(count: number): Question[] {
  return Array.from({ length: count }, (_, i) => generateQuestion(i));
}
