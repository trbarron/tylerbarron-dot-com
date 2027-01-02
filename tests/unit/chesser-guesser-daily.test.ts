import { describe, it, expect } from 'vitest';
import { calculatePuzzleScore } from '~/features/chesser-guesser/lib/daily';

describe('Chesser Guesser daily scoring', () => {
  describe('calculatePuzzleScore', () => {
    it('should return 0 for perfect guess', () => {
      expect(calculatePuzzleScore(100, 100)).toBe(0);
      expect(calculatePuzzleScore(-100, -100)).toBe(0);
      expect(calculatePuzzleScore(0, 0)).toBe(0);
    });

    it('should return absolute distance for positive evals', () => {
      expect(calculatePuzzleScore(100, 120)).toBe(20);
      expect(calculatePuzzleScore(120, 100)).toBe(20);
      expect(calculatePuzzleScore(50, 150)).toBe(100);
    });

    it('should return absolute distance for negative evals', () => {
      expect(calculatePuzzleScore(-100, -120)).toBe(20);
      expect(calculatePuzzleScore(-120, -100)).toBe(20);
      expect(calculatePuzzleScore(-50, -150)).toBe(100);
    });

    it('should return absolute distance when crossing zero', () => {
      expect(calculatePuzzleScore(100, -100)).toBe(200);
      expect(calculatePuzzleScore(-100, 100)).toBe(200);
      expect(calculatePuzzleScore(50, -50)).toBe(100);
    });

    it('should handle zero evaluations', () => {
      expect(calculatePuzzleScore(0, 0)).toBe(0);
      expect(calculatePuzzleScore(10, 0)).toBe(10);
      expect(calculatePuzzleScore(-10, 0)).toBe(10);
      expect(calculatePuzzleScore(0, 50)).toBe(50);
    });

    it('should handle extreme evaluations', () => {
      expect(calculatePuzzleScore(400, 400)).toBe(0);
      expect(calculatePuzzleScore(-400, -400)).toBe(0);
      expect(calculatePuzzleScore(400, 350)).toBe(50);
      expect(calculatePuzzleScore(-400, -350)).toBe(50);
    });

    it('should return integer scores', () => {
      const scores = [
        calculatePuzzleScore(100, 110),
        calculatePuzzleScore(100, 123),
        calculatePuzzleScore(200, 234),
        calculatePuzzleScore(-50, -75),
      ];

      scores.forEach((score) => {
        expect(Number.isInteger(score)).toBe(true);
      });
    });

    it('should be symmetric (distance is same regardless of order)', () => {
      expect(calculatePuzzleScore(100, 150)).toBe(calculatePuzzleScore(150, 100));
      expect(calculatePuzzleScore(-100, -50)).toBe(calculatePuzzleScore(-50, -100));
      expect(calculatePuzzleScore(0, 100)).toBe(calculatePuzzleScore(100, 0));
    });

    it('should increase score with larger differences', () => {
      const score1 = calculatePuzzleScore(100, 101);
      const score2 = calculatePuzzleScore(100, 150);
      const score3 = calculatePuzzleScore(100, 300);

      expect(score1).toBeLessThan(score2);
      expect(score2).toBeLessThan(score3);
    });
  });

  describe('Realistic Scoring Scenarios', () => {
    it('should give low score for nearly perfect guess', () => {
      const score = calculatePuzzleScore(100, 105);
      expect(score).toBeLessThan(10);
    });

    it('should give medium score for moderate accuracy', () => {
      const score = calculatePuzzleScore(100, 150);
      expect(score).toBeGreaterThan(40);
      expect(score).toBeLessThan(60);
    });

    it('should give high score for poor accuracy', () => {
      const score = calculatePuzzleScore(100, 300);
      expect(score).toBeGreaterThan(150);
    });

    it('should handle realistic game scenarios', () => {
      const scenarios = [
        { guess: 85, actual: 100, expected: 15 },
        { guess: 150, actual: 200, expected: 50 },
        { guess: 100, actual: 250, expected: 150 },
        { guess: 50, actual: 350, expected: 300 },
      ];

      scenarios.forEach(({ guess, actual, expected }) => {
        const score = calculatePuzzleScore(guess, actual);
        expect(score).toBe(expected);
      });
    });
  });
});
