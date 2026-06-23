#!/usr/bin/env bash

set -euo pipefail

BASE_URL="${1:-${TASK_BASE_URL:-http://localhost:8080}}"
BASE_URL="${BASE_URL%/}"
API_URL="$BASE_URL/tasks"
TMP_DIR="$(mktemp -d)"
CREATED_ID=""

cleanup() {
  if [[ -n "$CREATED_ID" ]]; then
    curl -sS -o /dev/null -X DELETE "$API_URL/$CREATED_ID" || true
  fi
  rm -rf "$TMP_DIR"
}

trap cleanup EXIT

if ! command -v curl >/dev/null 2>&1; then
  printf 'Ошибка: для smoke test требуется curl.\n' >&2
  exit 1
fi

if ! command -v jq >/dev/null 2>&1; then
  printf 'Ошибка: для smoke test требуется jq.\n' >&2
  exit 1
fi

if [[ ! "$BASE_URL" =~ ^https?:// ]]; then
  printf 'Ошибка: base URL должен начинаться с http:// или https://.\n' >&2
  exit 1
fi

request() {
  local method="$1"
  local url="$2"
  local payload="${3:-}"

  : > "$TMP_DIR/headers"
  : > "$TMP_DIR/body"

  if [[ -n "$payload" ]]; then
    STATUS="$(curl -sS -D "$TMP_DIR/headers" -o "$TMP_DIR/body" -w '%{http_code}' \
      -X "$method" "$url" -H 'Content-Type: application/json' -d "$payload")"
  else
    STATUS="$(curl -sS -D "$TMP_DIR/headers" -o "$TMP_DIR/body" -w '%{http_code}' \
      -X "$method" "$url")"
  fi
}

expect_status() {
  local expected="$1"
  local label="$2"
  if [[ "$STATUS" != "$expected" ]]; then
    printf 'FAIL: %s: ожидался HTTP %s, получен %s\n' "$label" "$expected" "$STATUS" >&2
    cat "$TMP_DIR/body" >&2
    exit 1
  fi
  printf 'PASS: %-32s HTTP %s\n' "$label" "$STATUS"
}

request GET "$BASE_URL/health"
expect_status 200 'GET /health'
jq -e '.status == "UP"' "$TMP_DIR/body" >/dev/null

request GET "$API_URL"
expect_status 200 'GET /tasks'

request POST "$API_URL" '{"title":"Smoke test","description":"Created by smoke test","status":"TO_DO"}'
expect_status 201 'POST /tasks'
CREATED_ID="$(jq -er '.id' "$TMP_DIR/body")"

request GET "$API_URL/$CREATED_ID"
expect_status 200 'GET /tasks/{id}'

request PUT "$API_URL/$CREATED_ID" '{"title":"Updated smoke test","description":"Updated","status":"IN_PROGRESS"}'
expect_status 200 'PUT /tasks/{id}'
jq -e '.title == "Updated smoke test" and .status == "IN_PROGRESS"' "$TMP_DIR/body" >/dev/null

request POST "$API_URL" '{"title":""}'
expect_status 400 'POST /tasks invalid title'

request GET "$API_URL/9223372036854775807"
expect_status 404 'GET /tasks missing id'

request DELETE "$API_URL/$CREATED_ID"
expect_status 204 'DELETE /tasks/{id}'
CREATED_ID=""

printf '\nSmoke test для %s завершён успешно.\n' "$BASE_URL"
