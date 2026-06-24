#!/usr/bin/env bash

set -euo pipefail

BASE_URL="${1:-${TASK_BASE_URL:-http://localhost:8080}}"
BASE_URL="${BASE_URL%/}"
API_URL="$BASE_URL/api/tasks"
AUTH_URL="$BASE_URL/api/auth"
TMP_DIR="$(mktemp -d)"
COOKIE_JAR="$TMP_DIR/cookies"
CREATED_ID=""
ACCESS_TOKEN=""
USERNAME="smoke_$(date +%s)_$RANDOM"
PASSWORD="Smoke-$RANDOM-Task9"

cleanup() {
  if [[ -n "$CREATED_ID" && -n "$ACCESS_TOKEN" ]]; then
    curl -sS -o /dev/null -X DELETE "$API_URL/$CREATED_ID" -H "Authorization: Bearer $ACCESS_TOKEN" || true
  fi
  curl -sS -o /dev/null -X POST "$AUTH_URL/logout" -b "$COOKIE_JAR" || true
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

for command in curl jq openssl; do
  if ! command -v "$command" >/dev/null 2>&1; then
    printf 'Ошибка: для smoke test требуется %s.\n' "$command" >&2
    exit 1
  fi
done

if [[ ! "$BASE_URL" =~ ^https?:// ]]; then
  printf 'Ошибка: base URL должен начинаться с http:// или https://.\n' >&2
  exit 1
fi

request() {
  local method="$1"
  local url="$2"
  local payload="${3:-}"
  local authenticated="${4:-false}"
  local args=(-sS -D "$TMP_DIR/headers" -o "$TMP_DIR/body" -w '%{http_code}' -X "$method" "$url" -b "$COOKIE_JAR" -c "$COOKIE_JAR")
  if [[ "$authenticated" == "true" ]]; then args+=(-H "Authorization: Bearer $ACCESS_TOKEN"); fi
  if [[ -n "$payload" ]]; then args+=(-H 'Content-Type: application/json' -d "$payload"); fi
  STATUS="$(curl "${args[@]}")"
}

expect_status() {
  local expected="$1"
  local label="$2"
  if [[ "$STATUS" != "$expected" ]]; then
    printf 'FAIL: %s: ожидался HTTP %s, получен %s\n' "$label" "$expected" "$STATUS" >&2
    cat "$TMP_DIR/body" >&2
    exit 1
  fi
  printf 'PASS: %-36s HTTP %s\n' "$label" "$STATUS"
}

request GET "$BASE_URL/health"
expect_status 200 'GET /health'

request POST "$AUTH_URL/register" "{\"username\":\"$USERNAME\",\"password\":\"$PASSWORD\"}"
expect_status 200 'POST /api/auth/register'
jq -e '.accessToken and .user.username' "$TMP_DIR/body" >/dev/null

request POST "$AUTH_URL/logout"
expect_status 204 'POST /api/auth/logout'

request POST "$AUTH_URL/login" "{\"username\":\"$USERNAME\",\"password\":\"$PASSWORD\"}"
expect_status 200 'POST /api/auth/login'
ACCESS_TOKEN="$(jq -er '.accessToken' "$TMP_DIR/body")"
JWT_PAYLOAD="$(printf '%s' "$ACCESS_TOKEN" | cut -d. -f2 | tr '_-' '/+')"
case $((${#JWT_PAYLOAD} % 4)) in
  2) JWT_PAYLOAD="${JWT_PAYLOAD}==" ;;
  3) JWT_PAYLOAD="${JWT_PAYLOAD}=" ;;
esac
JWT_PAYLOAD="$(printf '%s' "$JWT_PAYLOAD" | openssl base64 -d -A)"
jq -e --arg username "$USERNAME" '.username == $username and has("email") == false' <<< "$JWT_PAYLOAD" >/dev/null

request GET "$AUTH_URL/me"
expect_status 401 'GET /api/auth/me without token'

request GET "$AUTH_URL/me" '' true
expect_status 200 'GET /api/auth/me with token'
jq -e --arg username "$USERNAME" '.username == $username and has("email") == false' "$TMP_DIR/body" >/dev/null

request GET "$API_URL"
expect_status 401 'GET /api/tasks without token'

request POST "$API_URL" '{"title":"Smoke test","description":"Created by smoke test","status":"TO_DO"}' true
expect_status 201 'POST /api/tasks with token'
CREATED_ID="$(jq -er '.id' "$TMP_DIR/body")"

request GET "$API_URL" '' true
expect_status 200 'GET /api/tasks with token'

request GET "$API_URL/$CREATED_ID" '' true
expect_status 200 'GET /api/tasks/{id}'

request PUT "$API_URL/$CREATED_ID" '{"title":"Updated smoke test","description":"Updated","status":"IN_PROGRESS"}' true
expect_status 200 'PUT /api/tasks/{id}'
jq -e '.title == "Updated smoke test" and .status == "IN_PROGRESS"' "$TMP_DIR/body" >/dev/null

request POST "$API_URL" '{"title":""}' true
expect_status 400 'POST /api/tasks invalid title'

request GET "$API_URL/9223372036854775807" '' true
expect_status 404 'GET /api/tasks missing id'

request DELETE "$API_URL/$CREATED_ID" '' true
expect_status 204 'DELETE /api/tasks/{id}'
CREATED_ID=""

printf '\nAuth smoke test для %s завершён успешно. Пользователь: %s\n' "$BASE_URL" "$USERNAME"
