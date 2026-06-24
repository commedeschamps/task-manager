# Task Manager

> Full-stack приложение для управления задачами с production-like backend и Angular-интерфейсом в стиле **Pulse Rail**.

Task Manager поддерживает полный жизненный цикл задач: создание, редактирование, удаление, фильтрацию, группировку по статусам, календарное планирование, массовые действия и просмотр активности.

## Содержание

- [Технологии](#технологии)
- [Возможности](#возможности)
- [Модель задачи](#модель-задачи)
- [Backend API](#backend-api)
- [Авторизация и безопасность](#авторизация-и-безопасность)
- [Валидация и ошибки](#валидация-и-ошибки)
- [База данных](#база-данных)
- [Frontend и Pulse Rail UI](#frontend-и-pulse-rail-ui)
- [Контекстные функции](#контекстные-функции)
- [UX и доступность](#ux-и-доступность)
- [Тестирование](#тестирование)
- [Архитектура](#архитектура)
- [Roadmap](#roadmap)

## Технологии

| Слой | Технологии |
|---|---|
| Backend | Java 17, Spring Boot, Spring Data JPA, Spring Validation, Gradle |
| Frontend | Angular, TypeScript, RxJS, Reactive Forms, SCSS, Standalone Components |
| Database | PostgreSQL, Flyway, Hibernate Schema Validation |
| Infrastructure | Docker, Render, Vercel, Neon-ready configuration |

## Возможности

### Управление задачами

- Создание, просмотр, редактирование и удаление задач.
- Частичное обновление отдельных полей.
- Дублирование задач.
- Массовые операции.
- Группировка по статусам `TO_DO`, `IN_PROGRESS` и `DONE`.

### Поиск и фильтрация

- Фильтрация по статусу, приоритету, тегу и сроку.
- Полнотекстовый поиск.
- Сортировка и пагинация.
- Быстрые фильтры с количеством задач и активным состоянием.

### Рабочие экраны

- Task Board со статусными rails.
- Calendar с группировкой задач по срокам.
- Activity со сводными метриками и локальной историей действий.
- Command Palette и быстрые действия.

### Приватные аккаунты

- Регистрация и вход по username/password.
- Короткоживущий JWT access token и rotation refresh token.
- Каждый пользователь видит и изменяет только собственные задачи.
- Logout инвалидирует серверный refresh token.

## Модель задачи

| Поле | Назначение |
|---|---|
| `id` | Уникальный идентификатор |
| `title` | Название задачи |
| `description` | Подробное описание |
| `status` | `TO_DO`, `IN_PROGRESS` или `DONE` |
| `priority` | Приоритет задачи |
| `dueDate` | Срок выполнения |
| `tags` | Набор тегов |
| `createdAt` | Дата создания |
| `updatedAt` | Дата последнего изменения |
| `completedAt` | Дата завершения |

## Backend API

API доступен через два совместимых base path:

```text
/tasks
/api/tasks
```

### Основные endpoints

| Метод | Endpoint | Назначение |
|---|---|---|
| `GET` | `/tasks` | Получить список задач |
| `POST` | `/tasks` | Создать задачу |
| `GET` | `/tasks/{id}` | Получить задачу по ID |
| `PUT` | `/tasks/{id}` | Полностью обновить задачу |
| `PATCH` | `/tasks/{id}` | Частично обновить задачу |
| `DELETE` | `/tasks/{id}` | Удалить задачу |

Те же маршруты доступны через `/api/tasks`.

Дополнительно backend поддерживает:

- duplicate endpoint;
- bulk operations;
- фильтрацию, пагинацию и сортировку;
- health check;
- context endpoints для погоды и праздников.

## Авторизация и безопасность

Auth API расположен под `/api/auth`:

| Метод | Endpoint | Назначение |
|---|---|---|
| `POST` | `/api/auth/register` | Создать аккаунт и начать сессию |
| `POST` | `/api/auth/login` | Войти |
| `POST` | `/api/auth/refresh` | Выполнить rotation refresh token и получить новый access token |
| `POST` | `/api/auth/logout` | Инвалидировать refresh token и очистить cookie |
| `GET` | `/api/auth/me` | Получить текущего пользователя |

Username хранится в lowercase и принимает только латинские буквы, цифры, точку, дефис и подчёркивание. Пароли хранятся только как BCrypt hash. JWT содержит `sub`, `username`, `role`, `iat` и `exp`, но не содержит пароль, refresh token или данные задач. Access token живёт 15 минут по умолчанию и хранится frontend в `sessionStorage`. Сырой refresh token доступен только backend и браузеру через `HttpOnly` cookie; в PostgreSQL сохраняется только SHA-256 hash. При каждом refresh токен заменяется, а повторное использование старого токена инвалидирует его цепочку.

Все task endpoints требуют `Authorization: Bearer <accessToken>`. Поиск, фильтры, duplicate, bulk update, update и delete ограничены `user_id` текущего пользователя. Чужая задача возвращается как `404`, чтобы не раскрывать её существование.

### Переменные окружения

```env
JWT_SECRET=<strong-random-secret>
JWT_ACCESS_TTL_MINUTES=15
JWT_REFRESH_TTL_DAYS=14
AUTH_COOKIE_SECURE=true
AUTH_COOKIE_SAME_SITE=None
APP_CORS_ALLOWED_ORIGINS=https://task-manager-blush-xi.vercel.app
```

Сгенерировать секрет:

```bash
openssl rand -base64 64
```

Для локальной разработки установите `AUTH_COOKIE_SECURE=false` и `AUTH_COOKIE_SAME_SITE=Lax`. Реальные secrets не должны находиться в `.env.example`, frontend env или Vercel. Vercel получает только `BACKEND_API_URL`. CORS разрешает credentials только для явно перечисленных origins. CSRF session state отключён, потому что изменяющие задачи запросы используют Bearer token; refresh cookie ограничена auth path, `HttpOnly`, `Secure` в production и строгим CORS.

## Валидация и ошибки

Backend валидирует входные данные на уровне DTO:

- `title` обязателен и ограничен по длине;
- `description` ограничен по длине;
- `status` может быть опциональным;
- `priority` имеет значение по умолчанию;
- количество тегов и длина каждого тега ограничены.

Ошибки возвращаются в едином формате:

```json
{
  "timestamp": "...",
  "status": 400,
  "error": "Validation Failed",
  "message": "Request validation failed",
  "errors": {
    "title": "must not be blank"
  }
}
```

Обрабатываются ошибки валидации, отсутствующие задачи, некорректные enum-значения, нарушения целостности данных и непредвиденные исключения. Stack trace клиенту не возвращается.

## База данных

Схема PostgreSQL управляется через Flyway:

1. Создание основной таблицы задач.
2. Добавление тегов.
3. Усиление constraints и добавление индексов.
4. Создание пользователей.
5. Создание hashed refresh tokens.
6. Привязка существующих задач к отключённому legacy-пользователю и добавление обязательного owner.
7. Миграция email-based аккаунтов на уникальные username и удаление устаревших auth-полей.

Hibernate работает в режиме проверки схемы:

```properties
spring.jpa.hibernate.ddl-auto=validate
```

Приложение не изменяет production-схему неявно: структура базы определяется миграциями, после чего Hibernate проверяет её соответствие entity-модели.

## Frontend и Pulse Rail UI

Angular-приложение построено вокруг трёх горизонтальных статусных rails:

```text
TO DO  →  IN PROGRESS  →  DONE
```

Каждый rail содержит цветовой блок статуса, счётчик, список задач и компактное пустое состояние. Строка задачи показывает:

- checkbox и status marker;
- название и описание;
- priority badge;
- срок выполнения;
- теги;
- меню действий.

Основные элементы интерфейса:

- левый sidebar;
- верхняя панель с поиском и быстрыми действиями;
- quick add и task dialog;
- filters, calendar и activity screens;
- command palette;
- loading, empty и error states;
- адаптивная mobile-компоновка.

### Calendar

Календарь распределяет задачи по секциям:

- сегодня;
- завтра;
- на этой неделе;
- позже;
- без даты;
- просрочено.

При группировке учитываются `dueDate`, праздники и выходные.

### Activity

Activity screen содержит summary metrics, timeline, фильтры активности, empty state и отдельную mobile-вкладку. Текущая история действий хранится локально в browser session.

## Контекстные функции

### Weather Context

Геопозиция браузера запрашивается только после явного нажатия пользователя. Координаты передаются backend исключительно в `GET /api/context/weather?lat=&lon=`, не сохраняются в PostgreSQL и не пишутся в обычные application logs. Выбранная локация живёт только в текущей browser session и может быть сброшена из weather card.

Если пользователь не разрешил геопозицию, компактный city picker выполняет поиск через `GET /api/context/geocode?q=`. Open-Meteo Weather и Geocoding вызываются только через backend, не требуют API key и имеют graceful fallback: недоступность context API не блокирует работу с задачами.

### Holiday Context

Backend загружает список праздников для календаря. Frontend показывает holiday/weekend markers и badges у задач.

> Сбой внешнего context API не блокирует Task Manager: задачи продолжают загружаться и оставаться доступными для редактирования.

## UX и доступность

- Responsive layout и компактный mobile-режим.
- Состояния `hover`, `focus`, `active` и `focus-visible`.
- Keyboard shortcuts и command palette.
- Управление фокусом в диалогах.
- Loading, fallback, empty и graceful error states.
- Быстрое создание, редактирование, удаление и дублирование.
- Смена статуса, массовый выбор и фильтрация.

## Тестирование

Backend-тесты покрывают controller- и service-слои:

- CRUD и частичное обновление;
- validation errors;
- missing ID и enum errors;
- service logic и mapping;
- фильтрацию.
- регистрацию, duplicate username, login и refresh rotation;
- безопасную cookie-конфигурацию и logout revocation;
- ownership и user-scoped bulk operations.

Smoke test использует случайный username и проверяет deployed или локальный backend по HTTP:

- health endpoint;
- register, logout, login и Bearer access;
- защищённый полный CRUD;
- ответ `401` без access token;
- validation response `400`;
- missing ID response `404`.

## Архитектура

```text
rest-task/
├── src/main/java/...       # Spring Boot backend
│   ├── controller
│   ├── service
│   ├── repository
│   ├── dto
│   ├── entity
│   ├── exception
│   └── config
├── src/main/resources/
│   └── db/migration        # Flyway migrations
├── frontend/src/app/       # Angular frontend
│   ├── core
│   └── features
│       ├── auth
│       └── tasks
└── scripts                 # Dev и smoke-test scripts
```

Backend использует классическое разделение на controller, service, repository, DTO и entity. Frontend организован по feature-first принципу: core models/services и изолированные task-компоненты.

## Roadmap

- [ ] Добавить persistent backend activity history.
- [ ] Добавить Testcontainers для проверки миграций на чистой PostgreSQL-схеме.
- [ ] Добавить persistent или TTL cache для Holiday Context при масштабировании.
- [ ] Расширить observability внешних context API.
