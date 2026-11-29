import { describe, expect, it } from 'vitest';
import { rrulestr } from 'rrule';
import { escapeText, foldLine, rruleFor, toICS } from '../src/domain/ics';
import { chargeDatesBetween } from '../src/domain/recurrence';
import type { Period } from '../src/domain/model';
import { sub } from './fixtures';

const alerts = { trialDays: 3, renewalDays: 14 };
const today = '2026-11-29';

/** Développe une RRULE avec une bibliothèque indépendante, en dates "AAAA-MM-JJ". */
function expand(dtstart: string, rule: string, until: string): string[] {
  const [y, m, d] = dtstart.split('-').map(Number) as [number, number, number];
  const r = rrulestr(`DTSTART:${dtstart.replace(/-/g, '')}T000000Z\nRRULE:${rule}`);
  const [uy, um, ud] = until.split('-').map(Number) as [number, number, number];
  return r
    .between(new Date(Date.UTC(y, m - 1, d)), new Date(Date.UTC(uy, um - 1, ud, 23)), true)
    .map((x) => x.toISOString().slice(0, 10));
}

describe('RRULE équivalente à notre calendrier', () => {
  const cases: [string, Period][] = [];
  for (const day of ['01', '15', '28', '29', '30', '31']) {
    cases.push([`2026-01-${day}`, { unit: 'month', every: 1 }]);
    cases.push([`2026-01-${day}`, { unit: 'month', every: 3 }]);
  }
  cases.push(['2028-02-29', { unit: 'year', every: 1 }]);
  cases.push(['2026-08-31', { unit: 'year', every: 1 }]);
  cases.push(['2026-11-30', { unit: 'year', every: 2 }]);
  cases.push(['2026-11-02', { unit: 'week', every: 1 }]);
  cases.push(['2026-11-02', { unit: 'week', every: 2 }]);
  cases.push(['2026-03-31', { unit: 'month', every: 12 }]);

  it.each(cases)('référence %s, %o', (anchor, period) => {
    const s = sub({ anchorDate: anchor, period });
    const ours = chargeDatesBetween(s, today, '2032-12-31');
    const theirs = expand(ours[0]!, rruleFor(period, anchor), '2032-12-31');
    expect(theirs).toEqual(ours);
  });
});

describe('format iCalendar', () => {
  it('échappe les caractères spéciaux', () => {
    expect(escapeText('a, b; c\\d\nligne')).toBe('a\\, b\\; c\\\\d\\nligne');
  });

  it('coupe à 75 octets sans casser les accents', () => {
    const long = 'DESCRIPTION:' + 'é'.repeat(80);
    const folded = foldLine(long);
    const enc = new TextEncoder();
    for (const l of folded.split('\r\n')) expect(enc.encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(long);
  });

  it('un événement récurrent par abonnement actif, rien pour les arrêtés', () => {
    const ics = toICS(
      [
        sub({ id: 'a', name: 'Netflix', priceCents: 1349, anchorDate: '2026-01-31', paymentLabel: 'CB perso' }),
        sub({ id: 'b', status: 'paused', pausedAt: '2026-10-01' }),
        sub({ id: 'c', status: 'cancelled', cancelledAt: '2026-10-01' }),
      ],
      { today, alerts, now: new Date('2026-11-29T10:00:00Z') },
    );
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('UID:a@abonnements');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261130');
    expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    expect(ics).toMatch(/SUMMARY:Netflix · 13\\,49\s€/);
    expect(ics).not.toContain('BEGIN:VALARM'); // pas d'alarme pour un mensuel
  });

  it('annuel : alarme 14 jours avant à 9 h ; essai : événement dédié avec alarme', () => {
    const ics = toICS(
      [
        sub({ id: 'y', name: 'Prime', period: { unit: 'year', every: 1 }, anchorDate: '2025-12-08' }),
        sub({ id: 't', name: 'Disney+', anchorDate: '2026-12-01', trialEndDate: '2026-12-01' }),
      ],
      { today, alerts },
    );
    expect(ics).toContain('RRULE:FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=8');
    expect(ics).toContain('TRIGGER:-P13DT15H');
    expect(ics).toContain('UID:t-essai@abonnements');
    expect(ics).toContain('TRIGGER:-P2DT15H');
  });
});
