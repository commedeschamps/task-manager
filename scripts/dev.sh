#!/usr/bin/env bash

set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_PID=""
FRONTEND_PID=""

stop_process() {
  local pid="$1"
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
    pkill -TERM -P "$pid" 2>/dev/null || true
    kill -TERM "$pid" 2>/dev/null || true
  fi
}

cleanup() {
  trap - INT TERM EXIT
  printf '\nОстанавливаю Task Manager...\n'
  stop_process "$FRONTEND_PID"
  stop_process "$BACKEND_PID"
  wait "$FRONTEND_PID" 2>/dev/null || true
  wait "$BACKEND_PID" 2>/dev/null || true
}

handle_signal() {
  cleanup
  exit 130
}

trap handle_signal INT TERM
trap cleanup EXIT

if [[ ! -x "$ROOT_DIR/gradlew" ]]; then
  printf 'Ошибка: не найден исполняемый gradlew в %s\n' "$ROOT_DIR" >&2
  exit 1
fi

if [[ ! -d "$ROOT_DIR/frontend/node_modules" ]]; then
  printf 'Ошибка: frontend-зависимости не установлены. Выполните: cd frontend && npm install\n' >&2
  exit 1
fi

printf 'Запускаю Task Manager с локальным PostgreSQL...\n'
printf 'Backend:  http://localhost:8080\n'
printf 'Frontend: http://127.0.0.1:4200\n'
printf 'Остановка: Ctrl+C\n\n'

(
  cd "$ROOT_DIR"
  SPRING_PROFILES_ACTIVE=dev SPRING_DOCKER_COMPOSE_ENABLED=false ./gradlew bootRun
) &
BACKEND_PID=$!

(
  cd "$ROOT_DIR/frontend"
  npm start
) &
FRONTEND_PID=$!

while kill -0 "$BACKEND_PID" 2>/dev/null && kill -0 "$FRONTEND_PID" 2>/dev/null; do
  sleep 1
done

if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
  printf '\nBackend завершился. Останавливаю frontend.\n' >&2
else
  printf '\nFrontend завершился. Останавливаю backend.\n' >&2
fi

exit 1
