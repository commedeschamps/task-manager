# Task Manager

## О проекте

Task Manager - full-stack приложение для управления задачами. Backend предоставляет REST API на Spring Boot, frontend в `frontend/` реализует Angular-интерфейс Pulse Rail с доской задач по статусам, быстрыми фильтрами, command center, инспектором задачи, календарём, активностью, импортом и экспортом.

## Стек

- Backend: Java 17, Spring Boot, Spring Web, Spring Data JPA, Validation, PostgreSQL.
- Database migrations: Flyway.
- Frontend: Angular, Angular CDK, RxJS, date-fns, Lucide icons.
- UI: Pulse Rail, русская локализация с rail-лейблами `TO DO`, `IN PROGRESS`, `DONE`.

## Возможности

- CRUD задач через `/api/tasks`.
- Статусы `TO_DO`, `IN_PROGRESS`, `DONE`.
- Приоритеты `LOW`, `MEDIUM`, `HIGH`.
- `dueDate`, `createdAt`, `updatedAt`, `completedAt`.
- Автоматическая установка `completedAt` при переходе в `DONE` и очистка при возврате из `DONE`.
- Lazy search, saved views, фильтры и сортировка.
- Command center для быстрого создания, поиска задач и перехода по views.
- Inspector drawer для редактирования выбранной задачи.
- Agenda calendar и activity timeline.
- Drag-drop между rails и альтернативные действия через меню задачи.
- JSON import/export.
- Keyboard shortcuts и доступные подписи для icon buttons.

## Backend setup

Поднимите PostgreSQL:

```bash
docker-compose up -d
```

По умолчанию приложение использует:

```text
DB_URL=jdbc:postgresql://localhost:5432/task_manager
DB_USER=task_user
DB_PASSWORD=task_password
```

Эти значения можно переопределить переменными окружения.

Запуск backend:

```bash
./gradlew bootRun
```

## Frontend setup

```bash
cd frontend
npm install
npm start
```

Откройте `http://127.0.0.1:4200/`.

Angular dev server проксирует `/api` на `http://localhost:8080` через `frontend/proxy.conf.json`.

## API

```text
GET    /api/tasks
POST   /api/tasks
GET    /api/tasks/{id}
PUT    /api/tasks/{id}
PATCH  /api/tasks/{id}/status
PATCH  /api/tasks/{id}/priority
DELETE /api/tasks/{id}
```

Пример создания:

```bash
curl -i -X POST http://localhost:8080/api/tasks \
  -H "Content-Type: application/json" \
  -d '{
    "title": "First task",
    "description": "Task description",
    "status": "TO_DO",
    "priority": "HIGH",
    "dueDate": "2026-06-20"
  }'
```

Пример фильтрации:

```bash
curl -i "http://localhost:8080/api/tasks?status=TO_DO&page=0&size=10&sort=createdAt,desc"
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
```

Hibernate настроен на `ddl-auto: validate`, поэтому приложение проверяет соответствие entity и схемы вместо автоматического изменения таблиц.

## Запуск локально

В одном терминале:

```bash
docker-compose up -d
./gradlew bootRun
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

