# Endpoints e roteiro rápido de testes

Base URL: `http://localhost:3000`

## Health
`GET /api/health`

## Criar produto
`POST /api/products`
```json
{
  "nome": "Monitor 24",
  "descricao": "Monitor Full HD",
  "preco": 899.9,
  "estoque": 10,
  "ativo": true,
  "categoriaId": "ID_DE_CATEGORIA",
  "tags": ["monitor", "fullhd"]
}
```

## Listar e filtrar
- `GET /api/products?page=1&limit=5`
- `GET /api/products?ativo=true`
- `GET /api/products?precoMin=100&precoMax=500`
- `GET /api/products?estoqueMax=10`
- `GET /api/products?termo=notebook`
- `GET /api/products?somenteComDescricao=true`
- `GET /api/products?precoMaiorQue=1000`
- `GET /api/products?disponivel=true&precoMin=50&precoMax=250`
- `GET /api/products?disponivel=false`
- `GET /api/products?categoriaId=<id>&tag=usb`

| Parâmetro | Operador | Observação |
|---|---|---|
| `ativo`, `categoriaId`, `tag` | igualdade | booleano / ObjectId válido / texto |
| `precoMaiorQue` | `$gt` | número ≥ 0 |
| `estoqueMax` | `$lte` | número ≥ 0 |
| `precoMin` / `precoMax` | `$gte` / `$lte` | precoMin ≤ precoMax |
| `termo` | `$regex` + `i` | escapado, 1–50 caracteres |
| `disponivel` | `$and` / `$or` | true: ativo e estoque > 0; false: inativo ou estoque ≤ 0 |
| `somenteComDescricao` | `$exists` | true/false |
| `page` / `limit` | skip/limit | padrão 1/10; limit máximo 50; ordenação `createdAt desc, _id desc` |

Qualquer outro parâmetro (ou valor em formato de objeto, ex.: `?preco[$gt]=0`) retorna `400`.
Resposta: `{ items, page, limit, total, totalPages }`.

## Consultar por ID
`GET /api/products/:id`

## Atualizar
`PATCH /api/products/:id`
```json
{ "preco": 950, "estoqueDelta": -2, "descricao": "Monitor atualizado" }
```
O serviço deverá traduzir os campos aceitos para $set e estoqueDelta para $inc.

## Excluir/desativar
`DELETE /api/products/:id`

## Relatório
`GET /api/reports/stock-by-category`

## Casos mínimos
1. Criar produto válido e recusar preço/estoque negativos.
2. Consultar produto existente e ID inválido.
3. Filtrar ativo, faixa de preço e estoque máximo.
4. Buscar por termo via regex de forma segura.
5. Filtrar documentos com/sem descrição ($exists).
6. Atualizar preço com $set e estoque com $inc.
7. Paginar com limit acima do máximo.
8. Conferir relatório agregado por categoria.
