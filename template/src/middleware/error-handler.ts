import { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import { HttpError } from '../utils/http-error';

// Converte erros conhecidos em respostas HTTP adequadas.
function resolve(err: unknown): { status: number; message: string } {
  if (err instanceof HttpError) return { status: err.statusCode, message: err.message };
  if (err instanceof mongoose.Error.ValidationError) {
    // Mensagens definidas no schema (não contêm dados internos).
    return { status: 400, message: Object.values(err.errors).map((e) => e.message).join(' ') };
  }
  if (err instanceof mongoose.Error.CastError) return { status: 400, message: `Valor inválido para ${err.path}.` };
  const e = err as { type?: string; code?: number };
  if (e?.type === 'entity.parse.failed') return { status: 400, message: 'JSON malformado.' };
  if (e?.type === 'entity.too.large') return { status: 413, message: 'Corpo da requisição muito grande.' };
  if (e?.code === 11000) return { status: 409, message: 'Registro duplicado.' };
  return { status: 500, message: 'Erro interno do servidor.' };
}

// Não envia stack trace, URI, credenciais ou detalhes internos ao consumidor da API.
// O 4º parâmetro (_next) é obrigatório para o Express reconhecer o middleware de erro.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const { status, message } = resolve(err);
  if (status === 500) console.error('Falha interna ao processar requisição.');
  res.status(status).json({ erro: message });
};
