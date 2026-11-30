#!/usr/bin/env bash
# Roteiro de testes E2E — imprime requisição e resposta.
# Uso: bash scripts/testes-e2e.sh [baseUrl]   (padrão http://localhost:3000; requer API rodando e seed aplicado)
B=${1:-http://localhost:3000}
req() { echo; echo "### $1 $2 ${3:-}"; if [ -n "${3:-}" ]; then curl -s -X "$1" "$B$2" -H 'Content-Type: application/json' -d "$3"; else curl -s -X "$1" "$B$2"; fi; echo; }
CAT=$(mongosh --quiet mongodb://127.0.0.1:27017/avaliacao_nosql_dsm --eval 'db.categories.findOne({nome:"Periféricos"})._id.toString()')
echo "categoriaId Periféricos = $CAT"
req GET /api/health
req POST /api/products "{\"nome\":\"Monitor 27\",\"descricao\":\"Monitor QHD\",\"preco\":1499.9,\"estoque\":4,\"ativo\":true,\"categoriaId\":\"$CAT\",\"tags\":[\"Monitor\",\"QHD\"]}"
ID=$(curl -s "$B/api/products?termo=monitor%2027" | sed -E 's/.*"items":\[\{"_id":"([a-f0-9]+)".*/\1/')
req POST /api/products "{\"nome\":\"Sem descricao\",\"preco\":10,\"estoque\":1,\"categoriaId\":\"$CAT\"}"
req POST /api/products "{\"nome\":\"Negativo\",\"preco\":-5,\"estoque\":-1,\"categoriaId\":\"$CAT\"}"
req POST /api/products "{\"nome\":\"Injecao\",\"preco\":{\"\$gt\":0},\"estoque\":1,\"categoriaId\":\"$CAT\"}"
req POST /api/products "{\"nome\":\"Extra\",\"preco\":1,\"estoque\":1,\"categoriaId\":\"$CAT\",\"isAdmin\":true}"
req GET /api/products/$ID
req GET /api/products/123
req GET /api/products/000000000000000000000000
req GET "/api/products?ativo=true&limit=3"
req GET "/api/products?precoMaiorQue=1000&limit=3"
req GET "/api/products?estoqueMax=5&limit=3"
req GET "/api/products?precoMin=100&precoMax=300"
req GET "/api/products?termo=NOTE"
req GET "/api/products?termo=.*"
req GET "/api/products?disponivel=true&precoMin=50&precoMax=250"
req GET "/api/products?disponivel=false"
req GET "/api/products?somenteComDescricao=false"
req GET "/api/products?preco%5B%24gt%5D=0"
req GET "/api/products?page=2&limit=999"
req GET "/api/products?page=0"
req PATCH /api/products/$ID '{"preco":1399.9,"descricao":"Monitor QHD atualizado","estoqueDelta":-2}'
req PATCH /api/products/$ID '{"estoqueDelta":-100}'
req PATCH /api/products/$ID '{"estoqueDelta":5}'
req DELETE /api/products/$ID
req GET /api/reports/stock-by-category
