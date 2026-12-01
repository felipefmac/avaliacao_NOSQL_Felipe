import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../src/app';
import { Category } from '../src/models/category.model';
import { Product } from '../src/models/product.model';

const TEST_URI = process.env.MONGODB_TEST_URI ?? 'mongodb://127.0.0.1:27017/avaliacao_nosql_dsm_test';

let catInfoId: string;
let catPerifId: string;

beforeAll(async () => {
  await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 5000 });
  await Product.syncIndexes();
  await Category.syncIndexes();
});

beforeEach(async () => {
  await Product.deleteMany({});
  await Category.deleteMany({});

  const [info, perif] = await Category.insertMany([
    { nome: 'Informática', descricao: 'Computadores e equipamentos' },
    { nome: 'Periféricos', descricao: 'Acessórios e periféricos' },
  ]);
  catInfoId = info._id.toString();
  catPerifId = perif._id.toString();

  await Product.insertMany([
    { nome: 'Notebook Pro', descricao: 'Notebook para trabalho', preco: 4200, estoque: 8, ativo: true, categoriaId: info._id, tags: ['computador', 'trabalho'] },
    { nome: 'Mini PC', descricao: 'Computador compacto', preco: 1850, estoque: 7, ativo: false, categoriaId: info._id, tags: ['computador'] },
    { nome: 'Mouse Óptico', descricao: 'Mouse USB', preco: 65, estoque: 40, ativo: true, categoriaId: perif._id, tags: ['usb'] },
    { nome: 'Teclado Mecânico', descricao: 'Teclado ABNT2', preco: 280, estoque: 12, ativo: true, categoriaId: perif._id, tags: ['teclado'] },
    { nome: 'Monitor 24', descricao: 'Monitor Full HD', preco: 900, estoque: 0, ativo: true, categoriaId: perif._id, tags: ['monitor'] },
    { nome: 'Cabo HDMI', preco: 40, estoque: 15, ativo: true, categoriaId: perif._id, tags: ['cabo'] },
  ]);
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

describe('4.1 / 4.2 / 4.6 — Health, Modelagem, CRUD e Segurança', () => {
  it('GET /api/health retorna ok quando conectado ao banco', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: true });
  });

  it('índices compostos esperados existem em products', async () => {
    const indexes = await Product.collection.indexes();
    const keys = indexes.map((i) => i.key);
    expect(keys).toContainEqual({ categoriaId: 1, ativo: 1 });
    expect(keys).toContainEqual({ ativo: 1, preco: 1 });
    expect(keys).toContainEqual({ createdAt: -1, _id: -1 });
  });

  it('POST /api/products cria produto válido com tags normalizadas e timestamps', async () => {
    const res = await request(app).post('/api/products').send({
      nome: 'Monitor 27',
      descricao: 'Monitor QHD',
      preco: 1499.9,
      estoque: 4,
      ativo: true,
      categoriaId: catPerifId,
      tags: ['Monitor', ' QHD '],
    });

    expect(res.status).toBe(201);
    expect(res.body._id).toBeDefined();
    expect(res.body.tags).toEqual(['monitor', 'qhd']);
    expect(res.body.createdAt).toBeDefined();
    expect(res.body.updatedAt).toBeDefined();
    expect(res.body.__v).toBeUndefined();
  });

  it('POST /api/products recusa preço/estoque negativos, estoque decimal e categoriaId inexistente', async () => {
    const neg = await request(app).post('/api/products').send({
      nome: 'Inválido',
      preco: -10,
      estoque: -1,
      categoriaId: catPerifId,
    });
    expect(neg.status).toBe(400);

    const dec = await request(app).post('/api/products').send({
      nome: 'Decimal',
      preco: 10,
      estoque: 1.5,
      categoriaId: catPerifId,
    });
    expect(dec.status).toBe(400);

    const noCat = await request(app).post('/api/products').send({
      nome: 'Sem Categoria',
      preco: 10,
      estoque: 1,
      categoriaId: new mongoose.Types.ObjectId().toString(),
    });
    expect(noCat.status).toBe(400);
  });

  it('POST /api/products bloqueia campos extras e operadores MongoDB no payload', async () => {
    const extra = await request(app).post('/api/products').send({
      nome: 'Extra',
      preco: 10,
      estoque: 1,
      categoriaId: catPerifId,
      isAdmin: true,
    });
    expect(extra.status).toBe(400);

    const injection = await request(app).post('/api/products').send({
      nome: 'Injeção',
      preco: { $gt: 0 },
      estoque: 1,
      categoriaId: catPerifId,
    });
    expect(injection.status).toBe(400);
  });

  it('GET /api/products/:id retorna produto com categoria populada, 400 para ID inválido e 404 para inexistente', async () => {
    const created = await request(app).post('/api/products').send({
      nome: 'Webcam Full HD',
      preco: 250,
      estoque: 5,
      categoriaId: catPerifId,
    });

    const ok = await request(app).get(`/api/products/${created.body._id}`);
    expect(ok.status).toBe(200);
    expect(ok.body.nome).toBe('Webcam Full HD');
    expect(ok.body.categoriaId).toEqual({ _id: catPerifId, nome: 'Periféricos' });

    const bad = await request(app).get('/api/products/id-invalido');
    expect(bad.status).toBe(400);

    const missing = await request(app).get(`/api/products/${new mongoose.Types.ObjectId().toString()}`);
    expect(missing.status).toBe(404);
  });

  it('PATCH /api/products/:id aplica $set e $inc, e impede estoque negativo atomicamente (409)', async () => {
    const prod = await Product.findOne({ nome: 'Teclado Mecânico' }).lean();
    const id = prod!._id.toString();

    const updated = await request(app).patch(`/api/products/${id}`).send({
      preco: 299.9,
      descricao: 'Teclado ABNT2 RGB',
      estoqueDelta: -2,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.preco).toBe(299.9);
    expect(updated.body.descricao).toBe('Teclado ABNT2 RGB');
    expect(updated.body.estoque).toBe(10);

    const inc = await request(app).patch(`/api/products/${id}`).send({ estoqueDelta: 5 });
    expect(inc.status).toBe(200);
    expect(inc.body.estoque).toBe(15);

    const conflict = await request(app).patch(`/api/products/${id}`).send({ estoqueDelta: -100 });
    expect(conflict.status).toBe(409);

    const both = await request(app).patch(`/api/products/${id}`).send({ estoque: 10, estoqueDelta: 1 });
    expect(both.status).toBe(400);
  });

  it('DELETE /api/products/:id desativa o produto logicamente (ativo=false)', async () => {
    const prod = await Product.findOne({ nome: 'Mouse Óptico' }).lean();
    const id = prod!._id.toString();

    const del = await request(app).delete(`/api/products/${id}`);
    expect(del.status).toBe(200);
    expect(del.body.produto.ativo).toBe(false);

    const after = await Product.findById(id).lean();
    expect(after?.ativo).toBe(false);
  });

  it('rota inexistente retorna 404 e JSON malformado retorna 400 sem vazar stack trace', async () => {
    const notFound = await request(app).get('/api/nao-existe');
    expect(notFound.status).toBe(404);
    expect(notFound.body).toEqual({ erro: 'Rota não encontrada.' });

    const malformed = await request(app)
      .post('/api/products')
      .set('Content-Type', 'application/json')
      .send('{"nome":');
    expect(malformed.status).toBe(400);
    expect(malformed.body.erro).toBe('JSON malformado.');
    expect(malformed.body.stack).toBeUndefined();
  });
});

describe('4.3 / 4.4 — Consultas obrigatórias e Paginação', () => {
  it('igualdade: ativo=true e categoriaId', async () => {
    const res = await request(app).get(`/api/products?ativo=true&categoriaId=${catInfoId}`);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].nome).toBe('Notebook Pro');
  });

  it('comparação ($gt e $lte) e intervalo ($gte + $lte)', async () => {
    const gt = await request(app).get('/api/products?precoMaiorQue=1000');
    expect(gt.status).toBe(200);
    expect(gt.body.total).toBe(2); // Notebook Pro (4200) e Mini PC (1850)

    const lte = await request(app).get('/api/products?estoqueMax=8');
    expect(lte.status).toBe(200);
    expect(lte.body.total).toBe(3); // Notebook Pro (8), Mini PC (7), Monitor 24 (0)

    const range = await request(app).get('/api/products?precoMin=60&precoMax=300');
    expect(range.status).toBe(200);
    expect(range.body.total).toBe(2); // Mouse (65) e Teclado (280)
  });

  it('regex case-insensitive e entrada escapada', async () => {
    const ok = await request(app).get('/api/products?termo=NOTE');
    expect(ok.status).toBe(200);
    expect(ok.body.total).toBe(1);
    expect(ok.body.items[0].nome).toBe('Notebook Pro');

    const escaped = await request(app).get('/api/products?termo=.*');
    expect(escaped.status).toBe(200);
    expect(escaped.body.total).toBe(0);
  });

  it('operadores lógicos ($and / $or) e $exists', async () => {
    // disponivel=true ($and ativo=true, estoque>0) + faixa de preço
    const andRes = await request(app).get('/api/products?disponivel=true&precoMin=50&precoMax=1000');
    expect(andRes.status).toBe(200);
    // Mouse (65, est 40) e Teclado (280, est 12). Monitor 24 (900) tem estoque 0, então não entra.
    expect(andRes.body.total).toBe(2);

    // disponivel=false ($or ativo=false, estoque<=0)
    const orRes = await request(app).get('/api/products?disponivel=false');
    expect(orRes.status).toBe(200);
    // Mini PC (ativo=false) e Monitor 24 (estoque=0)
    expect(orRes.body.total).toBe(2);

    const noDesc = await request(app).get('/api/products?somenteComDescricao=false');
    expect(noDesc.status).toBe(200);
    expect(noDesc.body.total).toBe(1);
    expect(noDesc.body.items[0].nome).toBe('Cabo HDMI');

    const withDesc = await request(app).get('/api/products?somenteComDescricao=true');
    expect(withDesc.status).toBe(200);
    expect(withDesc.body.total).toBe(5);
  });

  it('bloqueia operadores MongoDB na query string', async () => {
    const res = await request(app).get('/api/products?preco[$gt]=0');
    expect(res.status).toBe(400);
  });

  it('paginação: metadados, limit máximo 50 e ordenação estável entre páginas', async () => {
    const p1 = await request(app).get('/api/products?page=1&limit=2');
    const p2 = await request(app).get('/api/products?page=2&limit=2');
    expect(p1.status).toBe(200);
    expect(p2.status).toBe(200);
    expect(p1.body).toMatchObject({ page: 1, limit: 2, total: 6, totalPages: 3 });
    expect(p2.body).toMatchObject({ page: 2, limit: 2, total: 6, totalPages: 3 });

    const ids1 = p1.body.items.map((i: { _id: string }) => i._id);
    const ids2 = p2.body.items.map((i: { _id: string }) => i._id);
    expect(ids1.some((id: string) => ids2.includes(id))).toBe(false);

    const capped = await request(app).get('/api/products?page=1&limit=999');
    expect(capped.status).toBe(200);
    expect(capped.body.limit).toBe(50);

    const invalid = await request(app).get('/api/products?page=0');
    expect(invalid.status).toBe(400);
  });
});

describe('4.5 / 4.7 — Aggregation e Explain', () => {
  it('GET /api/reports/stock-by-category agrupa ativos por categoria e ordena por valor total', async () => {
    const res = await request(app).get('/api/reports/stock-by-category');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);

    // Informática: Notebook Pro (4200*8 = 33600). Mini PC está inativo e não entra.
    expect(res.body[0]).toMatchObject({
      categoria: 'Informática',
      quantidadeProdutos: 1,
      totalUnidades: 8,
      valorTotalEstoque: 33600,
    });
    // Periféricos: Mouse (65*40=2600) + Teclado (280*12=3360) + Monitor (900*0=0) + Cabo (40*15=600) = 6560
    expect(res.body[1]).toMatchObject({
      categoria: 'Periféricos',
      quantidadeProdutos: 4,
      totalUnidades: 67,
      valorTotalEstoque: 6560,
    });
  });

  it('explain("executionStats") usa o índice composto ativo_1_preco_1', async () => {
    const explanation = (await Product.find({ ativo: true, preco: { $gte: 50, $lte: 1000 } }).explain(
      'executionStats',
    )) as unknown as {
      queryPlanner: { winningPlan: { stage: string; inputStage?: { stage: string; indexName: string } } };
      executionStats: { executionTimeMillis: number; nReturned: number; totalDocsExamined: number; totalKeysExamined: number };
    };

    expect(explanation.queryPlanner.winningPlan.inputStage?.stage).toBe('IXSCAN');
    expect(explanation.queryPlanner.winningPlan.inputStage?.indexName).toBe('ativo_1_preco_1');
    expect(typeof explanation.executionStats.executionTimeMillis).toBe('number');
    expect(explanation.executionStats.totalDocsExamined).toBe(explanation.executionStats.nReturned);
    expect(explanation.executionStats.totalKeysExamined).toBe(explanation.executionStats.nReturned);
  });
});
