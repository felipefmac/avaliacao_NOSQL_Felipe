# Modelagem mínima

## Category
- `_id`: ObjectId gerado pelo MongoDB.
- `nome`: string obrigatória e única.
- `descricao`: string opcional.
- `ativa`: boolean.
- `createdAt` / `updatedAt`: timestamps.

## Product
- `_id`: ObjectId.
- `nome`, `descricao`: strings.
- `preco`: number, não negativo.
- `estoque`: number, inteiro não negativo.
- `ativo`: boolean.
- `categoriaId`: ObjectId com referência a Category.
- `tags`: array de strings.
- `createdAt` / `updatedAt`: timestamps.

## Embedding x referencing
O template utiliza referencing entre Product e Category porque uma categoria pode ser compartilhada por muitos produtos e suas informações podem mudar independentemente. Embedding é adequado para dados pequenos, pertencentes ao documento-pai e normalmente lidos junto com ele.

### Quando o embedding faz sentido (snapshot)
Em um **pedido**, faz sentido incorporar um *snapshot* pequeno e estável da categoria/produto, por exemplo:
```json
{ "itens": [{ "produtoId": "...", "nome": "Monitor 24", "precoUnitario": 899.9,
              "categoria": { "_id": "...", "nome": "Periféricos" } }] }
```
O pedido precisa registrar **como os dados eram no momento da compra** (nome e preço podem mudar depois), e assim é lido inteiro em uma única consulta, sem `$lookup`. Já no catálogo não duplicamos a categoria em cada produto: se a categoria fosse renomeada, seria preciso atualizar N documentos (dado mutável duplicado ⇒ risco de inconsistência).

## Validações e índices implementados (TODO 1)
- `preco`: `min: 0`; `estoque`: `min: 0` e inteiro; `tags`: trim + lowercase, máx. 10 itens de até 30 caracteres.
- Índice composto `{ categoriaId: 1, ativo: 1 }`: filtros por categoria + situação e o `$match` do relatório.
- Índice `{ ativo: 1, preco: 1 }`: consultas `ativo=true` com faixa de preço (igualdade antes do intervalo — regra ESR).
- Índice `{ createdAt: -1, _id: -1 }`: suporta a ordenação estável da paginação sem ordenação em memória.
