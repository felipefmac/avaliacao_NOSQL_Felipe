import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { buildProductFilter, escapeRegex } from '../src/utils/query-builders';
import { buildPaginationMeta, MAX_LIMIT, parsePagination, STABLE_SORT } from '../src/utils/pagination';

describe('buildProductFilter', () => {
  it('igualdade: ativo, categoriaId e tag', () => {
    expect(buildProductFilter({ ativo: 'true' })).toEqual({ ativo: true });
    expect(buildProductFilter({ ativo: 'false' })).toEqual({ ativo: false });
    expect(buildProductFilter({ tag: ' USB ' })).toEqual({ tags: 'usb' });

    const id = new mongoose.Types.ObjectId().toString();
    const filter = buildProductFilter({ categoriaId: id }) as { categoriaId: mongoose.Types.ObjectId };
    expect(filter.categoriaId).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(filter.categoriaId.toString()).toBe(id);
  });

  it('comparação ($gt, $lte) e intervalo ($gte, $lte) combinados com $and', () => {
    expect(buildProductFilter({ precoMaiorQue: '500' })).toEqual({ preco: { $gt: 500 } });
    expect(buildProductFilter({ precoMin: '100', precoMax: '500', estoqueMax: '10' })).toEqual({
      $and: [{ estoque: { $lte: 10 } }, { preco: { $gte: 100, $lte: 500 } }],
    });
  });

  it('regex escapada e case-insensitive', () => {
    expect(buildProductFilter({ termo: 'a.b*' })).toEqual({ nome: { $regex: 'a\\.b\\*', $options: 'i' } });
    expect(escapeRegex('(x)+[0-9]?')).toBe('\\(x\\)\\+\\[0-9\\]\\?');
  });

  it('operadores lógicos ($and / $or) e $exists', () => {
    expect(buildProductFilter({ disponivel: 'true' })).toEqual({
      $and: [{ ativo: true }, { estoque: { $gt: 0 } }],
    });
    expect(buildProductFilter({ disponivel: 'false' })).toEqual({
      $or: [{ ativo: false }, { estoque: { $lte: 0 } }],
    });
    expect(buildProductFilter({ somenteComDescricao: 'true' })).toEqual({ descricao: { $exists: true } });
    expect(buildProductFilter({ somenteComDescricao: 'false' })).toEqual({ descricao: { $exists: false } });
  });

  it('rejeita operadores injetados, parâmetros desconhecidos e valores inválidos', () => {
    expect(() => buildProductFilter({ precoMin: { $gt: '0' } })).toThrow();
    expect(() => buildProductFilter({ $where: '1' })).toThrow(/não permitido/);
    expect(() => buildProductFilter({ precoMin: '-1' })).toThrow();
    expect(() => buildProductFilter({ precoMin: '500', precoMax: '100' })).toThrow(/maior que/);
    expect(() => buildProductFilter({ categoriaId: 'invalido' })).toThrow(/categoriaId/);
    expect(() => buildProductFilter({ termo: 'a'.repeat(51) })).toThrow(/termo/);
    expect(() => buildProductFilter({ ativo: 'sim' })).toThrow(/true ou false/);
  });
});

describe('parsePagination', () => {
  it('usa padrões, ordenação estável e limita máximo a 50', () => {
    expect(MAX_LIMIT).toBe(50);
    expect(parsePagination()).toEqual({ page: 1, limit: 10, skip: 0, sort: STABLE_SORT });
    expect(parsePagination('3', '999')).toEqual({ page: 3, limit: 50, skip: 100, sort: STABLE_SORT });
    expect(buildPaginationMeta(2, 10, 25)).toEqual({ page: 2, limit: 10, total: 25, totalPages: 3 });
  });

  it('rejeita valores inválidos', () => {
    expect(() => parsePagination('0')).toThrow();
    expect(() => parsePagination('-1')).toThrow();
    expect(() => parsePagination('1.5')).toThrow();
    expect(() => parsePagination('abc')).toThrow();
    expect(() => parsePagination('1', '0')).toThrow();
  });
});
