# Task Manager

Full-stack Task Manager: Java 17, Spring Boot, PostgreSQL, Flyway и Angular. Backend публикует совместимые API `/tasks` и `/api/tasks`, frontend реализует Pulse Rail UI с фильтрами, массовыми действиями, тегами, календарём и контекстом погоды/праздников.

## Local run

Требования: Java 17, Node.js/npm и PostgreSQL.

Одной командой после установки frontend-зависимостей:

```bash
cd frontend && npm install && cd ..
./scripts/dev.sh
```

Или раздельно:

```bash
SPRING_PROFILES_ACTIVE=dev SPRING_DOCKER_COMPOSE_ENABLED=false ./gradlew bootRun
```

```bash
cd frontend
npm start
```

Backend будет доступен на `http://localhost:8080`, frontend — на `http://127.0.0.1:4200`. Dev server проксирует `/api` на backend через `frontend/proxy.conf.json`.

## Local PostgreSQL setup

Создайте локальные роль и БД, если они ещё не существуют:

```bash
psql -U postgres -d postgres -c "CREATE USER task_user WITH PASSWORD 'task_password';"
psql -U postgres -d postgres -c "CREATE DATABASE task_manager OWNER task_user;"
psql -U postgres -d task_manager -c "GRANT ALL ON SCHEMA public TO task_user;"
```

Профиль `dev` использует эти значения по умолчанию. Их можно переопределить через `DB_URL`, `DB_USER` и `DB_PASSWORD`. Для старой локальной схемы включён Flyway baseline с версии 1.

Для чистого пересоздания dev-БД:

```bash
psql -U postgres -d postgres -c "DROP DATABASE task_manager;"
psql -U postgres -d postgres -c "CREATE DATABASE task_manager OWNER task_user;"
psql -U postgres -d task_manager -c "GRANT ALL ON SCHEMA public TO task_user;"
```

## Deploy database to Neon

1. Создайте проект и пустую PostgreSQL database в Neon.
2. Возьмите host, database, user и password из Neon connection details.
3. Преобразуйте URL в JDBC-формат, сохранив SSL:

```env
DB_URL=jdbc:postgresql://<neon-host>/<database>?sslmode=require
DB_USER=<neon-user>
DB_PASSWORD=<neon-password>
```

Не добавляйте реальные значения в Git. Production-профиль отключает Flyway baseline, поэтому на чистой Neon БД последовательно применяются `V1__init_tasks.sql`, `V2__add_task_tags.sql` и `V3__harden_task_constraints.sql`; затем Hibernate проверяет схему в режиме `validate`.

## Backend deploy on Render

Вариант через dashboard:

1. Создайте **Web Service** и подключите GitHub repository.
2. Выберите runtime **Docker** и root directory — корень проекта.
3. Render использует корневой `Dockerfile`; frontend в backend image не собирается.
4. Добавьте production variables из раздела ниже.
5. Укажите health check path `/health`.
6. После деплоя проверьте `GET https://<backend-domain>/tasks` и `POST https://<backend-domain>/tasks`.

В репозитории также есть `render.yaml`. Секретные значения для полей с `sync: false` задаются только в Render dashboard. Render передаёт порт через `PORT`, Spring Boot читает его автоматически.

Локальная проверка container image:

```bash
docker build -t task-manager-backend .
docker run --rm -p 8080:8080 --env-file .env task-manager-backend
```

## Deploy frontend to Vercel

1. Импортируйте тот же GitHub repository в Vercel.
2. Укажите root directory `frontend`.
3. Build command: `npm run build`.
4. Output directory: `dist/task-manager-pulse-rail/browser`.
5. Добавьте build environment variable:

```env
BACKEND_API_URL=https://<backend-domain>
```

URL указывается без `/api` и без завершающего `/`. Перед production build скрипт создаёт Angular environment с `${BACKEND_API_URL}/api/tasks` и `${BACKEND_API_URL}/api/context`. Если переменная отсутствует на Vercel, build завершается с понятной ошибкой; localhost в production bundle не подставляется.

`frontend/vercel.json` задаёт Angular output и SPA fallback. Локальный proxy не изменён. После получения Vercel domain добавьте его в `APP_CORS_ALLOWED_ORIGINS` backend-сервиса и выполните redeploy backend.

## Environment variables

Backend production variables:

```env
SPRING_PROFILES_ACTIVE=prod
SPRING_DOCKER_COMPOSE_ENABLED=false
PORT=8080
DB_URL=jdbc:postgresql://<neon-host>/<database>?sslmode=require
DB_USER=<neon-user>
DB_PASSWORD=<neon-password>
APP_CORS_ALLOWED_ORIGINS=https://<frontend-domain>.vercel.app,http://localhost:4200,http://127.0.0.1:4200
```

Frontend build variable:

```env
BACKEND_API_URL=https://<backend-domain>
```

Шаблон backend-переменных находится в `.env.example` и не содержит реальных credentials. Production-профиль не имеет local database defaults: без `DB_URL`, `DB_USER`, `DB_PASSWORD` и `APP_CORS_ALLOWED_ORIGINS` приложение не стартует.

## API

Основные маршруты доступны на обоих base path:

```text
GET    /tasks
POST   /tasks
GET    /tasks/{id}
PUT    /tasks/{id}
PATCH  /tasks/{id}
DELETE /tasks/{id}

GET    /api/tasks
POST   /api/tasks
GET    /api/tasks/{id}
PUT    /api/tasks/{id}
PATCH  /api/tasks/{id}
DELETE /api/tasks/{id}
```

Дополнительно доступны duplicate/bulk operations, фильтры `status`, `priority`, `tag`, `q`, `due`, пагинация, а также `/api/context/weather` и `/api/context/holidays`. Render health check: `GET /health` → `{"status":"UP"}`.

## Smoke test

Требуются `curl` и `jq`. Скрипт принимает backend base URL без `/tasks`:

```bash
./scripts/smoke-test.sh http://localhost:8080
./scripts/smoke-test.sh https://<backend-domain>
```

Он проверяет health, полный CRUD через `/tasks`, validation `400` и missing id `404`, а временную задачу удаляет даже при ранней ошибке.

## Build checks

```bash
./gradlew test
```

```bash
cd frontend
BACKEND_API_URL=https://example.invalid npm run build
npm run typecheck
```

```bash
docker build -t task-manager-backend .
```

## Troubleshooting

- `Could not resolve placeholder DB_URL`: проверьте `SPRING_PROFILES_ACTIVE=prod` и все обязательные backend variables.
- Neon connection/SSL error: JDBC URL должен начинаться с `jdbc:postgresql://` и содержать `sslmode=require`.
- Flyway validation error: используйте пустую Neon schema; не создавайте таблицы вручную перед первым запуском.
- CORS error в браузере: добавьте точный Vercel origin без path в `APP_CORS_ALLOWED_ORIGINS` и redeploy backend.
- Vercel build сообщает о `BACKEND_API_URL`: добавьте переменную для Production и Preview environments.
- Angular route возвращает 404 после refresh: проверьте, что Vercel использует `frontend/vercel.json` и output directory `dist/task-manager-pulse-rail/browser`.
- Render health check не проходит: откройте `/health`, проверьте `PORT` и startup logs приложения.

## Known TODO

- Добавить автоматическую clean-schema PostgreSQL/Flyway проверку через Testcontainers.
- Добавить persistent/TTL cache для holiday context при горизонтальном масштабировании backend.
- Добавить отдельный backend endpoint для activity history.
