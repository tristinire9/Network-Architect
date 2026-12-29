import { describe, expect, it } from 'vitest';
import { CODEX, OBJECTIVES, QUIZ, SITES, SOLUTIONS, TIPS, getSite } from '../../src/content/index.js';

const count = (a) => a.reduce((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});

describe('codex', () => {
  it('covers all 25 objectives with real entries', () => {
    expect(Object.keys(OBJECTIVES)).toHaveLength(25);
    Object.entries(OBJECTIVES).forEach(([k, o]) => { expect(o.domain).toBe(Number(k[0])); expect(CODEX.some((c) => c.objective === k), k).toBe(true); });
    expect(new Set(CODEX.map((c) => c.id)).size).toBe(CODEX.length);
    CODEX.forEach((c) => { expect(c.body.length, c.id).toBeGreaterThanOrEqual(2); expect(['played', 'taught']).toContain(c.coverage); expect(c.domain).toBe(OBJECTIVES[c.objective].domain); });
  });
});

describe('quiz', () => {
  it('has at least 60 questions and 2 for each objective', () => {
    expect(QUIZ.length).toBeGreaterThanOrEqual(60);
    const n = count(QUIZ.map((q) => q.objective));
    Object.keys(OBJECTIVES).forEach((k) => expect(n[k] ?? 0, k).toBeGreaterThanOrEqual(2));
    expect(new Set(QUIZ.map((q) => q.id)).size).toBe(QUIZ.length);
    QUIZ.forEach((q) => { expect(q.options).toHaveLength(4); expect(new Set(q.options).size, q.id).toBe(4); expect(q.options[q.answer]).toBeTruthy(); expect(q.explain).toBeTruthy(); });
  });
  it('does not give the answer away by position or length', () => {
    Object.values(count(QUIZ.map((q) => q.answer))).forEach((n) => expect(Math.abs(n - QUIZ.length / 4)).toBeLessThanOrEqual(3));
    const longest = QUIZ.filter((q) => q.options.every((o, i) => i === q.answer || o.length < q.options[q.answer].length)).map((q) => q.id);
    expect(longest.length / QUIZ.length, longest.join()).toBeLessThan(0.28);
  });
  it('gives every site three debrief questions that exist', () => {
    SITES.filter((s) => !s.hub).forEach((s) => { expect(s.quizIds).toHaveLength(3); s.quizIds.forEach((id) => expect(QUIZ.map((q) => q.id)).toContain(id)); });
  });
});

it('has tips, solutions and valid objective numbers', () => {
  TIPS.forEach((t) => expect(OBJECTIVES).toHaveProperty([t.objective]));
  SITES.forEach((s) => [...s.objectives, ...s.requirements.flatMap((r) => r.objectives)].forEach((o) => expect(OBJECTIVES).toHaveProperty([o])));
  SITES.filter((s) => !s.hub).forEach((s) => expect(SOLUTIONS[s.id].siteId).toBe(s.id));
  expect(getSite('nope')).toBeNull();
});
