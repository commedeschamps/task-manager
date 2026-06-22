# Task Manager

## О проекте

Task Manager - full-stack приложение для управления задачами. Backend предоставляет REST API на Spring Boot, frontend в `frontend/` реализует Angular-интерфейс Pulse Rail с доской задач по статусам, быстрыми фильтрами, command center, инспектором задачи, календарём, активностью, импортом и экспортом.

## Стек

- Backend: Java 17, Spring Boot, Spring Web, Spring Data JPA, Validation, PostgreSQL.
- Database migrations: Flyway.
- Frontend: Angular, Angular CDK, RxJS, date-fns, Lucide icons.
- UI: Pulse Rail, русская локализация с rail-лейблами `TO DO`, `IN PROGRESS`, `DONE`.

## Возможности

- CRUD задач через `/api/tasks` и совместимый учебный маршрут `/tasks`.
- Статусы `TO_DO`, `IN_PROGRESS`, `DONE`.
- Приоритеты `LOW`, `MEDIUM`, `HIGH`.
- `dueDate`, теги (до 8), `createdAt`, `updatedAt`, `completedAt`.
- Автоматическая установка `completedAt` при переходе в `DONE` и очистка при возврате из `DONE`.
- Lazy search, saved views, фильтры и сортировка.
- Command center для быстрого создания, поиска задач и перехода по views.
- Inspector drawer для редактирования выбранной задачи.
- Agenda calendar и activity timeline.
- Контекст дня: погода Open-Meteo, праздники Nager.Date и аккуратные hints для задач вне дома.
- Holiday/Weekend badges, календарные markers и быстрый фильтр задач на нерабочие дни.
- Drag-drop между rails и альтернативные действия через меню задачи.
- Quick add, дублирование, пошаговое изменение статуса и undo удаления.
- Массовый выбор со сменой статуса/приоритета, добавлением тега и удалением.
- Комбинируемые фильтры сохраняются в URL query params.
- JSON import/export.
- Keyboard shortcuts и доступные подписи для icon buttons.

## Backend setup

Основной dev-сценарий использует локальный PostgreSQL и не требует Docker. Создайте пользователя и БД (команду `CREATE USER` выполняйте только если роль ещё не существует):

```bash
psql -U postgres -d postgres -c "CREATE USER task_user WITH PASSWORD 'task_password';"
psql -U postgres -d postgres -c "CREATE DATABASE task_manager OWNER task_user;"
psql -U postgres -d task_manager -c "GRANT ALL ON SCHEMA public TO task_user;"
```

По умолчанию приложение использует:

```text
DB_URL=jdbc:postgresql://localhost:5432/task_manager
DB_USER=task_user
DB_PASSWORD=task_password
```

Backend читает переменные окружения `DB_URL`, `DB_USER`, `DB_PASSWORD` и `SPRING_DOCKER_COMPOSE_ENABLED`. Значения выше используются по умолчанию.

Запуск backend:

```bash
SPRING_DOCKER_COMPOSE_ENABLED=false ./gradlew bootRun
```

При старте Flyway применяет миграции, после чего Hibernate проверяет схему через `ddl-auto: validate`.
Для старой dev-БД без `flyway_schema_history` включён baseline с версии 1; Flyway применит V2+ поверх существующей таблицы `tasks`. Для полностью воспроизводимой проверки используйте сброс БД ниже.

## Frontend setup

```bash
cd frontend
npm install
npm start
```

Откройте `http://127.0.0.1:4200/`.

Angular dev server проксирует `/api` на `http://localhost:8080` через `frontend/proxy.conf.json`.

## API

Оба base path обслуживаются одним controller и имеют одинаковое поведение:

```text
GET    /api/tasks
POST   /api/tasks
GET    /api/tasks/{id}
PUT    /api/tasks/{id}
PATCH  /api/tasks/{id}
PATCH  /api/tasks/{id}/status
PATCH  /api/tasks/{id}/priority
POST   /api/tasks/{id}/duplicate
PATCH  /api/tasks/bulk
DELETE /api/tasks/{id}

POST   /tasks
GET    /tasks
GET    /tasks/{id}
PUT    /tasks/{id}
DELETE /tasks/{id}
```

`GET /tasks` поддерживает `status`, `priority`, `tag`, `q`, `due`, `page`, `size`, `sort`. Допустимые `due`: `today`, `overdue`, `week`, `none`; максимальный `size` — 100.

Пример создания:

```bash
curl -i -X POST http://localhost:8080/api/tasks \
  -H "Content-Type: application/json" \
  -d '{
    "title": "First task",
    "description": "Task description",
    "status": "TO_DO",
    "priority": "HIGH",
    "dueDate": "2026-06-20",
    "tags": ["frontend", "angular"]
  }'
```

Пример фильтрации:

```bash
curl -i "http://localhost:8080/api/tasks?status=TO_DO&priority=HIGH&tag=frontend&q=angular&due=overdue&page=0&size=10&sort=createdAt,desc"
```

### Weather и Holiday Context

Внешние API вызываются только backend-ом: Angular не обращается к Open-Meteo или Nager.Date напрямую. API keys не нужны. Для внешних запросов настроены connect/read timeout; при недоступности провайдера endpoint отвечает `200` со значением `available: false`, поэтому задачи и интерфейс продолжают работать.

```text
GET /api/context/weather?lat={latitude}&lon={longitude}
GET /context/weather?lat={latitude}&lon={longitude}
GET /api/context/holidays?country={ISO-2}&year={year}
GET /context/holidays?country={ISO-2}&year={year}
```

Успешные holiday-ответы кэшируются в памяти приложения по стране и году.

Проверка для Алматы и Казахстана:

```bash
curl "http://localhost:8080/api/context/weather?lat=43.2389&lon=76.8897"
curl "http://localhost:8080/api/context/holidays?country=KZ&year=2026"
```

## Горячие клавиши

```text
/ - поиск
Cmd/Ctrl + K - быстрое действие
Cmd/Ctrl + Enter - сохранить
Esc - закрыть окно
? - горячие клавиши
```

## Импорт и экспорт

Экспорт сохраняет текущий список задач в JSON.

Импорт принимает `.json` файл со списком задач. Для каждой задачи используются поля `title`, `description`, `status`, `priority`, `dueDate`; некорректные или пустые элементы пропускаются.

## Database migrations

Схема управляется Flyway:

```text
src/main/resources/db/migration/V1__init_tasks.sql
src/main/resources/db/migration/V2__add_task_tags.sql
src/main/resources/db/migration/V3__harden_task_constraints.sql
```

Hibernate настроен на `ddl-auto: validate`, поэтому приложение проверяет соответствие entity и схемы вместо автоматического изменения таблиц.

### Сброс dev-БД

Если локальная схема устарела, пересоздайте БД. Следующий запуск backend применит все Flyway migrations с нуля:

```bash
psql -U postgres -d postgres -c "DROP DATABASE task_manager;"
psql -U postgres -d postgres -c "CREATE DATABASE task_manager;"
psql -U postgres -d postgres -c "GRANT ALL PRIVILEGES ON DATABASE task_manager TO task_user;"
psql -U postgres -d task_manager -c "GRANT ALL ON SCHEMA public TO task_user;"
```

## Известные TODO

- Автоматизировать clean-schema PostgreSQL/Flyway проверку через Testcontainers; сейчас этот сценарий подтверждён вручную на отдельной локальной схеме.
- Добавить persistent/TTL cache для holiday context, если приложение будет запускаться в нескольких экземплярах.
- Activity хранится локально в текущей browser-сессии и пока не имеет отдельного backend endpoint.
- Bulk delete удаляет сразу после подтверждения; восстановление нескольких задач отдельной операцией не реализовано.

## Запуск локально

### Одной командой

При запущенном локальном PostgreSQL и установленных frontend-зависимостях:

```bash
./scripts/dev.sh
```

Скрипт отключает Spring Docker Compose auto-start, запускает оба приложения и корректно завершает их по `Ctrl+C`:

```text
Backend:  http://localhost:8080
Frontend: http://127.0.0.1:4200
```

Alias для текущей shell-сессии:

```bash
alias taskmanager='cd /Users/rakhman/IdeaProjects/rest-task && ./scripts/dev.sh'
```

Чтобы сохранить alias в `~/.zshrc`, выполните вручную:

```bash
echo "alias taskmanager='cd /Users/rakhman/IdeaProjects/rest-task && ./scripts/dev.sh'" >> ~/.zshrc
source ~/.zshrc
```

Скрипт не меняет `~/.zshrc` автоматически.

### Раздельный запуск

В одном терминале:

```bash
SPRING_DOCKER_COMPOSE_ENABLED=false ./gradlew bootRun
```

В другом терминале:

```bash
cd frontend
npm install
npm start
```

## Проверка сборки

Backend:

```bash
./gradlew clean build
```

Backend unit/controller tests:

```bash
./gradlew test
```

## API smoke test

При запущенном backend и установленных `curl` и `jq`:

```bash
./scripts/smoke-test.sh
```

Скрипт проверяет CRUD, `Location`, совместимость `/tasks` и `/api/tasks`, context endpoints, validation `400` и missing id `404`. Временная задача удаляется автоматически. Для другого адреса используйте `TASK_API_URL`, `TASK_COMPAT_API_URL` и `TASK_CONTEXT_API_URL`.

Frontend:

```bash
cd frontend
npm run build
```

Также можно проверить frontend typecheck:

```bash
cd frontend
npm run typecheck
```
