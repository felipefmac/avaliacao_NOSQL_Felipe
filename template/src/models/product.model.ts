import { Schema, model } from 'mongoose';

// TODO 1 – ALUNO: completar validações, normalização e índice(s) adequados.
// A referência para Category demonstra o relacionamento referencing.
const productSchema = new Schema(
  {
    nome: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    descricao: { type: String, trim: true, maxlength: 500 },
    preco: { type: Number, required: true, min: [0, 'preco não pode ser negativo.'] },
    estoque: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'estoque não pode ser negativo.'],
      validate: { validator: Number.isInteger, message: 'estoque deve ser um número inteiro.' },
    },
    ativo: { type: Boolean, default: true },
    categoriaId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 30 }],
      validate: { validator: (v: string[]) => v.length <= 10, message: 'máximo de 10 tags.' },
      default: [],
    },
  },
  { timestamps: true },
);

// Índice composto: atende filtros por categoria + situação (ativo) e o relatório por categoria.
productSchema.index({ categoriaId: 1, ativo: 1 });
// Índice para filtros por situação + faixa de preço (ex.: ativo=true&precoMin&precoMax).
productSchema.index({ ativo: 1, preco: 1 });
// Índice de suporte à ordenação estável da paginação.
productSchema.index({ createdAt: -1, _id: -1 });

export const Product = model('Product', productSchema);
