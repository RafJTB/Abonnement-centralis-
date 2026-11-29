/**
 * Validation légère, sans dépendance (remplace Zod : −25 % de code envoyé).
 * Même forme d'API que Zod pour les appels : parse() lève une erreur,
 * safeParse() renvoie { success, data | error.issues }.
 * Les clés inconnues sont ignorées et les champs facultatifs vides supprimés.
 */

export interface Issue {
  path: string[];
  message: string;
}

export type SafeResult<T> = { success: true; data: T } | { success: false; error: { issues: Issue[] } };

export interface Schema<T> {
  parse(input: unknown): T;
  safeParse(input: unknown): SafeResult<T>;
}

export class ValidationError extends Error {
  constructor(public issues: Issue[]) {
    super(issues.map((i) => `${i.path.join('.') || 'valeur'} : ${i.message}`).join(' ; '));
    this.name = 'ValidationError';
  }
}

/** Un champ : renvoie la valeur nettoyée, ou un message d'erreur. */
export type Field = (value: unknown) => { value: unknown } | { error: string };

const ok = (value: unknown) => ({ value });
const fail = (error: string) => ({ error });

export const f = {
  string({ min = 0, max = Infinity, trim = false, message }: { min?: number; max?: number; trim?: boolean; message?: string } = {}): Field {
    return (v) => {
      if (typeof v !== 'string') return fail('Texte attendu');
      const s = trim ? v.trim() : v;
      if (s.length < min) return fail(message ?? (min === 1 ? 'Champ obligatoire' : `${min} caractères minimum`));
      if (s.length > max) return fail(`${max} caractères maximum`);
      return ok(s);
    };
  },
  int({ min = -Infinity, max = Infinity }: { min?: number; max?: number } = {}): Field {
    return (v) => {
      if (typeof v !== 'number' || !Number.isInteger(v)) return fail('Nombre entier attendu');
      if (v < min) return fail(`Doit être au moins ${min}`);
      if (v > max) return fail(`Doit être au plus ${max}`);
      return ok(v);
    };
  },
  oneOf<T extends string>(values: readonly T[]): Field {
    return (v) => (typeof v === 'string' && (values as readonly string[]).includes(v) ? ok(v) : fail(`Valeur inattendue (${values.join(', ')})`));
  },
  /** Ajoute une règle à un champ existant. */
  refine(field: Field, test: (v: unknown) => boolean, message: string): Field {
    return (v) => {
      const r = field(v);
      if ('error' in r) return r;
      return test(r.value) ? r : fail(message);
    };
  },
  /** Facultatif : undefined accepté ; avec `emptyToUndefined`, une chaîne vide aussi. */
  optional(field: Field, { emptyToUndefined = false } = {}): Field {
    return (v) => {
      if (v === undefined) return ok(undefined);
      const r = field(v);
      if ('error' in r) return r;
      if (emptyToUndefined && r.value === '') return ok(undefined);
      return r;
    };
  },
  object(shape: Record<string, Field>): Field {
    return (v) => {
      const r = runObject(shape, v, []);
      return r.issues.length ? fail(r.issues[0]!.message) : ok(r.value);
    };
  },
};

function runObject(shape: Record<string, Field>, input: unknown, path: string[]): { value: Record<string, unknown>; issues: Issue[] } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { value: {}, issues: [{ path, message: 'Objet attendu' }] };
  }
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const issues: Issue[] = [];
  for (const [key, field] of Object.entries(shape)) {
    const r = field(src[key]);
    if ('error' in r) issues.push({ path: [...path, key], message: r.error });
    else if (r.value !== undefined) out[key] = r.value;
  }
  return { value: out, issues };
}

export function objectSchema<T>(shape: Record<string, Field>): Schema<T> {
  const safeParse = (input: unknown): SafeResult<T> => {
    const r = runObject(shape, input, []);
    return r.issues.length ? { success: false, error: { issues: r.issues } } : { success: true, data: r.value as T };
  };
  return {
    safeParse,
    parse(input) {
      const r = safeParse(input);
      if (!r.success) throw new ValidationError(r.error.issues);
      return r.data;
    },
  };
}
