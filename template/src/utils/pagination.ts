import { HttpError } from './http-error';

/** Paginação por page/limit (offset).
 * - page: inteiro >= 1 (padrão 1).
 * - limit: inteiro >= 1 (padrão 10) e máximo 50 (valores acima são limitados a 50).
 * - Ordenação estável: createdAt desc + _id desc (o _id desempata documentos com o mesmo createdAt).
 *
 * Paginação por cursor (ex.: `?after=<_id>` com `{ _id: { $lt: after } }`) é preferível para
 * coleções grandes ou com muitas inserções concorrentes: evita o custo crescente do skip e
 * não "pula"/duplica itens quando documentos são inseridos entre as páginas.
 */
export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;
export const STABLE_SORT = { createdAt: -1, _id: -1 } as const;

function parsePositiveInt(value: unknown, name: string, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new HttpError(400, `${name} deve ser um número inteiro positivo.`);
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw new HttpError(400, `${name} deve ser maior ou igual a 1.`);
  return n;
}

export function parsePagination(page?: unknown, limit?: unknown) {
  const p = parsePositiveInt(page, 'page', DEFAULT_PAGE);
  const l = Math.min(parsePositiveInt(limit, 'limit', DEFAULT_LIMIT), MAX_LIMIT);
  return { page: p, limit: l, skip: (p - 1) * l, sort: STABLE_SORT };
}

export function buildPaginationMeta(page: number, limit: number, total: number) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}
