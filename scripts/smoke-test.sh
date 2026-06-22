#!/usr/bin/env bash

set -euo pipefail

API_URL="${TASK_API_URL:-http://localhost:8080/tasks}"
COMPAT_API_URL="${TASK_COMPAT_API_URL:-http://localhost:8080/api/tasks}"
CONTEXT_API_URL="${TASK_CONTEXT_API_URL:-http://localhost:8080/api/context}"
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

request GET "$API_URL"
expect_status 200 'GET /tasks'

request GET "$COMPAT_API_URL"
expect_status 200 'GET /api/tasks'

request GET "$CONTEXT_API_URL/weather?lat=43.2389&lon=76.8897"
expect_status 200 'GET /api/context/weather'
jq -e '.available | type == "boolean"' "$TMP_DIR/body" >/dev/null

request GET "$CONTEXT_API_URL/holidays?country=KZ&year=2026"
expect_status 200 'GET /api/context/holidays'
jq -e '.available | type == "boolean"' "$TMP_DIR/body" >/dev/null

request POST "$API_URL" '{"title":"Smoke test","description":"Created by curl","status":"TO_DO"}'
expect_status 201 'POST /tasks'
CREATED_ID="$(jq -er '.id' "$TMP_DIR/body")"
LOCATION="$(awk 'tolower($1) == "location:" { gsub("\\r", "", $2); print $2 }' "$TMP_DIR/headers")"
if [[ "$LOCATION" != */tasks/"$CREATED_ID" ]]; then
  printf 'FAIL: POST /tasks: некорректный Location: %s\n' "$LOCATION" >&2
  exit 1
fi
printf 'PASS: %-32s %s\n' 'Location header' "$LOCATION"

request GET "$API_URL/$CREATED_ID"
expect_status 200 'GET /tasks/{id}'

request GET "$COMPAT_API_URL/$CREATED_ID"
expect_status 200 'GET /api/tasks/{id}'

request PUT "$COMPAT_API_URL/$CREATED_ID" '{"title":"Updated smoke test","description":"Updated","status":"IN_PROGRESS"}'
expect_status 200 'PUT /api/tasks/{id}'

request POST "$API_URL" '{"title":""}'
expect_status 400 'POST /tasks invalid title'

request GET "$API_URL/999999999"
expect_status 404 'GET /tasks missing id'

request DELETE "$API_URL/$CREATED_ID"
expect_status 204 'DELETE /tasks/{id}'
CREATED_ID=""

printf '\nSmoke test завершён успешно.\n'
