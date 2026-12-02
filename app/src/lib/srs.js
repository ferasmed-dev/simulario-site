// Spaced repetition for «Repasar»: a compact SM-2 variant. A card is one question or flashcard the student saw.
// grade: 0 = otra vez, 1 = difícil, 2 = bien, 3 = fácil.

const DAY = 86400000;

export function newCard(fields) {
  return { ease: 2.5, interval: 0, reps: 0, lapses: 0, due: new Date().toISOString(), ...fields };
}

export function review(card, grade, at = Date.now()) {
  const c = { ...card };
  if (grade === 0) {
    c.lapses += 1; c.reps = 0; c.interval = 0;
    c.ease = Math.max(1.3, c.ease - 0.2);
    c.due = new Date(at + 10 * 60000).toISOString(); // again in 10 min
  } else {
    c.reps += 1;
    if (c.reps === 1) c.interval = grade === 3 ? 3 : 1;
    else if (c.reps === 2) c.interval = grade === 1 ? 3 : 6;
    else c.interval = Math.round(c.interval * (grade === 1 ? 1.2 : grade === 3 ? c.ease * 1.3 : c.ease));
    c.ease = Math.max(1.3, c.ease + (grade === 1 ? -0.15 : grade === 3 ? 0.15 : 0));
    c.due = new Date(at + c.interval * DAY).toISOString();
  }
  c.lastReview = new Date(at).toISOString();
  c.lastGrade = grade;
  return c;
}

export const isDue = (c, at = Date.now()) => new Date(c.due).getTime() <= at;

/** Mastery 0–1 of a set of cards: share reviewed at least twice without a lapse in the last review. */
export function mastery(cards) {
  if (!cards.length) return 0;
  const s = cards.reduce((a, c) => a + Math.min(1, (c.reps || 0) / 3), 0);
  return s / cards.length;
}
