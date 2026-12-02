import { describe, expect, it } from 'vitest';
import { weekKey } from './backup';

describe('pasta do backup semanal', () => {
  it('é o domingo da semana, pelo horário de Brasília', () => {
    expect(weekKey(new Date('2026-11-30T15:00:00Z'))).toBe('2026-11-29'); // segunda
    expect(weekKey(new Date('2026-11-29T12:00:00Z'))).toBe('2026-11-29'); // domingo
    expect(weekKey(new Date('2026-11-29T02:00:00Z'))).toBe('2026-11-22'); // ainda sábado em Brasília
  });
});
