import { describe, expect, it } from 'vitest';
import { centsToInput, divRound, formatEuros, parseEuros } from '../src/domain/money';

describe('saisie des prix', () => {
  it.each([
    ['9,99', 999],
    ['9.99', 999],
    ['12', 1200],
    ['12,5', 1250],
    ['0', 0],
    [' 1 299,50 € ', 129950],
    ['1 299,50', 129950], // espace fine insécable (format fr-FR)
    ['1.299,50', 129950],
    ['1,299.50', 129950],
    ['5 EUR', 500],
  ])('« %s » → %i centimes', (input, expected) => {
    expect(parseEuros(input)).toBe(expected);
  });

  it.each(['', 'abc', '-5', '9,999', '1,2,3', '9.99.9', '10000000,01'])('refuse « %s »', (input) => {
    expect(parseEuros(input)).toBeNull();
  });

  it('évite les erreurs de virgule flottante (0,1 + 0,2)', () => {
    expect(parseEuros('0,10')! + parseEuros('0,20')!).toBe(30);
    expect(parseEuros('19,99')).toBe(1999); // 19.99 * 100 = 1998.9999… en flottant
  });
});

describe('arrondi entier', () => {
  it('arrondit au plus proche', () => {
    expect(divRound(10, 3)).toBe(3);
    expect(divRound(11, 3)).toBe(4);
    expect(divRound(5, 2)).toBe(3); // 2,5 → 3
    expect(divRound(-5, 2)).toBe(-3);
    expect(divRound(0, 7)).toBe(0);
  });
  it('refuse les non-entiers et la division par zéro', () => {
    expect(() => divRound(1.5, 2)).toThrow();
    expect(() => divRound(1, 0)).toThrow();
  });
});

describe('affichage', () => {
  const clean = (s: string) => s.replace(/[  ]/g, ' ');
  it('formate en euros à la française', () => {
    expect(clean(formatEuros(1299))).toBe('12,99 €');
    expect(clean(formatEuros(129950))).toBe('1 299,50 €');
    expect(clean(formatEuros(1200, { compact: true }))).toBe('12 €');
    expect(clean(formatEuros(1250, { compact: true }))).toBe('12,50 €');
  });
  it('valeur de formulaire', () => {
    expect(centsToInput(999)).toBe('9,99');
    expect(centsToInput(5)).toBe('0,05');
    expect(centsToInput(1200)).toBe('12,00');
  });
});
