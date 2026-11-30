# Evidências do estudante

Nome: Felipe Faria Machado
Turma: 3º semestre — DSM (FATEC Jacareí)
Data: 30/11/2026

> Ambiente: Node.js 20, MongoDB 7.0 local (`mongodb://127.0.0.1:27017/avaliacao_nosql_dsm`), banco populado com `npm run seed`.
> Coleção Postman: [`docs/postman_collection.json`](./postman_collection.json). Roteiro reprodutível via curl: [`scripts/testes-e2e.sh`](../scripts/testes-e2e.sh).
> IDs abaixo são do ambiente de teste local (mudam a cada seed).

## 1. API e CRUD
- **POST** `/api/products` → `201`
  ```json
  {"nome":"Monitor 27","descricao":"Monitor QHD","preco":1499.9,"estoque":4,"ativo":true,"categoriaId":"<Periféricos>","tags":["Monitor","QHD"]}
  ```
  Resposta: documento criado com `_id`, `createdAt/updatedAt` e tags normalizadas (`["monitor","qhd"]`).
  - Preço/estoque negativos → `400 {"erro":"preco não pode ser negativo. estoque não pode ser negativo."}`
  - `"preco": {"$gt":0}` → `400 {"erro":"Valor inválido para preco."}`
  - Campo extra (`isAdmin`) → `400 {"erro":"Campo(s) não permitido(s): isAdmin."}`
  - `categoriaId` inexistente → `400`
- **GET por ID** `/api/products/:id` → `200` com a categoria populada (`{"_id":"...","nome":"Periféricos"}`).
  - `/api/products/123` → `400 {"erro":"id inválido."}`
  - `/api/products/000000000000000000000000` → `404 {"erro":"Produto não encontrado."}`
- **PATCH** `/api/products/:id` `{"preco":1399.9,"descricao":"Monitor QHD atualizado","estoqueDelta":-2}`
  → update `{ $set: { preco, descricao }, $inc: { estoque: -2 } }` com `runValidators` → estoque 4 → **2**.
  - `{"estoqueDelta":-100}` → `409 {"erro":"Estoque insuficiente para o ajuste solicitado."}` (filtro atômico `estoque: { $gte: 100 }`, pois validadores não rodam em `$inc`).
  - `{"estoqueDelta":5}` → estoque 2 → **7**.
- **DELETE** `/api/products/:id` → exclusão lógica (`$set: { ativo: false }`): `{"mensagem":"Produto desativado.", "produto": {..., "ativo": false}}`.

## 2. Operadores
| Requisito | Requisição | Filtro MongoDB gerado | Resultado |
|---|---|---|---|
| Igualdade | `?ativo=true` | `{ ativo: true }` | 14 produtos |
| Comparação `$gt` | `?precoMaiorQue=1000` | `{ preco: { $gt: 1000 } }` | 5 produtos |
| Comparação `$lte` | `?estoqueMax=5` | `{ estoque: { $lte: 5 } }` | 6 produtos |
| Intervalo | `?precoMin=100&precoMax=300` | `{ preco: { $gte: 100, $lte: 300 } }` | Teclado, Headset, Caixa BT, Webcam |
| Regex | `?termo=NOTE` | `{ nome: { $regex: "NOTE", $options: "i" } }` | Notebook Pro, Notebook Compacto |
| Regex escapada | `?termo=.*` | `{ nome: { $regex: "\\.\\*", $options: "i" } }` | 0 (texto literal, não curinga) |
| Lógicos `$and` | `?disponivel=true&precoMin=50&precoMax=250` | `{ $and: [ { $and: [{ativo:true},{estoque:{$gt:0}}] }, { preco: {$gte:50,$lte:250} } ] }` | Fone Intra-auricular, Headset, Mouse |
| Lógicos `$or` | `?disponivel=false` | `{ $or: [ { ativo: false }, { estoque: { $lte: 0 } } ] }` | Cartão 128GB, Caixa BT, Webcam, Mini PC |
| `$exists` | `?somenteComDescricao=false` | `{ descricao: { $exists: false } }` | 1 (produto criado sem descrição) |
| Injeção bloqueada | `?preco[$gt]=0` | — | `400 Parâmetro(s) não permitido(s): preco.` |

## 3. Paginação e aggregation
- **Paginação** (`page` padrão 1, `limit` padrão 10, máximo 50, ordenação estável `{ createdAt: -1, _id: -1 }`):
  - `?ativo=true&limit=3` → `{"page":1,"limit":3,"total":14,"totalPages":5}`
  - `?page=2&limit=999` → `limit` limitado a **50** → `{"items":[],"page":2,"limit":50,"total":18,"totalPages":1}`
  - `?page=0` / `?page=abc` → `400`
  - Paginação por cursor (`?after=<_id>`) seria preferível em coleções grandes (evita o custo de `skip` e itens pulados/duplicados com inserções concorrentes) — mantida como extensão.
- **Relatório** `GET /api/reports/stock-by-category` — pipeline `$match {ativo:true}` → `$group` (contagem, unidades, `Σ preco×estoque`) → `$lookup` categories → `$project` (formato + `$round`) → `$sort {valorTotalEstoque:-1}`:
  ```json
  [
    {"categoria":"Informática","quantidadeProdutos":3,"totalUnidades":16,"valorTotalEstoque":66500},
    {"categoria":"Armazenamento","quantidadeProdutos":3,"totalUnidades":91,"valorTotalEstoque":18380},
    {"categoria":"Periféricos","quantidadeProdutos":4,"totalUnidades":63,"valorTotalEstoque":14969},
    {"categoria":"Áudio","quantidadeProdutos":3,"totalUnidades":46,"valorTotalEstoque":6947.5}
  ]
  ```
  Conferência (Informática): 4200×8 + 3100×5 + 5800×3 = 66500 ✓ (Mini PC inativo não entra).
  - `$match`: filtra cedo, reduzindo documentos que seguem no pipeline (e pode usar índice).
  - `$group`: agrupa por `categoriaId` e calcula os acumuladores (`$sum`, `$multiply`).
  - `$project`: escolhe/renomeia campos de saída e arredonda valores.
  - `$sort`: ordena o resultado final (maior valor em estoque primeiro).

## 4. Segurança e monitoramento
- **Credenciais**: URI apenas no `.env` (listado no `.gitignore`; só `.env.example` é versionado); `config/env.ts` centraliza a leitura; a URI nunca é impressa em logs; o handler de erros não retorna stack trace nem detalhes internos.
- **Validações/filtros permitidos**: whitelist de query params (`page, limit, ativo, categoriaId, tag, precoMaiorQue, precoMin, precoMax, estoqueMax, termo, disponivel, somenteComDescricao`); valores precisam ser strings (bloqueia `?campo[$op]=`); números/booleanos validados; `termo` com até 50 caracteres e regex escapada; body com whitelist de campos e rejeição de objetos em campos escalares; `express.json` limitado a 50kb; `helmet` e CORS restrito.
- **Usuário com privilégio mínimo** (exemplo para ambientes com autenticação):
  ```javascript
  db.getSiblingDB("admin").createUser({ user: "api_avaliacao", pwd: passwordPrompt(),
    roles: [{ role: "readWrite", db: "avaliacao_nosql_dsm" }] })
  ```
- **Explain** — `db.products.find({ ativo: true, preco: { $gte: 100, $lte: 1000 } }).explain("executionStats")`:

  | Plano | nReturned | executionTimeMillis | totalKeysExamined | totalDocsExamined |
  |---|---|---|---|---|
  | `IXSCAN ativo_1_preco_1` → `FETCH` | 6 | 0 | 6 | **6** |
  | `COLLSCAN` (forçado com `hint({$natural:1})`) | 6 | 0 | 0 | **18** |

  Com o índice composto `{ ativo: 1, preco: 1 }` (igualdade antes do intervalo — regra ESR) o MongoDB examina só as chaves/documentos que atendem ao filtro (razão examinados/retornados = 1). Sem índice, varre a coleção inteira; com milhares de documentos a diferença em tempo seria proporcional.

## 5. Backup e restauração
- **Comando de backup:**
  ```bash
  mongodump --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm" --out=./backup
  ```
  → `categories` (4 documentos) e `products` (18 documentos) exportados. A pasta `backup/` está no `.gitignore`.
- **Comando de restauração** (em outro banco de teste, nunca sobre produção):
  ```bash
  mongorestore --uri="mongodb://127.0.0.1:27017/avaliacao_nosql_dsm_restore" --drop ./backup/avaliacao_nosql_dsm
  ```
  → `22 document(s) restored successfully. 0 document(s) failed to restore.` (índices também restaurados).
- **Como confirmou a restauração:**
  ```javascript
  for (const d of ["avaliacao_nosql_dsm","avaliacao_nosql_dsm_restore"]) { const x = db.getSiblingDB(d);
    print(d, x.products.countDocuments(), x.categories.countDocuments(), x.products.getIndexes().length) }
  ```
  → ambos com **18 produtos, 4 categorias e 4 índices** em `products`.
