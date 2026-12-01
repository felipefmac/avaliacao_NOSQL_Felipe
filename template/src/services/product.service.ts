import mongoose, { FilterQuery } from 'mongoose';
import { Product } from '../models/product.model';
import { Category } from '../models/category.model';
import { HttpError } from '../utils/http-error';
import { buildProductFilter as buildFilter } from '../utils/query-builders';
import { buildPaginationMeta, parsePagination } from '../utils/pagination';

// Campos que o cliente pode enviar. Qualquer outro campo é rejeitado (nunca repassamos req.body direto).
const CREATE_FIELDS = ['nome', 'descricao', 'preco', 'estoque', 'ativo', 'categoriaId', 'tags'] as const;
const UPDATE_SET_FIELDS = ['nome', 'descricao', 'preco', 'estoque', 'ativo', 'categoriaId', 'tags'] as const;
const PUBLIC_PROJECTION = '-__v';

function assertPlainObject(data: unknown): asserts data is Record<string, unknown> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new HttpError(400, 'Corpo da requisição deve ser um objeto JSON.');
  }
}

function assertValidId(id: string, name = 'id'): void {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, `${name} inválido.`);
}

/** Copia apenas os campos permitidos e rejeita chaves desconhecidas ou operadores ($...). */
function pickAllowed(data: Record<string, unknown>, allowed: readonly string[], extra: readonly string[] = []) {
  const invalid = Object.keys(data).filter((k) => !allowed.includes(k) && !extra.includes(k));
  if (invalid.length > 0) throw new HttpError(400, `Campo(s) não permitido(s): ${invalid.join(', ')}.`);
  const result: Record<string, unknown> = {};
  for (const key of allowed) {
    const value = data[key];
    if (value === undefined) continue;
    // Impede objetos de consulta/operadores embutidos em valores escalares (ex.: { preco: { $gt: 0 } }).
    if (key !== 'tags' && typeof value === 'object' && value !== null) {
      throw new HttpError(400, `Valor inválido para ${key}.`);
    }
    if (key === 'tags' && (!Array.isArray(value) || value.some((t) => typeof t !== 'string'))) {
      throw new HttpError(400, 'tags deve ser um array de strings.');
    }
    result[key] = value;
  }
  return result;
}

async function assertCategoryExists(categoriaId: unknown): Promise<void> {
  if (typeof categoriaId !== 'string' || !mongoose.isValidObjectId(categoriaId)) {
    throw new HttpError(400, 'categoriaId inválido.');
  }
  const exists = await Category.exists({ _id: categoriaId });
  if (!exists) throw new HttpError(400, 'categoriaId não corresponde a uma categoria existente.');
}

// TODO 2 – ALUNO: implementar criação e consulta por ID.
export async function createProduct(data: Record<string, unknown>) {
  assertPlainObject(data);
  const payload = pickAllowed(data, CREATE_FIELDS);
  await assertCategoryExists(payload.categoriaId);
  const created = await Product.create(payload);
  return Product.findById(created._id).select(PUBLIC_PROJECTION).lean();
}
export async function getProductById(id: string) {
  assertValidId(id);
  const product = await Product.findById(id)
    .select(PUBLIC_PROJECTION)
    .populate('categoriaId', 'nome')
    .lean();
  if (!product) throw new HttpError(404, 'Produto não encontrado.');
  return product;
}

// TODO 3 – ALUNO: construir filtro somente com parâmetros permitidos.
// A implementação fica em utils/query-builders.ts e é reutilizada aqui.
export function buildProductFilter(query: Record<string, unknown>): FilterQuery<unknown> {
  return buildFilter(query);
}

// TODO 4 – ALUNO: implementar update com $set e $inc (quando estoqueDelta for informado).
export async function updateProduct(id: string, data: Record<string, unknown>) {
  assertValidId(id);
  assertPlainObject(data);

  const $set = pickAllowed(data, UPDATE_SET_FIELDS, ['estoqueDelta']);
  const update: Record<string, unknown> = {};
  if (Object.keys($set).length > 0) update.$set = $set;
  if ($set.categoriaId !== undefined) await assertCategoryExists($set.categoriaId);

  // Filtro do update: por padrão apenas o _id.
  const filter: FilterQuery<unknown> = { _id: id };

  if (data.estoqueDelta !== undefined) {
    const delta = data.estoqueDelta;
    if (typeof delta !== 'number' || !Number.isInteger(delta) || delta === 0) {
      throw new HttpError(400, 'estoqueDelta deve ser um inteiro diferente de zero.');
    }
    if ($set.estoque !== undefined) {
      throw new HttpError(400, 'Informe estoque OU estoqueDelta, não ambos.');
    }
    update.$inc = { estoque: delta };
    // Validadores do Mongoose não rodam em $inc: a condição no filtro garante, de forma atômica,
    // que o estoque não ficará negativo.
    if (delta < 0) filter.estoque = { $gte: -delta };
  }

  if (Object.keys(update).length === 0) throw new HttpError(400, 'Nenhum campo válido para atualizar.');

  const updated = await Product.findOneAndUpdate(filter, update, {
    new: true,
    runValidators: true,
    projection: PUBLIC_PROJECTION,
  }).lean();

  if (!updated) {
    const exists = await Product.exists({ _id: id });
    if (!exists) throw new HttpError(404, 'Produto não encontrado.');
    throw new HttpError(409, 'Estoque insuficiente para o ajuste solicitado.');
  }
  return updated;
}

// Exclusão lógica: o produto é desativado (ativo=false), preservando histórico/relatórios.
export async function deleteProduct(id: string) {
  assertValidId(id);
  const product = await Product.findByIdAndUpdate(
    id,
    { $set: { ativo: false } },
    { new: true, projection: PUBLIC_PROJECTION },
  ).lean();
  if (!product) throw new HttpError(404, 'Produto não encontrado.');
  return { mensagem: 'Produto desativado.', produto: product };
}

// TODO 5 – ALUNO: implementar paginação, limit máximo 50 e ordenação estável.
export async function listProducts(query: Record<string, unknown>) {
  const { page, limit, skip, sort } = parsePagination(query.page, query.limit);
  const filter = buildProductFilter(query);

  const [items, total] = await Promise.all([
    Product.find(filter)
      .select(PUBLIC_PROJECTION)
      .populate('categoriaId', 'nome')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  return { items, ...buildPaginationMeta(page, limit, total) };
}

// TODO 6 – ALUNO: pipeline com $match, $group, $project e $sort.
// Relatório de estoque dos produtos ATIVOS agrupado por categoria.
export async function stockByCategory() {
  return Product.aggregate([
    // $match: filtra cedo (pode usar índice) — apenas produtos ativos entram no relatório.
    { $match: { ativo: true } },
    // $group: agrupa por categoria somando quantidade de produtos, unidades e valor (preco × estoque).
    {
      $group: {
        _id: '$categoriaId',
        quantidadeProdutos: { $sum: 1 },
        totalUnidades: { $sum: '$estoque' },
        valorTotalEstoque: { $sum: { $multiply: ['$preco', '$estoque'] } },
      },
    },
    // $lookup: traz o nome da categoria referenciada.
    { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'categoria' } },
    { $unwind: { path: '$categoria', preserveNullAndEmptyArrays: true } },
    // $project: define o formato de saída e arredonda o valor monetário.
    {
      $project: {
        _id: 0,
        categoriaId: '$_id',
        categoria: { $ifNull: ['$categoria.nome', 'Sem categoria'] },
        quantidadeProdutos: 1,
        totalUnidades: 1,
        valorTotalEstoque: { $round: ['$valorTotalEstoque', 2] },
      },
    },
    // $sort: maior valor em estoque primeiro; nome como desempate estável.
    { $sort: { valorTotalEstoque: -1, categoria: 1 } },
  ]);
}
