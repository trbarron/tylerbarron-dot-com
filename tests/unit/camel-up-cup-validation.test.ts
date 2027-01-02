import { describe, expect, it } from 'vitest';
import { Author, BotName } from '~/contracts/camel-up-cup';
import { validateBotCode } from '~/features/camel-up-cup/server/validation.server';

const GOOD_BOT = `
from playerinterface import PlayerInterface
import random, math
from collections import defaultdict

class MyCamel(PlayerInterface):
    def move(player, g):
        odds = defaultdict(float)
        if random.random() < math.pi / 10:
            return [2, g.camel_colors[0]]
        return [0]
`;

describe('BotName', () => {
  it('accepts typical names', () => {
    expect(BotName.safeParse('MyCamel_2').success).toBe(true);
    expect(BotName.safeParse('bot').success).toBe(true);
    expect(BotName.safeParse('tb-FabelFelix').success).toBe(true);
  });

  it('rejects bad names', () => {
    expect(BotName.safeParse('ab').success).toBe(false);
    expect(BotName.safeParse('1Camel').success).toBe(false);
    expect(BotName.safeParse('has space').success).toBe(false);
    expect(BotName.safeParse('x'.repeat(25)).success).toBe(false);
    expect(BotName.safeParse(undefined).success).toBe(false);
  });
});

describe('Author', () => {
  it('accepts a normal name and rejects empty/oversized', () => {
    expect(Author.safeParse('Tyler').success).toBe(true);
    expect(Author.safeParse('   ').success).toBe(false);
    expect(Author.safeParse('x'.repeat(41)).success).toBe(false);
  });
});

describe('validateBotCode', () => {
  it('accepts a legitimate bot', () => {
    expect(validateBotCode(GOOD_BOT)).toEqual([]);
  });

  it('rejects banned imports', () => {
    expect(validateBotCode('import os\nclass B:\n    def move(p, g):\n        return [0]').join(' ')).toContain("'os'");
    expect(
      validateBotCode('from subprocess import run\nclass B:\n    def move(p, g):\n        return [0]').join(' '),
    ).toContain("'subprocess'");
  });

  it('rejects comma imports mixing allowed and banned', () => {
    const errors = validateBotCode('import math, socket\nclass B:\n    def move(p, g):\n        return [0]');
    expect(errors.join(' ')).toContain("'socket'");
  });

  it('rejects dangerous calls and dunder access', () => {
    expect(validateBotCode("class B:\n    def move(p, g):\n        return eval('[0]')").length).toBeGreaterThan(0);
    expect(validateBotCode('class B:\n    def move(p, g):\n        return p.__class__').length).toBeGreaterThan(0);
  });

  it('requires a class with a move method', () => {
    expect(validateBotCode('def move(p, g):\n    return [0]').length).toBeGreaterThan(0);
    expect(validateBotCode('class B:\n    pass').length).toBeGreaterThan(0);
  });

  it('rejects empty and oversized files', () => {
    expect(validateBotCode('')).toHaveLength(1);
    expect(validateBotCode('#' + 'x'.repeat(70 * 1024)).join(' ')).toContain('too large');
  });
});
