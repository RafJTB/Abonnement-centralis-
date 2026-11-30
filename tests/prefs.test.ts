import { describe, expect, it } from 'vitest';
import { firstNameFromGoogle, getFirstName, setFirstName } from '../src/hooks/usePrefs';

describe('prénom tiré du compte Google', () => {
  it('prend le premier mot du nom, avec une majuscule', () => {
    setFirstName('');
    expect(firstNameFromGoogle('rafael Jeantin')).toBe(true);
    expect(getFirstName()).toBe('Rafael');
  });

  it('n’écrase jamais un prénom déjà saisi', () => {
    setFirstName('Raf');
    expect(firstNameFromGoogle('Rafael Jeantin')).toBe(false);
    expect(getFirstName()).toBe('Raf');
  });

  it('ignore un nom vide ou une adresse e-mail', () => {
    setFirstName('');
    expect(firstNameFromGoogle(null)).toBe(false);
    expect(firstNameFromGoogle('  ')).toBe(false);
    expect(firstNameFromGoogle('moi@gmail.com')).toBe(false);
    expect(getFirstName()).toBe('');
  });

  it('garde les prénoms composés', () => {
    setFirstName('');
    firstNameFromGoogle('Jean-Pierre Martin');
    expect(getFirstName()).toBe('Jean-Pierre');
  });
});
