import mongoose, { FilterQuery } from 'mongoose';
import { HttpError } from './http-error';

/** Construção explícita de filtros a partir de query strings permitidas.
 * Demonstra igualdade, comparação, intervalo, regex escapada, $and/$or e $exists.
 * NUNCA use Model.find(req.query) ou Model.find(req.body), nem aceite operadores arbitrários.
 *
 * Parâmetros aceitos:
 * - ativo=true|false                → igualdade            { ativo: true }
 * - categoriaId=<ObjectId>          → igualdade            { categoriaId: ObjectId }
 * - tag=<texto>                     → igualdade em array   { tags: 'usb' }
 * - precoMaiorQue=<n>               → comparação           { preco: { $gt: n } }
 * - estoqueMax=<n>                  → comparação           { estoque: { $lte: n } }
 * - precoMin=<n>&precoMax=<n>       → intervalo            { preco: { $gte: a, $lte: b } }
 * - termo=<texto>                   → regex escapada, case-insensitive em nome
 * - disponivel=true|false           → lógicos: true  = $and [ativo, estoque > 0]
 *                                              false = $or  [inativo, estoque <= 0]
 * - somenteComDescricao=true|false  → $exists
 * Todas as condições são combinadas com $and no nível superior.
 */
export const ALLOWED_QUERY_PARAMS = [
  'page',
  'limit',
  'ativo',
  'categoriaId',
  'tag',
  'precoMaiorQue',
  'precoMin',
  'precoMax',
  'estoqueMax',
  'termo',
  'disponivel',
  'somenteComDescricao',
] as const;

const MAX_TERM_LENGTH = 50;

/** Escapa metacaracteres de regex para buscar o texto literal (evita ReDoS/injeção de padrão). */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function asString(value: unknown, name: string): string {
  // Rejeita objetos/arrays: ?preco[$gt]=0 vira { $gt: '0' } no parser do Express.
  if (typeof value !== 'string') throw new HttpError(400, `Parâmetro ${name} inválido.`);
  return value.trim();
}

function parseBoolean(value: unknown, name: string): boolean {
  const v = asString(value, name).toLowerCase();
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw new HttpError(400, `${name} deve ser true ou false.`);
}

function parseNonNegativeNumber(value: unknown, name: string): number {
  const v = asString(value, name);
  if (!/^\d+(\.\d+)?$/.test(v)) throw new HttpError(400, `${name} deve ser um número não negativo.`);
  return Number(v);
}

export function buildProductFilter(query: Record<string, unknown>): FilterQuery<unknown> {
  const unknownParams = Object.keys(query).filter(
    (k) => !(ALLOWED_QUERY_PARAMS as readonly string[]).includes(k),
  );
  if (unknownParams.length > 0) {
    throw new HttpError(400, `Parâmetro(s) não permitido(s): ${unknownParams.join(', ')}.`);
  }

  const conditions: FilterQuery<unknown>[] = [];

  // Igualdade
  if (query.ativo !== undefined) conditions.push({ ativo: parseBoolean(query.ativo, 'ativo') });
  if (query.categoriaId !== undefined) {
    const id = asString(query.categoriaId, 'categoriaId');
    if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'categoriaId inválido.');
    conditions.push({ categoriaId: new mongoose.Types.ObjectId(id) });
  }
  if (query.tag !== undefined) {
    const tag = asString(query.tag, 'tag').toLowerCase();
    if (!tag || tag.length > 30) throw new HttpError(400, 'tag inválida.');
    conditions.push({ tags: tag });
  }

  // Comparação
  if (query.precoMaiorQue !== undefined) {
    conditions.push({ preco: { $gt: parseNonNegativeNumber(query.precoMaiorQue, 'precoMaiorQue') } });
  }
  if (query.estoqueMax !== undefined) {
    conditions.push({ estoque: { $lte: parseNonNegativeNumber(query.estoqueMax, 'estoqueMax') } });
  }

  // Intervalo
  if (query.precoMin !== undefined || query.precoMax !== undefined) {
    const range: Record<string, number> = {};
    if (query.precoMin !== undefined) range.$gte = parseNonNegativeNumber(query.precoMin, 'precoMin');
    if (query.precoMax !== undefined) range.$lte = parseNonNegativeNumber(query.precoMax, 'precoMax');
    if (range.$gte !== undefined && range.$lte !== undefined && range.$gte > range.$lte) {
      throw new HttpError(400, 'precoMin não pode ser maior que precoMax.');
    }
    conditions.push({ preco: range });
  }

  // Regex escapada e case-insensitive
  if (query.termo !== undefined) {
    const termo = asString(query.termo, 'termo');
    if (!termo || termo.length > MAX_TERM_LENGTH) {
      throw new HttpError(400, `termo deve ter entre 1 e ${MAX_TERM_LENGTH} caracteres.`);
    }
    conditions.push({ nome: { $regex: escapeRegex(termo), $options: 'i' } });
  }

  // Operadores lógicos
  if (query.disponivel !== undefined) {
    conditions.push(
      parseBoolean(query.disponivel, 'disponivel')
        ? { $and: [{ ativo: true }, { estoque: { $gt: 0 } }] }
        : { $or: [{ ativo: false }, { estoque: { $lte: 0 } }] },
    );
  }

  // Existência de campo
  if (query.somenteComDescricao !== undefined) {
    conditions.push({ descricao: { $exists: parseBoolean(query.somenteComDescricao, 'somenteComDescricao') } });
  }

  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0];
  return { $and: conditions };
}
