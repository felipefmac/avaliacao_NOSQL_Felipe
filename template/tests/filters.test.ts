import { describe, expect, it } from 'vitest';
import { buildProductFilter, escapeRegex } from '../src/utils/query-builders';
import { parsePagination } from '../src/utils/pagination';

describe('buildProductFilter', () => {
  it('igualdade', () => {
    expect(buildProductFilter({ ativo: 'true' })).toEqual({ ativo: true });
  });
  it('comparação e intervalo combinados com $and', () => {
    expect(buildProductFilter({ precoMin: '100', precoMax: '500', estoqueMax: '10' })).toEqual({
      $and: [{ estoque: { $lte: 10 } }, { preco: { $gte: 100, $lte: 500 } }],
    });
  });
  it('regex escapada e case-insensitive', () => {
    expect(buildProductFilter({ termo: 'a.b*' })).toEqual({ nome: { $regex: 'a\\.b\\*', $options: 'i' } });
    expect(escapeRegex('(x)+')).toBe('\\(x\\)\\+');
  });
  it('lógicos e $exists', () => {
    expect(buildProductFilter({ disponivel: 'false' })).toEqual({ $or: [{ ativo: false }, { estoque: { $lte: 0 } }] });
    expect(buildProductFilter({ somenteComDescricao: 'false' })).toEqual({ descricao: { $exists: false } });
  });
  it('rejeita operadores injetados e parâmetros desconhecidos', () => {
    expect(() => buildProductFilter({ precoMin: { $gt: '0' } })).toThrow();
    expect(() => buildProductFilter({ $where: '1' })).toThrow(/não permitido/);
    expect(() => buildProductFilter({ precoMin: '-1' })).toThrow();
  });
});

describe('parsePagination', () => {
  it('usa padrões e limita a 50', () => {
    expect(parsePagination()).toMatchObject({ page: 1, limit: 10, skip: 0 });
    expect(parsePagination('3', '999')).toMatchObject({ page: 3, limit: 50, skip: 100 });
  });
  it('rejeita valores inválidos', () => {
    expect(() => parsePagination('0')).toThrow();
    expect(() => parsePagination('abc')).toThrow();
  });
});
