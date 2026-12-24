# Dev Log

Short entries: what was done / what was learned / what's next.
(Working language: Ukrainian — це внутрішній журнал.)

## 2026-07-05 — Репозиторій створено, Chat 01 закрито, старт Фази 0

**Зроблено:**
- Імпортовано майстер-план із проєкту Homies (Claude): `docs/PROJECT_CHARTER.md` (v1.0).
- Створено monorepo `homies/` за структурою charter §7, адаптованою під рішення про **модульний моноліт** (`backend/` замість `services/*`).
- **Закрито Chat 01 (System Design & Contracts):** написано 6 ADR (`docs/adr/`) — модульний моноліт, гроші в мінорних одиницях, PostgreSQL+PostGIS, подієва інтеграція, contract-first API + Spectral, monorepo/trunk-based.
- Відтворено контракти: OpenAPI 3.1 (auth, listings, booking) + AsyncAPI 3.0 (16 подій, 5 каналів) + `.spectral.yaml` з документованою політикою.
- Walking skeleton: FastAPI-моноліт із `/healthz`, тест, Dockerfile, `docker-compose` (Postgres+PostGIS, Redis, Meilisearch, NATS), `Makefile` (`make up`), CI (GitHub Actions: lint+test+валідація контрактів).

**Вивчено/зафіксовано:**
- Bounded contexts ≠ одиниці деплою — мікросервісність відкладена свідомо (ADR-0001).
- Split "policy vs facts" для календаря доступності (як графік роботи vs журнал бронювань).

**Верифікація стека:**
- [x] `make up` end-to-end: усі 5 контейнерів піднялись, `GET /healthz` → 200 `{"status":"ok","env":"local"}`.
- ⚠️ На машині лишився старий контейнер `homies-postgres` (створений раніше, тримає порт 5432 хоста) — новий `db` працює у внутрішній мережі compose, але з хоста на 5432 відповідає старий. Вирішити: або видалити старий контейнер, або змінити мапінг порту в `ops/docker-compose.yml`.

## 2026-07-05 (пізніше) — Пакет бізнес-архітектури (Chat 13/01-розширення)

**Зроблено:** повний пакет бізнес-архітектури в `docs/business/` (00–07):
бізнес-модель і актори, процеси і флоу (Guest/Host/Admin), автоматизація
(automation-first), модулі й дані (карта розширена 11→17 контекстів:
+Ledger, Messaging, Disputes, Trust&Safety, Support, Loyalty), бізнес-правила
і статусні машини всіх сутностей, 4-рівнева модель суперечок зі SLA,
прогалини та пріоритизація MVP→V3.

**Ключове:** гроші тільки через Ledger (подвійний облік); адмінка = черги
винятків + real-time, не CRUD; статусні машини — джерело істини.

**Чекає на затвердження** (крок 13): після нього — монетизація, ціноутворення,
UI/UX; технічно — ADR для Ledger + оновлення контрактів новими подіями/статусами.

## 2026-07-05 (вечір) — Стратегічна трансформація: Homies = бізнес

**Рішення засновника (docs/strategy/00-DECISIONS.md):** D1 бізнес, не
портфоліо; D2 Stripe Connect; D3 диференціація managed hosting +
HeyHomie-вертикаль; D4 далі Chat 03.

**Пакет docs/strategy/ (00–07):** життєздатність (чистий маркетплейс
відхилено; вертикально інтегрований оператор → managed marketplace →
Hospitality OS), позиціювання «Managed Stays / здай ключі — отримуй
дохід», потоки доходу ранжовані (managed fee + клінінг + B2B — ядро),
аудит функцій (Operations+channel manager у ядро MVP; Search/CRM/
Marketing/повні Disputes — вниз/у V1), AI-first оргдизайн (<1 чол/1000
об'єктів), фінархітектура на Connect (ліцензія не потрібна), регуляторний
реєстр PL, growth flywheel на чужому OTA-трафіку, KPI-фреймворк,
80 ранжованих покращень. MVP переозначено: «петля виручки оператора»
з 10 об'єктами.

## 2026-07-05 (ніч) — D4 вертикальний зріз + D5 hardening (КОД)

**D4 (backend/app):** модульний моноліт FastAPI+SQLAlchemy, 6 модулів —
identity (register/login scrypt, JWT+refresh-ротація, RBAC guest/host/admin,
host onboarding = симуляція Stripe Connect), listings (CRUD+publish+блокування),
booking (Idempotency-Key, інтервальна доступність, ціна=ночі×ставка, cancel/
complete, календар-проєкція), payments (PaymentProvider-шов Stripe Connect,
webhook, refund, payout-оркестрація), ledger (подвійний облік, єдина точка
руху грошей, reconciliation), admin (read-only видимість + audit). Гроші —
цілі мінорні одиниці (ADR-0002), audit_log append-only. Документ:
`docs/design/d4-vertical-slice.md`.

**D5 hardening (реальні P0-фікси, не лише аудит):** (1) Postgres exclusion
constraint проти подвійного бронювання (btree_gist, daterange &&), IntegrityError→409;
(2) late-success auto-refund (webhook succeeds після cancel → capture+refund,
escrow не зависає); (3) секрет на webhook (трастовий кордон; прод — Stripe-Signature);
(4) ORM-guard append-only на ledger+audit; (5) escrow≥0 інваріант у payout +
fix проводки з fee=0. Документ: `docs/design/d5-hardening.md` (9 deliverables:
race register, fraud map, ledger spec, concurrency model, Stripe edge cases,
інваріанти I1-I10, distributed failure, risk heatmap, P0 backlog).

**Верифікація:** 12 pytest зелені (e2e booking→payment→payout→ledger, refund,
void, RBAC, refresh-ротація, overlap, блокування, валідації, D5: webhook-401,
late-refund, ledger immutability), ruff чистий. Живий смоук на docker+Postgres:
подвійне бронювання→409, webhook-wrong-secret→401, повний цикл, recon ok=True,
platform_revenue=15750 (15% з 105000), escrow=0.

## 2026-07-05 (ніч-2) — D7 board (NO-GO) + D8 release-loop + W1 execution

**D7 Production Readiness Board:** evidence-only Go/No-Go → **NO-GO**
(`docs/reviews/2026-07-05-d7-production-readiness-board.md`). Докази командами:
провайдер = симуляція, нема бекапів/міграцій/observability/MFA/rate-limit,
комплаєнс не збудований. Launch readiness 22/100.

**D8 release optimizer + процес:** `docs/RELEASE_PLAN.md` (критичний шлях до
першого безпечного бронювання; managed-модель коротшає шлях — контрольовані
сторони; 3 гейти; топ-задачі за ROET). Впроваджено цикл **Build→Verify→Gate**:
живий трекер `RELEASE.md` (3 питання) + правило в CLAUDE.md.

**W1 виконано (код, не план):**
- **B6 закрито:** Alembic (`backend/alembic/`) + перша міграція (вся схема +
  exclusion constraint). Верифіковано: upgrade/downgrade/повтор зелені.
- **B5 закрито owner-proof:** DB-тригери append-only на ledger+audit.
  Доведено: прямий UPDATE/DELETE через psql відбито на рівні БД (не лише ORM).
- Startup-guard і міграція узгоджені; 12 pytest зелені, warfare без регресій,
  живий смоук чистий. Readiness 22 → ~32.

## 2026-07-05 (ніч-3) — D9 Disaster Recovery (виконаний drill)

**B2-restore закрито доказом.** Скрипти `backend/scripts/backup/`
(backup.sh: pg_dump→gzip→AES-256→sha256; restore.sh: checksum-verify→
decrypt→pg_restore; verify_restore.py: фінансова звірка; dr_drill.sh).
Виконаний drill проти живого Postgres: backup (90 КБ, шифрований) →
restore **RTO 4s** → фінансова звірка PASS (grand_total=0, escrow=0,
paid_without_payout=0, counts збіглись) → **accidental DROP TABLE
journal_lines → restore → дані повернулись, звірка PASS**. Append-only
тригери + exclusion constraint переживають restore. Runbook:
`docs/runbooks/dr-database-recovery.md`. Звіт+оцінки:
`docs/design/d9-disaster-recovery.md`. Answer: **PARTIALLY** (локальна
катастрофа — виживає; тотальна втрата хоста — ні, offsite/авто-розклад
відкриті → managed Postgres). Readiness ~32 → ~40.

## 2026-07-05 (ніч-4) — B1 Stripe Connect адаптер

**Збудовано за наявним `PaymentProvider`-швом (0 змін домену/ledger):**
`StripeConnectProvider` (destination charges + application_fee, ADR-0007),
config-селектор (`payment_provider=simulation|stripe`, default simulation),
Stripe-webhook `/v1/payments/webhook/stripe` (перевірка підпису→400, сира
персистенція `webhook_events`, ідемпотентність за stripe_event_id, диспетч
succeeded/failed/refunded у ledger), обробники process_intent_failed/
process_charge_refunded, reconciliation-engine (payment↔ledger + Stripe-
balance cross-check), admin `/payments/reconciliation`. Міграція оновлена
(webhook_events). Stripe SDK 15.3.

**Доведено (проти FakeStripe, без мережі):** bad-sig→400, дублікат event→
1 capture (no double money), out-of-order/failed безпечно, 503 без stripe-
провайдера. **16 pytest зелені, ruff чистий, warfare без регресій, live
503 у simulation.** Звіт: `docs/design/b1-stripe.md`, ADR-0007.

**Чесна межа:** реальних Stripe-ключів нема → sandbox (3DS/SCA, transfers,
partial capture, disputes, payout) **не спостережено**. Answer: **PARTIALLY**.
Шлях до YES: дати test-ключі + прогнати sandbox-checklist (b1-stripe §5), без
нового коду. Readiness ~40 → ~50.

## 2026-07-06 — OAT-01 Operational Acceptance Testing

10 бізнес-сценаріїв з порожньої системи (`tests/test_oat_business.py`, всі
відпрацювали). **Хребет** (S1 onboarding→bookable, S2 booking→confirmed+
reconciled, S5 cancel→refund+availability, S9 financial closing) **PASS без
ручного ремонту даних**; S4 фін-частина (complete→payout→recon=0) PASS.
**Dead-end (404, доведена відсутність):** S3 check-in/ops, S6 support,
S7 incident, S8 dispute; S10 founder ops-view. Money-visibility ✅.
Answer: **PARTIALLY** — платформа тримає гроші/бронювання безпечно;
check-in/клінінг/support/dispute/нотифікації в платформі **не існують** →
на пілоті операції ручні off-platform (HeyHomie+засновник), як у D8-плані.
Звіт: `docs/reviews/2026-07-06-oat-01-report.md` (матриця, gap-и, risk-
register, Top-20 ROI). 26 тестів зелені.

## 2026-07-06 — OAT-02 Operational Notification Layer

**Збудовано (модуль `events/`, brutally-minimal, без event-bus):**
`domain_events` (append-only DB-тригер, ідемпотентний за dedup_key,
correlation_id=booking_id), `notifications` (routing guest/host/founder ×
email/sms/in_app, log-based канали, best-effort), `incidents` (мін-хук S7/S8).
7 подій (Created/Confirmed/CheckInAvailable/CheckInCompleted/Cancellation/
Payout/IncidentOpened) emit-яться в тій самій транзакції, що й зміна стану.
Нові ендпоінти: `POST /bookings/{id}/checkin`, `GET /bookings/{id}/state`
(lifecycle+financial+operational+timeline), `GET /me/notifications`,
`POST/GET /admin/incidents`, `GET /admin/founder-feed`,
`GET /admin/notifications?status=failed` (dead-letter). `operational_state`
на booking (none→checkin_available→checked_in→checked_out). Міграція+guard
оновлені (domain_events у append-only список).

**Доведено:** 8 OAT-02 сценаріїв (подія→нотифікація→стан), 4 acceptance-gate
PASS (0 orphan, event-state consistency, S1/S2/S5 notif-paths, timeline
reconstruction). **Warfare спіймав latent double-capture race** під 200
concurrent webhook — виправлено root cause (`SELECT FOR UPDATE` на payment);
тепер детерміновано 1 capture. 34 тести зелені, ruff чистий, reconciliation
ok=True double_capture=[]. Docs: `docs/design/oat-02-architecture.md`,
`docs/reviews/2026-07-06-oat-02-report.md`. Founder ops-visibility ❌→✅.

**Урок:** `create_all` не додає колонки до наявних таблиць — жива dev-БД
розійшлась із моделлю (operational_state). Alembic — джерело істини схеми;
dev-БД треба ресетити/мігрувати, не покладатись на create_all для змін.

## 2026-07-09 — OAT-03 Reliable notification delivery (outbox + worker)

**Збудовано:** notifications-таблиця стала **transactional outbox** (пишеться
`status=pending` у тій самій транзакції, що подія+мутація). Delivery винесено
з `emit()` у **background worker** (`events/worker.py`, потік у lifespan,
вимкнений у тестах). State machine: pending→processing→delivered|failed→dead.
Retry: exponential backoff+jitter, `max_attempts` конфіг, permanent→dead.
`claim_batch` — `FOR UPDATE SKIP LOCKED` (дублі-воркери не беруть той самий
рядок). Channel-абстракція: InApp/StubEmail/**SMTP**/StubSms (swap через
`EMAIL_PROVIDER`). Templates (template_id+locale+variables, render не падає).
Prometheus `/metrics` (delivered/failed/dead/retries/latency/queue_depth).
Founder-аудит: `/admin/notifications` (status/attempts/last_error),
`?status=dead` (dead-letter), `/admin/notifications/queue`.

**Доведено:** 7 OAT-03 сценаріїв (timeout→retry→recovery, permanent→dead,
worker-restart-reclaim, dup-event, delivery-fail-не-чіпає-гроші, rollback),
6 acceptance-gate PASS. Live: worker авто-доставляє, черга→0,
**duplicate-worker overlap=0** (SKIP LOCKED), /metrics віддає homies_*.
Warfare без регресій, 41 тест зелений, ruff чистий. Docs:
`docs/design/oat-03-outbox-and-delivery.md`, `docs/reviews/2026-07-09-oat-03-report.md`.
Success-condition виконано: нічого не зникає — delivered АБО observable-as-dead.
Readiness ~56 → ~62.

**Далі (за RELEASE.md):**
- [ ] **Реальний email-провайдер** (`EMAIL_PROVIDER=smtp`+creds / SendGrid) + check-in інструкції (коди/ключі в template payload) — наступний цикл.
- [ ] Auto-void неоплачених (ghost-booking); turnover-задача; auto-complete таймер.
- [ ] Support-модуль (S6), повні disputes (S8), curated attention-в'ю.
- [ ] Без коду: Stripe test-ключі → B1 YES; юр-трек B3; managed Postgres.
- [ ] Gate 2: chargeback/clawback, rate-limit, observability-стек, MFA, GitHub CI.
- [ ] Chat 03: auth-модуль — схема БД, міграції (Alembic), реєстрація/логін/JWT.
- [ ] GitHub Projects дошка з фазами.

## 2026-09-24 — TASK-000: канон, governance, карта конвергенції

**Зроблено:** `docs/canonical/` (00-AUTHORITY … 06-ROADMAP, 04 — дослівна
Domain Schema v1, 04a — уточнення засновника, IMPLEMENTATION-CONVERGENCE);
новий стислий `CLAUDE.md`; `AGENTS.md` для Codex (аудитор, read-only);
`docs/tasks/` (шаблон, TASK-000, чернетка TASK-001). Чужі незакомічені зміни
(159 шляхів) збережено без втрат у локальних гілках
`reference/ts-drizzle-schema-v1`, `preserve/foreign-continuity-2026-09`,
`preserve/worktree-snapshot-2026-09-24` (звірено по blob-хешах). booking,
payments, ledger, listings позначено LEGACY_DORMANT; тест
`test_phase1_boundaries.py` забороняє Phase-1 модулям їх імпортувати.
Старі стратегічні документи — банер HISTORICAL.

**Вивчено:** два агенти в одному брудному checkout → виправлення іншої сесії
потрапило в мій коміт `62a4add` без атрибуції, а мої помилки mypy я тоді
хибно списав на кеш. Звідси правило одного писаря і окремих worktree (05 §3–§4).

**Далі:** TASK-001 — незалежний аудит Codex C1–C8 (C8 — security-фокус).
Два CANONICAL DECISION REQUIRED чекають засновника (мінімальний строк
LONG_TERM; підтип для `aparthotel_unit`).

## 2026-09-24 — TASK-002: ремонт фундаменту після аудиту Codex (F-01…F-09)

**Зроблено** (гілка `claude/TASK-002-foundational-repair`, чотири цикли):
- **R1** — `app/composition.py`: `create_phase1_app()` більше не маршрутизує
  short-stay/booking/payments/host-payouts/legacy-admin і не запускає
  booking-expiry worker. Legacy-тести йдуть через `tests/legacy_runtime.py`
  (маркер `legacy_runtime`). Runtime-тести на справжньому app + ширший AST-тест.
  Знайдено: тест «кожен маршрут задокументований» був порожнім на FastAPI 0.139
  (`_IncludedRouter`); NaN у тілі давав 500 замість 422.
- **R2** — публікація, revoke і архівування простору серіалізовані на рядку
  Property; умовний UPDATE статусу. Координати: API + CHECK у БД, міграція
  відмовляє, а не «вгадує». Рішення засновника: LONG_TERM без 6-місячної межі;
  aparthotel_unit — підтип APARTMENT, публікація fail-closed.
- **R3** — Pillow замість власного парсера: decode → бюджет пікселів →
  орієнтація → sRGB → нове зображення з пікселів → re-encode → повторний decode.
  Потокове читання тіла з межею; старі файли C8 у карантині до `reprocess_media`.
- **R4** — квота розкриттів контактів, створення розмов — під блокуванням рядка
  users; переходи стану перегляду умовні під блокуванням рядка; DST: лише
  однозначний локальний час; partial UNIQUE для активної розмови.
- Виправлено хибнопозитивний тест від'ємної ціни.

**Вивчено:** «dormant» як мітка нічого не гарантує — перевіряти треба
скомпонований застосунок. Мутаційні тести повинні включати і міграції (CHECK),
і локи, інакше тест може бути зеленим з будь-якою реалізацією.

**Далі:** цільовий повторний аудит Codex точного SHA. Потім — вузька міграція
типу/підтипу нерухомості (пропозиція, чекає затвердження).

## 2026-09-24 — TASK-004: атомарна авторизація публікації (F-04)

**Контекст:** TASK-003 (Codex) прийняв вісім закриттів TASK-002, але F-04
лишився частково відкритим: відкликання членства чи мандата, призупинення
організації, архівування юридичної особи або закінчення мандата могли
статися між останньою перевіркою і записом `active`.

**Зроблено:** `authority.authorize_for_mutation` — під блокуванням Property
блокує FOR SHARE усі рядки кожного чинного ланцюжка й повторно оцінює їх за
годинником БД, у тій самій транзакції, що й умовний UPDATE статусу. Шляхи
відкликання блокують свій рядок перед читанням; додано сервісні примітиви
статусу організації та юридичної особи (без нових endpoint). 27 PG-тестів:
кожна втрата в обох серійних порядках, очікування блокувань через
`pg_blocking_pids`, прострочення, вцілілий ланцюжок, відсутність розширення
scope; 9 мутантів.

**Вивчено:** блокування «координаційного рядка» захищає лише від змін, які
теж беруть цей рядок. Для ланцюжка з кількох таблиць треба захищати сам доказ.

**Далі:** TASK-005 — цільовий повторний аудит Codex точного SHA.

## 2026-09-25 — TASK-006: цілісність повноважень, борг аудиту TASK-005

**Контекст:** TASK-005 (незалежний аудит `dfa3254`) закрив F-04 і прийняв
фундамент C1–C8 (`dfa3254` = HOMIES FOUNDATION BASELINE 001), але знайшов
чотири нові пункти N-01…N-04.

**Зроблено:**
- N-02 (P2): `accept_invitation` блокує рядок членства FOR UPDATE до читання й
  приймає лише рядок, що досі INVITED — застаріле прийняття більше не
  перезаписує відкликання.
- N-01 (P3): захищене рішення оцінює ланцюжки лише через заблоковані рядки
  доказу; ланцюжок, що з'явився під час очікування блокувань, дає 409, а
  наступна спроба його використовує. Один прохід, без циклу, без глобального
  блокування.
- N-03 (P3): тести обох порядків для `person_legal_parties`,
  `organization_legal_parties`, `representation_mandate_scopes`,
  `property_authority_scopes`; очікування прив'язане до pid публікації;
  мутанти B01–B07.
- N-04 (P3): `tests/conftest.authorization_date()` (UTC) замість локального
  `date.today()` там, де дата означає дату авторизації. Продуктове правило
  (UTC) не змінене; питання польської цивільної дати — окреме рішення.

**Вивчено:** блокувати доказ недостатньо, якщо рішення може спертися на
рядок поза доказом — рішення має читати лише те, що заблоковано.

**Далі:** незалежний огляд N-01/N-02; потім — вертикальний зріз географії/адреси
для всієї Польщі з архітектурою, готовою до Європи.

## 2026-09-25 — TASK-008: фінальне укріплення фундаменту (TASK-007 N-05…N-10)

**Контекст:** TASK-007 прийняв N-02…N-04, але N-01 лишився частково відкритим
через N-05: рядок доказу, видалений і вставлений знову з тим самим ключем, поки
публікація чекала на блокування, проходив без блокування. Baseline 002 —
кандидат, ще не прийнятий.

**Зроблено:**
- N-05: `_lock_proof` повертає рядки, які FOR SHARE справді повернув; рішення
  оцінюється лише через них (плюс обмеження на пари (authority, scope) і id
  мандата). Замінений рядок → 409 з `Retry-After: 0`, нова спроба блокує його й
  публікує.
- N-06: поведінкові тести для кожного суттєвого обмеження `within`; ті, що
  випливають зі схеми, — еквівалентні мутанти.
- N-07: accept-vs-accept — другий чекає ще до читання рядка; без deadlock.
- N-08: одна послідовність — чотири результати 403/404/409/200.
- N-09: запрошення блокує рядок і змінює лише REVOKED → INVITED.
- N-10: одночасні перші запрошення — savepoint, переможець вирішує, обидва 202.
- 409 публікації задокументовано в OpenAPI; коментар про чергу блокувань виправлено.

**Вивчено:** «заблоковано» — це те, що повернув оператор блокування, а не
ключ, прочитаний до нього. Нове повноваження під час очікування взагалі не може
з'явитися: його INSERT чекає на FOR UPDATE рядка Property.

**Далі:** незалежний фінальний аудит фундаменту (не сесія-будівельник).


## 2026-09-25 — TASK-010: географія, адреса, класифікація + доктрина продукту

**Контекст:** Foundation Baseline 002 (`3623184`) прийнято після двох
незалежних аудитів TASK-009 (Codex і Claude Code); обидва звіти збережено
дослівно в `docs/reviews/2026-09-25-task009-*`.

**Зроблено:** `07-PRODUCT-GROWTH-DOCTRINE` (десять питань A1–A10, принципи,
позиціонування, North Star). Модуль `geography`: Country (ISO) →
AdministrativeArea (будь-яка глибина, `kind_code` країни, тригер проти циклів)
→ Locality; GeoArea для районів пошуку; GeoSource/GeoExternalRef для TERYT/PRG
— ідентифікатори поза ключами. Структурована адреса (рівень будинку, квартира
на Property, точна точка без змін), публічне `place` лише з довідкових
сутностей. Класифікація: category APARTMENT|HOUSE + subtype; ROOM відхилено;
aparthotel і далі fail-closed. Міграція додавальна: наявні Property отримали
UNSTRUCTURED-адресу з текстом як є, без вгадування. `municipality` —
необов'язкова.

**Вивчено:** два «загублені» фонові прогони PG-тестів одночасно в одній БД
блокують один одного — перед повторним прогоном перевіряти живі процеси.
`lazy="joined"` на Property ламає `FOR UPDATE` координаційного замка в
PostgreSQL (outer join) — лише `lazy="select"`. Три гоночні тести фундаменту
доводили порядок комітів порядком HTTP-відповідей (борг P3 TASK-009) і
почали «мигати»; тепер вони доводять порядок з БД: `backend_xid` паузованої
публікації на захищеному бар'єрі та перевірка, що ця транзакція вже не
виконується, коли конкурент комітить. Перевіряти саме xid, а не стан
бекенду: після коміту той самий бекенд уже виконує наступну транзакцію.

**Перевірено:** SQLite 740 passed / 207 skipped; PostgreSQL/PostGIS 946
passed / 1 skipped; ruff, mypy, OpenAPI drift чисто; мутації TASK-010 10/10
вбито; регресія TASK-004/006/008 без змін (E01–E04 виживають, як і раніше, —
у коді залишені).

**Далі:** адюдикація TASK-010; наступний вертикальний зріз обирає засновник.

## 2026-09-26 — TASK-010R: точність географії й приватність публічної локації

**Контекст:** незалежний аудит TASK-011 (Codex) кандидата TASK-010 `e87352a` —
`TASK_010_REQUIRES_TARGETED_FIXES`, три P2 (GEO-01/02/03) і питання щодо
публічного EXACT. Звіт збережено дослівно в
`docs/reviews/2026-09-26-task011-codex-task010-audit.md`.

**Зроблено:** спершу всі три дефекти й EXACT відтворено на `e87352a` новими
PG-тестами. GEO-01: пошукова зона, прив'язана до населеного пункту, має
лежати в обраній адмінодиниці (піддерево) — інакше 422. GEO-02/03: назви з
довідника більше не копіюються в легасі-дзеркала (`city`, `district`,
текстові поля адреси); відображення й фільтри city/district для
структурованих записів читають поточну назву довідника, дзеркало — лише
fallback для неструктурованих (D-57). Імпорт відхиляє рядки, довші за межі
моделі. Публічний EXACT заборонено без винятків (D-58): 422 в API, CHECK у
БД, міграція `a7c9e1f3b5d7` переводить збережені EXACT в APPROXIMATE з
перерахунком сітки; точна точка лишається приватною на Property.

**Вивчено:** копія довідкової назви — це водночас і ризик переповнення, і
ризик застарівання; похідне відображення закриває обидва без каскадних
оновлень при перейменуванні.

**Перевірено:** SQLite 744 passed / 234 skipped; PostgreSQL/PostGIS 977
passed / 1 skipped; ruff, mypy, OpenAPI drift чисто; мутації TASK-010R 12/12,
регресія G01–G10 10/10. Python 3.12 і CI не запускались.

**Далі:** вузький незалежний повторний аудит TASK-010R; TASK-010 ще не
прийнято.

## 2026-09-27 — TASK-012: свіжість оголошень, доступність, якість

**Контекст:** TASK-011R прийняв TASK-010R (`ed9cf1b`) —
`TASK_010_PHASE_1A_SLICE_ACCEPTED`; звіт збережено дослівно. Дві нотатки
(коментар про EXACT, формулювання вбивства мутантів R08/R11) виправлено.

**Зроблено:** `last_confirmed_available_at` (назва з канону); публікація —
це підтвердження; `POST /v1/classifieds/{id}/confirm` з авторизацією рівня
публікації; політика 14/7/21 днів в одному модулі, `reconfirm_at`/`stale_at`
похідні. Одне правило публічної видимості для всіх семи шляхів (список,
картка, контакт, розмова, перегляди ×2, фото). Статус `stale` ставить лише
sweep (CLI або вимкнений за замовчуванням воркер на наявному шві);
повернення — лише через підтвердження з усіма перевірками публікації;
`archived` більше не можна «поставити на паузу» й повернути. `available_from =
NULL` — дата невідома, фільтр `available_by` її не повертає. Детерміновані
поради власнику (обов'язкове vs рекомендоване), `GET /v1/me/classifieds`.
Події — шов для нагадувань, без транспорту.

**Вивчено:** одне правило видимості, обчислене під час читання, знімає
залежність коректності від розкладу sweep; sweep лише фіксує стан і події.

**Перевірено:** SQLite 779 passed / 245 skipped; PostgreSQL/PostGIS 1024
passed / 1 skipped; ruff, mypy, OpenAPI чисто; мутації 16/16; список
оголошень +1 запит на запит (годинник БД), без N+1 від свіжості. Python 3.12
і CI не запускались.

**Далі:** адюдикація TASK-012 і незалежний аудит.

## 2026-09-27 — TASK-012R: часові інваріанти в UTC

**Контекст:** незалежний аудит TASK-012A (Codex) кандидата `c4c8bfa` —
`TASK_012_REQUIRES_TARGETED_FIXES`, одна згрупована P2 F12A-01: результат
залежав від TimeZone сесії PostgreSQL. Звіт збережено дослівно.

**Зроблено:** спершу відтворено на `c4c8bfa` (14 падінь у 45 кейсах за
трьома зонами: DST у Варшаві зсуває межі 14/21 день, сесія +14 бачить «завтра»
як сьогодні для move-in, одне нагадування — двічі при зміні зони). Виправлення:
SQL віднімає лише секундний інтервал (`make_interval(secs => …)`), Python
нормалізує кожен момент у UTC перед арифметикою/датою/ключем, «сьогодні» —
UTC-дата моменту рішення БД, ключ дедуплікації — канонічний UTC-рядок.
Сесії застосунку стартують у UTC (лише додатковий захист). Годинник БД
лишається авторитетом. Міграції не потрібні.

**Вивчено:** `timestamptz − interval '21 days'` рахує дні настінним
годинником сесії; Python-різниця двох datetime з однаковим ZoneInfo — теж
настінна. Для порогів тривалості — лише секунди та UTC.

**Перевірено:** SQLite 780 passed / 291 skipped; PostgreSQL/PostGIS 1070
passed / 1 skipped; ruff, mypy, OpenAPI чисто; мутації Z01–Z06 6/6 (усі —
твердженнями), регресія F01–F16 16/16. Python 3.12 і CI не запускались.

**Далі:** вузький незалежний повторний аудит F12A-01. TASK-013 не починаю.

## 2026-09-28 — TASK-013: пошук, карта, discovery

**Контекст:** TASK-012RA прийняв TASK-012R (`879bf56`) —
`TASK_012_PHASE_1A_SLICE_ACCEPTED`; звіт збережено дослівно.

**Зроблено:** одна модель запиту `SearchQuery` (`properties/search.py`) для
списку й нової карти `GET /v1/classifieds/map`: спершу правило публічної
видимості, далі географія (країна, регіони з нащадками, населені пункти,
пошукові зони, viewport/радіус — лише по публічній точці), категорія/підтип/
тип простору, гроші з явним змістом (оренда / щомісячна сума / сума на
заселення + `utilities_basis`), дата заселення (UNKNOWN не збігається),
детерміновані сортування з тай-брейкером за id. Виміри — AND, значення
одного виміру — OR; суперечності — 422. Відповідь повертає канонічний
рядок запиту (URL-стан для Saved Search / SEO). N+1 для `place` закрито:
10/49/105 → 8/9/9 запитів; прибрано подвійні join-и ORM. Два індекси за
EXPLAIN: `addresses(geo_area_id)`, `classified_offers(primary_price_minor)`.
Метрики пошуку — лише назви фільтрів і кошики кількості.

**Вивчено:** `lazy="joined"` на зв'язках плюс явні join-и пошуку дають два
join-и тих самих таблиць — `contains_eager` прибирає другий. Кілька
`descendant_area_ids` в одному запиті конфліктують за іменем CTE — одна
рекурсія з усіма коренями.

**Перевірено:** SQLite 802 passed / 301 skipped; PostgreSQL/PostGIS 1102
passed / 1 skipped; ruff, mypy, OpenAPI чисто; мутації S01–S12 12/12 (S08
спершу вижив — тест посилено), регресія F/Z/R/G усі вбиті. Python 3.12 і CI
не запускались.

**Далі:** адюдикація TASK-013 і незалежний аудит; пропоную TASK-014 Saved
Search / сповіщення (ключ — канонічний рядок запиту).

## 2026-09-28 — PR-001: CI, рантайм і готовність до продакшену (базова лінія)

**Контекст:** паралельний інженерний трек на прийнятому `879bf56`, без коду
TASK-013/014.

**Зроблено:** відтворюване середовище Python 3.12 (`ops/test/Dockerfile.py312`:
3.12.14, клієнт PostgreSQL 16); повні набори на 3.12 зелені; перевірений набір
залежностей зафіксовано в `backend/constraints.txt` і використано в CI, тестовому
та продакшен-образах. CI тепер запускається і на гілках `claude/**` (раніше жоден
коміт Phase 1A не проходив CI — лише `main`/PR). Логування процесу (текст/JSON) з
request-id; продакшен-подібне середовище відмовляється стартувати з dev
`DATABASE_URL`; прибрано невикористовувані Redis/Meilisearch/NATS; алерт на
чергу outbox; drill резервного копіювання/відновлення для даних Phase 1A у CI.
Документи: `docs/production/*` (матриця готовності, backup/restore, інциденти,
CI/рантайм).

**Вивчено:** некеровані залежності (`>=`) дали SQLAlchemy 2.1.1 при свіжій
установці — пройшло, але саме тому набір тепер закріплено. Перевірка «БД точно на
head» при старті блокує відкат коду після міграції — потрібне рішення.

## 2026-09-28 — PR-001R: цільовий ремонт рантайму і CI після PR-001A

**Контекст:** незалежний аудит PR-001A → `PR_001_REQUIRES_TARGETED_FIXES`
(P2 4 / P3 7). Повний звіт знайдено в каталозі доказів аудитора й
архівовано дослівно (`docs/reviews/2026-09-28-pr001a-codex-pr001-audit.md`).
PR-001 **не прийнято**.

**Зроблено (гілка `claude/PR-001R-runtime-ci-repair` від `4416e2b`):**
- F1: необроблений виняток → загальний 500 з `X-Request-ID`, один лог під тим
  самим id (перевірено й паралельними запитами, і на реальному образі).
- F2: pip-audit перевіряє саме `constraints.txt` без резолву; CI доводить, що
  встановлене = закріплене; канарка `urllib3==1.26.4` мусить бути знайдена.
- F3/F4: образ за замовчуванням `ENV=production`; dev-`DATABASE_URL`
  відхиляється за розібраним URL (облікові `homies/homies`, loopback:5433/homies,
  не-PostgreSQL).
- F11: `/readyz` на PostgreSQL — окреме свіже з'єднання з дедлайном 3 с, пул
  застосунку не чіпає; на реальному PostgreSQL «заморожена після прогріву пулу
  БД» → 503 за ~2 с.
- F5 логування після self-migration; F6 алерт беклогу без множення на репліки;
  F7 обов'язковий restore drill у CI; F8 захист від стрибка Python; F9
  відновлено заголовок TASK-012; F10 `main` не скасовує свої прогони; N1/N5/N7.

**Вивчено:** «заморожена» БД (пауза контейнера) не дає жодного TCP-тайм-ауту —
ядро приймає з'єднання й байти; обмежити може лише власний дедлайн клієнта.
Бізнес-запити на прогрітому пулі так само висять — це вже борг наступного треку.

## 2026-09-28 — TASK-013R: валідація пошуку та лічильник мапи після TASK-013A

**Контекст:** TASK-013A → `TASK_013_REQUIRES_TARGETED_FIXES` (P2 1 / P3 1 +
нотатка про бюджети). Звіт архівовано дослівно (sha256 збігається з записаним
Codex). TASK-013 **не прийнято**.

**Зроблено (гілка `claude/TASK-013R-search-validation-map-count` від `56567d2`):**
- Спершу відтворено на кандидаті: `10**100` і NUL у тексті/ідентифікаторах
  доходили до PostgreSQL як `DataError` (у проді — 500) на обох поверхнях;
  `furnished/parking=INVALID` давали порожній 200.
- Валідація до SQL (D-76): межі чисел, NUL, довжини, каталожні значення,
  бюджети повторів (25 на вимір, 20 атрибутів), текст ≤ 200 (довжина еталонних назв, GEO-02), канонічний запит ≤ 16384.
- Нормалізація канонічного запиту: порожнє = відсутнє, дублікати/порядок,
  −0.0 = 0.0, текст не переписується.
- Мапа: `total` і `with_point` з одного агрегату — `without_point` не може
  бути від'ємним; детермінований тест «публікація між двома запитами».
- Мутанти V01–V06 і S01–S12 — усі вбиті.

**Не змінено:** правило публічності, просторова приватність (лише публічна
точка), ціни, сортування, міграція індексів `d0f2b4c6e8a1`.

## 2026-09-28 — TASK-014: збережені оголошення, збережені пошуки та сповіщення (Phase B)

**Контекст:** TASK-013 прийнято (`3f324b6`, D-77). Phase A завершено; засновник
дозволив реалізацію. Гілка `claude/TASK-014-saved-search-alerts` від `3f324b6`
(без PR-001/PR-001R/PR-002).

**Зроблено:**
- SavedListing (користувач, оголошення) — свідома заміна Saved Property для
  Phase 1A (04a §22, D-78); неприлюдне збережене оголошення — «надгробок» без
  жодних даних оголошення.
- Saved Search зберігає лише канонічний запит TASK-013 + версію схеми +
  SHA-256 відбиток; один будівник `SearchQuery` для списку, мапи і збережених
  запитів; невалідний збережений запит — INVALID, ніколи не розширюється (D-79).
- `public_generation`: лічильник епізодів публічності за правилом §18, а не
  за статусом (тихе протермінування свіжості теж); усі шляхи публікації
  через `publicity.make_public` з подією `ListingBecamePublic` і робочим
  елементом в одній транзакції (D-80).
- Конвеєр сповіщень на PostgreSQL + BackgroundWorker: якорі звужують
  кандидатів, канонічний запит вирішує; UNIQUE збіги та UNIQUE доставки
  (користувач, оголошення, покоління, канал); перевірка всього перед
  надсиланням; вхідні `/v1/me/inbox`; налаштування PRODUCT; відписка
  токеном 256 біт (зберігається лише хеш) (D-81, D-82).
- Виправлено дефект SMTP: адреса визначається під час надсилання, не user id.

**Перевірено:** див. фінальний звіт; мутації A01–A18: 21/21 вбиті; масштаб
10⁴ пошуків × 10³ оголошень — 6–12,5 с на нове оголошення локально, без
декартового перебору. CI не запускався (гілку не надіслано).

**Далі:** адюдикація ChatGPT/засновника і незалежний аудит TASK-014A.
TASK-015 не починаю.

## 2026-09-29 — TASK-014: перевірка кандидата перед передачею на аудит

Реалізацію TASK-014 було закомічено попередньою сесією білдера (2026-09-28), але
не запушено і без звіту. Перед передачею її перевірено наново:
- годинник VM Docker Desktop стрибає назад ~1 с кожні ~28 с (той самий F13RA-N02)
  → розсіяні падіння в контейнері; сертифікація на хості (Python 3.14, закріплений
  набір залежностей): SQLite 986 passed, 360 skipped, 0 failed; PostgreSQL 1336 passed, 10 skipped, 0 failed;
- мутації 21/21 вбито повторно + L01 (лог адреси) вбито новим тестом;
- масштаб 10⁴ × 10³ відтворено з тими самими числами;
- виправлено нестабільний тест координат (збіг із часовою міткою), додано тест
  приватності логів; TASK-013RA архівовано дослівно.

## 2026-09-29 — PR-001R2: чесний контракт готовності й канарейка після PR-001RA

**Контекст:** PR-001RA → `PR_001_REQUIRES_TARGETED_FIXES` (P2 1 / P3 2); звіт
архівовано дослівно. PR-001 **не прийнято**.

**Зроблено:**
- RA-1: `/readyz` більше не обіцяє «3 с за будь-яких умов». Бюджет рішення — 3 с;
  повна відповідь скінченна, але довша у виміряних випадках (заморожування після
  з'єднання ~7–13 с через скасування й дочитування psycopg; DNS до ~10 с). Новий
  тест на PostgreSQL заморожує сервер після рукостискання — мутація m12 (без
  дедлайну) тепер вбита.
- RA-2: канарейка аудиту залежностей проходить лише коли JSON pip-audit містить
  urllib3==1.26.4 з PYSEC/GHSA/CVE; збій мережі — червоний крок.
- README: прибрано застарілі «Phase 0», ML-сервіс і неіснуючі каталоги.

**Не зроблено навмисно:** RA-3 (health-ендпоінти в спільному пулі потоків) — PR-003.

## 2026-09-29 — TASK-014R: цілісність збережених пошуків і сповіщень після TASK-014A

**Контекст:** TASK-014A → `TASK_014_REQUIRES_TARGETED_FIXES` (P3 6, NOTE 8, докази
не підтверджено); звіт архівовано дослівно. TASK-014 **не прийнято**.

**Зроблено (від `196c887`):**
- F-1: посилання відписки в листі тепер існують у БД ДО відправлення (HMAC від
  ключа сервера, 256 біт, зберігається лише хеш) і однакові в повторній спробі —
  дубль листа (SMTP at-least-once) має робочі посилання.
- N-3: токен діє один раз; повтор не вимикає знову ввімкнені сповіщення.
- F-2: збережений запит мусить бути канонічним і збігатися з відбитком, інакше INVALID.
- F-3: після downgrade→upgrade лічильник поколінь продовжується від уцілілих подій.
- F-4: одночасний PATCH на той самий запит → 409 замість 500.
- F-5/N-4: помилки SMTP класифікуються за кодом, без тексту провайдера й адрес;
  «вичерпано повтори» відрізняється від «відхилено провайдером».
- F-6: поведінкові тести для X13, X18, X06, X07, X08, X10.
- Стабільний прогін на GitHub знайшов, що фікстура scale-тесту підробляла відбиток
  (`canonical + "#i"`), аби обійти унікальність; після F-2 такі пошуки — INVALID.
  Фікстура тепер пише справжній відбиток і розводить дублікати по користувачах.

## 2026-09-30 — CONV-001: зведення продуктової та інфраструктурної ліній

**Контекст:** прийнято дві окремі лінії від спільного предка `879bf56`:
PRODUCT — TASK-014 `7ffb4f5` (TASK-014RA), INFRA — PR-001 `5cad442`
(PR-001RA2). CONV-001 — один merge-коміт із рівно цими двома батьками,
без squash/rebase/cherry-pick. Нової поведінки немає.

**Зроблено:**
- Конфлікти git лише в `.gitattributes` (та сама умова `-text`), DEVLOG і
  карті конвергенції — обидві хронології збережено повністю, секції
  впорядковано за часом комітів. Код-хотспоти (`env.py`, `composition.py`,
  `config.py`, `conftest.py`) злилися без конфліктів; перевірено вручну:
  обидві сторони на місці.
- Одна семантична взаємодія: продуктовий тест атомарності публікації чекав,
  що виняток пролетить крізь тестовий клієнт; після PR-001R F1 middleware
  повертає загальний 500 — тест перейшов на `assert_unhandled_500`, як
  інфраструктурні тести h2/h4.
- Звіти TASK-014RA і PR-001RA2 архівовано дослівно.

**Перевірено локально (Python 3.12.14, PostgreSQL 16.4 / PostGIS 3.4.3):**
одна голова Alembic `f3b5d7e9a1c2`; маршрути злиття = об'єднання обох батьків
(91 операція, middleware `request_id` → metrics → rate limit, 3 воркери);
production-образ: fail-closed без секретів, старт під `homies_app`,
`/healthz` / `/readyz`, зупинка / заморожування / відновлення БД; sentinel-
мутації продукту й інфраструктури вбито.

**Далі:** незалежний CONV-001A. PR-002, PR-003, TASK-015, MICRO-001 не починаю.

## 2026-09-30 — Integrated Backend Baseline 001

**Що сталося:** дві окремі лінії розробки знову стали однією.
- PRODUCT: TASK-014 (збережені оголошення, пошуки, сповіщення) прийнято
  TASK-014RA на `7ffb4f51dd315363362df1a5f8fc5c19a57767dc`.
- INFRA: PR-001 (рантайм, CI, готовність) прийнято PR-001RA2 на
  `5cad442f07264ab25b3024c96fc691ad9c7a75fa`.
- CONV-001 злив обидві точні історії одним merge-комітом; незалежний
  CONV-001A прийняв злиття: `CONV_001_ACCEPTED_WITH_NONBLOCKING_NOTES`
  (P0–P3 0, NOTE 3) — [звіт](reviews/2026-09-30-conv001a-independent-integration-audit.md).

**Результат:** Integrated Backend Baseline 001 (IBB-001), Git SHA
`5abfd7bc6f6b5aa085c8e439ba8fe67c458d1f98`, тег `backend-baseline-001` —
[запис бази](baselines/IBB-001.md). Докази на точному SHA: CI `36644550108`
(усі job'и зелені), evidence `36644558783`; SQLite 1071 passed / 372 skipped,
PostgreSQL/PostGIS 1442 passed / 1 skipped (Stripe live), 10 restore drills,
мутації TASK-014 16/16, інтеграційні sentinel-и 13/13.

**Межа:** прийнято для подальшої розробки. Production: **NOT READY**.
Deployment: **NOT DEPLOYED**. Це не реліз і не версія.

**Також:** правило іменування (людська назва + ID + SHA) —
[TRACEABILITY](engineering/TRACEABILITY.md); карта аудитів —
[AUDIT-HISTORY](reviews/AUDIT-HISTORY.md); перевірки далі за ризиком R0–R3,
без обов'язкового аудиту кожного завдання.

**Далі:** завершення BASELINE-001 → MICRO-001 → PR-002.

## 2026-09-30 — MICRO-001: докази, формулювання, тести (R0/R1)

**Від:** `main` `507a967` (походить від IBB-001). Поведінка рантайму, схема БД
та OpenAPI не змінювались; єдина правка в коді застосунку — коментар у
`search.py` (AST ідентичний).

- F13RA-N01: тест «найгірший запит вміщується» був неправдивим — замінено на
  чесні: бюджети полів не обмежують канонічну довжину; на API рівно 16 384 → 200,
  16 385 → 422 (список і мапа). D-76 виправлено.
- Формулювання токенів TASK-014 / D-81 відповідає HMAC-моделі TASK-014R.
- RA2-N1: окремий тест бюджету рішення readiness = 3 с (мутант 3.0 → 60.0 вбито).
- CV-N1: CI рахує drill-и за елементами `<testcase>`, а не рядками XML.
- CV-N2: Phase-1 drill відновлює й перевіряє 9 таблиць TASK-014.
- CV-N3: `assert_unhandled_500` перевіряє `X-Request-ID` і `request_id` у лозі.

**Далі:** PR-002 (після перевірки MICRO-001).

## 2026-10-01 — PR-002: сумісність релізів і міграцій (R2)

**Від:** `main` `dacbe9e` (IBB-001 + BASELINE-001 + MICRO-001; MICRO-001
злито fast-forward).

**Що змінилось:** замість «ревізія БД == head застосунку» — явна модель.
- Кожна міграція декларує `schema_transition` (EXPAND/BARRIER) і окремо
  `rollback_to_previous` (SAFE/BLOCKED); 26 історичних кроків класифіковано
  (адитивне ≠ безпечне для відкату: TASK-014 — EXPAND/BLOCKED).
- БД веде `schema_lineage` (міграція `0c4e6a8b2d91` + хук Alembic); рішення
  про запуск іде по графу предків, ніколи не порівнює рядки ревізій.
- Маніфест релізу (`app/release.json`) — лише закомічена політика: межі
  lineage (не рядковий діапазон), перехід, явний дозвіл відкату. Відсутнє чи
  невідоме — помилка, не SAFE. SHA збірки в репозиторій не пишеться (файл не
  може містити SHA власного коміту): його передає збірка (`GIT_SHA` →
  `HOMIES_BUILD_SHA`, OCI-мітка); поза local/test/ci без нього запуск — відмова.
- Запуск: EXACT / BEHIND_SUPPORTED / AHEAD_COMPATIBLE, решта — відмова.
- Роль міграцій `homies_migrator` окремо від `homies_app`; застосунок не може
  змінювати схему, `alembic_version`, `schema_lineage`, `spatial_ref_sys`;
  права сходяться після кожної міграції.
- Схема з міграцією `0c4e6a8b2d91`, але без (чи з невідповідним) `schema_lineage`
  — відмова (LINEAGE_MISSING / LINEAGE_MISMATCH); застосунок lineage не вигадує.
- Джоба міграцій: сесійний advisory lock на тому самому з'єднанні, яким іде
  Alembic (перевірка в `pg_locks`); очікування обмежує сама джоба —
  `pg_try_advisory_lock` + монотонний дедлайн 10 с (не `lock_timeout`); план,
  `--allow-barrier`, пост-перевірка прав застосунку на кожну таблицю/sequence.
  Default privileges не використовуються: права сходяться після кожної джоби.
  Для БД до PR-002 — разовий `migration_owner.sql` від DBA.
- SHA збірки — у мітці образу й логах, не в публічних `/metrics`.

**Перевірено (builder):** див. [task](tasks/PR-002-release-migration-compatibility.md#evidence)
— SQLite і PostgreSQL/PostGIS повністю, реальні ролі, два мігратори, мутації.

**Статус:** BUILDER VERIFIED · MILESTONE AUDIT DEFERRED (D-88, рішення власника):
окремого PR-002A немає; незалежна перевірка — у milestone-аудиті. Production:
NOT READY, NOT DEPLOYED.

**Далі:** PR-003 (дедлайни клієнта БД, ізоляція збоїв).


## 2026-10-01 — PR-002 у main; CTX-001; PR-003: дедлайни БД і локалізація збоїв (R2)

**Інтеграція PR-002:** кандидат `be26fcb8` (CI 5/5) злито `--no-ff` у `main`:
`13a92ef77b66096021d3927fdb255b546a4ecc63` (батьки `dacbe9e3` + `be26fcb8`,
дерево = `be26fcb`). PR-003 гілкується від нього.

**CTX-001** (окремі коміти `93f2c05`, `64631b1`): хуки PreCompact / PostCompact /
SessionStart, правило `.claude/rules/context-survival.md`,
`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=80` (лише знижує поріг). Перевірено реальною
автокомпакцією цієї сесії; машинні шляхи — у незакоміченому `settings.local.json`.

**PR-003 — що виміряно ДО (13a92ef, production-образ, проксі й напряму):**
замерзла БД вішала теплі з'єднання пулу, pre-ping, COMMIT, ROLLBACK, воркери й
старт назавжди; `/healthz` до 75.9 с; після відновлення 30 с без жодного 200;
записи, які клієнт покинув, комітились пізніше; воркери або мовчки висіли, або
писали 126 рядків логів/с; `upload_media` виконував SQL на event loop.

**Зроблено:**
- Одна політика дедлайнів (D-89): connect 3 с, пул 5 с, statement 5 с, lock 2 с,
  idle-in-tx 60 с, client check 2 с; клієнтський дедлайн 7 с на кожен
  блокуючий виклик драйвера — watchdog робить shutdown сокета (не close, без
  cancel), з'єднання інвалідоване, пул відновлюється сам.
- 503 + Retry-After за причиною замість 500; покинутий COMMIT = «результат
  невідомий» (D-90). Повтор: saved search / saved listing / viewing —
  розв'язуються природним ключем; створення property/classified/message —
  можливий дубль (борг, Idempotency-Key — окремо).
- `/healthz`, `/readyz`, `/metrics` — async, не залежать від пулу потоків;
  readiness — single-flight на event loop (D-91). RA-3 закрито кандидатом.
- Спільний цикл воркерів: backoff, метрики живості, алерти `WorkerOverdue`,
  `WorkerFailing`, а також `DatabaseStoppedAnswering`, `DatabaseWriteOutcomeUnknown`.
- Перевірки старту — на обмеженому engine. Джоба міграцій (PR-002) не змінена — борг.

**Перевірено (builder):** див. [task](tasks/PR-003-db-failure-containment.md).

**Статус:** BUILDER VERIFIED · MILESTONE AUDIT DEFERRED (D-88); **не злито в
main** — рішення власника. Production: NOT READY, NOT DEPLOYED.

**Поза обсягом:** JWT leeway — лише рекомендація MICRO-002 (поза репозиторієм);
DATA-001 — лише пропозиція (поза репозиторієм), не прийнята.

## 2026-10-01 — PR-003 у main; TASK-015 Phase A: скарги й модерація (контракт)

**Інтеграція PR-003:** кандидат `e54b3eec` (CI 5/5) злито `--no-ff` у `main`
з дозволу засновника: `451b7e566a1958097b2df2266e2bb7cc41314621` (батьки
`13a92ef7` + `e54b3eec`, дерево = кандидат, одна голова Alembic).

**TASK-015 Phase A** (лише документи, без коду й міграцій):
[контракт](tasks/TASK-015-reports-moderation-phase-a.md).
- Скарги в 1A: на оголошення й на повідомлення; лише зареєстровані з
  підтвердженим email/телефоном; особа скаржника — лише модераторам.
- Без окремої сутності «кейс» і без таблиці hold: рішення незмінні (canon §65),
  hold = голова ланцюга рішень, перевіряється в `make_public` під блокуванням
  рядка; приховування = наявний `paused`, публічне правило не змінюється.
- Приховування ≠ заморожування: наявні розмови й перегляди тривають; для
  підтвердженого шахрайства — закриття розмов і скасування майбутніх переглядів.
- Ідемпотентність: для скарг — природний ключ (C); загальний Idempotency-Key —
  до публічного запуску (B), не передумова TASK-015.
- Події: лише `ModerationDecisionRecorded`; версіонування подій — пізніше
  (DATA-001).
- Юридичні питання (DSA, GDPR, дискримінація…) — для юриста; механізм від них
  не залежить.

**Статус:** READY WITH DECISIONS REQUIRED (D-1…D-9). Production: NOT READY,
NOT DEPLOYED.

## 2026-10-01 — TASK-015 Phase A у main; Slice 1: ядро модерації та hold

**Інтеграція Phase A:** `2d4064b0` (лише документи) злито `--no-ff` у `main`:
`985db7ae116aca5e37984b8e46556e0859792313`. Засновник затвердив D-1…D-9
(записано як D-92).

**Slice 1** ([задача](tasks/TASK-015-S1-moderation-core.md); 04a §23; D-93):
- Міграція `a3c5e7f9b1d4` (EXPAND / rollback BLOCKED): `reports`,
  `moderation_decisions` (незмінні; ланцюг без розгалужень — UNIQUE
  supersedes, одне перше рішення на ціль, FK на ту саму ціль; append-only
  тригер і права), `moderation_review_requests`; категорія TRANSACTIONAL для
  inbox. `release.json`: мінімум = голова (спершу міграція).
- `apply_listing_decision`: модератор (роль з БД), блокування власності →
  рядка оголошення, конфлікт інтересів, CAS на голову ланцюга (`StaleHead`),
  пауза через наявний `paused`, закриття живих скарг, аудит (лише id/коди),
  подія `ModerationDecisionRecorded` (без ROUTING), лічильник лише після commit.
- Hold виводиться з голови ланцюга; `make_public` — єдиний запис `active`
  (AST-сторож) — відмовляє під блокуванням; publish/confirm → 409
  `HELD_BY_MODERATION`. Виправлено баг: confirm ігнорував `.applied`.
- Release не перепубліковує; власник публікує сам → нове покоління (D-5).
- Гонки C1–C6 доведено на PostgreSQL (`pg_blocking_pids`), зокрема реальний
  «невідомий COMMIT» через проксі PR-003.

**Статус:** BUILDER VERIFIED · MILESTONE AUDIT DEFERRED (D-88); у `main` не
злито. Production: NOT READY, NOT DEPLOYED.

## 2026-10-02 — TASK-015 S1 у main; Slices 2+3: перший цикл «скарга → модерація»

**Інтеграція S1:** точний кандидат `1ccf1a18` злито `--no-ff` у `main`:
`1a65d3812f5f175e3b27222401685ebf8260b67a` (дерево = кандидат; одна голова
Alembic `a3c5e7f9b1d4`).

**Slices 2+3** ([задача](tasks/TASK-015-S23-listing-report-moderation-loop.md); D-94):
- `POST /v1/reports` (лише LISTING): верифікований email або телефон; прихований
  лістинг — лише для тих, хто мав розмову/перегляд/розкриття контакту, інакше
  той самий 404; власний — 409. Одна жива скарга на (автор, ціль): повтор → 200.
  Квота D-4 (10/24 год за часом БД, 20 живих) — точна під конкуренцією (лок
  рядка users). `GET /v1/me/reports` — лише received/reviewed.
- Модератор: черга за ціллю (HIGH → найстаріша), огляд цілі (IN_REVIEW, час
  першого огляду один раз, аудит доступу), рішення через сервіс S1 (STALE_HEAD
  409, конфлікт інтересів 403 — будь-яка жива скарга модератора).
- Власник: `moderation` у `/me/classifieds` (лише hold); TRANSACTIONAL
  повідомлення в inbox про hold і зняття — у транзакції рішення; без email.
- Без міграції (NO_SCHEMA_CHANGE); відкат до S1 BLOCKED (операційно).
- Локальний flake 401: годинник Docker VM стрибає назад до 1,9 с (~4/хв) —
  `iat` «з майбутнього»; борг MICRO-002.

**Статус:** BUILDER VERIFIED · MILESTONE AUDIT DEFERRED (D-88); у `main` не
злито. Production: NOT READY, NOT DEPLOYED.

## 2026-10-02 — TASK-015 S2+S3 у main; Slice 5: запити на перегляд hold

**Інтеграція S2+S3:** точний кандидат `7a51236d` злито `--no-ff` у `main`:
`4bf6610849ce42b17480e498d474c9355b0e1887` (дерево = кандидат; голова
`a3c5e7f9b1d4`).

**Slice 5** ([задача](tasks/TASK-015-S5-moderation-review-requests.md); D-95):
- `POST /v1/classifieds/{id}/moderation-review`: менеджер (PUBLISH_LISTING через
  ланцюг повноважень) просить переглянути поточний hold; інакше — той самий
  404. Один OPEN на рішення; максимум 3 за безперервний епізод hold (ланцюг
  назад, поки рішення — hold). Лістинг не змінюється.
- Відповідь — наступне незмінне рішення (залишити hold або зняти): запит
  стає ANSWERED у тій самій транзакції. Без окремого ендпоінта, без нового
  типу повідомлень.
- Черга модератора: цілі з відкритим запитом повертаються навіть без живих
  скарг (без вигаданої тяжкості); деталі показують нотатку, аудит — лише id.
- Власник: `review` NONE/OPEN/ANSWERED, лише поки hold.
- Знайдено й виправлено: `/me/classifieds` вимагав глобальну роль host, а агент
  організації з акаунтом guest отримував повідомлення, але не бачив лістинг.
- Без міграції; відкат до S2+S3 BLOCKED (операційно).

**Статус:** BUILDER VERIFIED · MILESTONE AUDIT DEFERRED (D-88); у `main` не
злито. Production: NOT READY, NOT DEPLOYED.

## 2026-10-03 — TASK-015 S5 у main; Slice 4a: модерація повідомлень

**Інтеграція S5:** точний кандидат `3146fed3` злито `--no-ff` у `main`:
`1de34bf550e55c0e4e28d78090f0720d6812287e` (дерево = кандидат).

**Slice 4a** ([задача](tasks/TASK-015-S4A-message-moderation.md); D-96; PD-1…PD-9):
- `POST /v1/reports` приймає MESSAGE: лише поточна сторона розмови, не своє й не
  SYSTEM-повідомлення; сторонній і неіснуюче — той самий 404; спільна квота.
- Модератор бачить повідомлення ± 2 сусідніх з тієї ж розмови (два обмежені
  запити), кожен доступ — аудит лише з id.
- CONTENT_REMOVED: `redacted_at` + код причини, тіло зберігається як доказ;
  учасники отримують `body: null`, `moderation_state: REMOVED` (на рівні
  моделі). Зняття видалення в S4a немає.
- Конфлікт інтересів: поточна сторона розмови, повноваження на власність,
  автор, живий репортер.
- Відкат до S5 — BLOCKED як бар'єр безпеки/приватності.
- L9: технічно реалізовано, потрібна юридична валідація до запуску.

**Статус:** BUILDER VERIFIED · MILESTONE AUDIT DEFERRED (D-88); у `main` не
злито. Production: NOT READY, NOT DEPLOYED.

## 2026-10-03 — PROGRAM-001: S4a у main; P0; TASK-015 Slice 4b

**S4a:** точний кандидат `ff433303` (зовнішнє рев'ю GPT-5.6 Sol, CI 37080274514)
злито `--no-ff` у `main`: `03268432f664ec6283f427b2f528a8bb6f814065` (дерево = кандидат).
Програмна гілка: `claude/PROGRAM-001-product-growth-frontend`.

**P0 (CI-докази):** провалені тести тепер іменуються в публічних анотаціях
check-run (логи потребують прав адміністратора). Перший такий прогін назвав
справжню причину періодичних падінь Test: SQLite-тест `/healthz` з межею 1 с
під 45 потоками. Межу змінено на 5 с (черговий запит чекав би 30 с); тест
блокування міграції PR-002 тепер вимірює лише очікування блокування.

**Slice 4b** ([задача](tasks/TASK-015-S4B-engagement-safety.md); D-97; G-14):
- `close_engagement` лише для VISIBILITY_LIMITED з SCAM/FAKE/SAFETY: закриває
  активні розмови (нейтральний SYSTEM-рядок) і скасовує майбутні перегляди.
- Підтвердження перегляду при утриманні — 409 LISTING_HELD.
- CONVERSATION FEATURE_RESTRICTED — закриття, остаточне; повторний контакт тим
  самим запитувачем у тій самій публікації заборонено (G-14).
- MEDIA CONTENT_REMOVED — RESTRICTED без руйнування (зв'язки, файл, байти
  зберігаються); аудитований перегляд для модератора.
- PostgreSQL-тести знайшли дефект, прихований SQLite: `FOR SHARE` на сутності з
  eager outer join; виправлено (`core.db.lock_row`). Також виправлено порядок:
  рядок закриття завжди останній.

**Статус:** BUILDER VERIFIED · MILESTONE AUDIT DEFERRED (D-88); на програмній
гілці, не в `main`. Production: NOT READY, NOT DEPLOYED.

## 2026-10-03 — PROGRAM-001: S4b — виправлення після adversarial review; GROWTH-001

**S4b, ремонт** (спеціалізований агент-рецензент, лише читання):
- P1: маршрут перевірки завантажень міг знову схвалити фото з RESTRICTED → тепер 409.
- P2: взаємоблокування між рішенням щодо розмови/повідомлення та close_engagement
  (через FK-блокування) → лістинг блокується першим (FOR KEY SHARE). Перша спроба
  (FOR NO KEY UPDATE) порушувала інваріант S3 R6 — відкликано.
- P3: обмежувати можна лише активну розмову; assign/stage блокують рядок.
- Мутаційне тестування: 24/24 вбито.

**GROWTH-001** ([фундамент](growth/GROWTH-001-marketplace-growth-foundation.md); D-98, D-99):
- рішення засновника G-1…G-15 записано (D-98);
- у outbox — факти вимірювання: зміни статусу лістингу, переходи переглядів
  (хто скасував), результат перегляду, стадія ліда; без зміни схеми;
- METRICS-v1, EVENTS-v1, ATTRIBUTION-v1, EXPERIMENTS-v1, DATA-QUALITY-v1,
  UNIT-ECONOMICS-v1, PRIVACY-CONSENT-v1; каталог AsyncAPI узгоджено з кодом.

**Статус:** на програмній гілці, не в `main`. Production: NOT READY, NOT DEPLOYED.

## 2026-10-03 — PROGRAM-001: DESIGN-001

[Фундамент](product/DESIGN-001-product-ui-foundation.md) (D-100): IA та сценарії
(шукач, власник, модератор), 16 принципів як критерії приймання, адаптивна
стратегія, карта станів UI ↔ домен, модель помилок, правила польських текстів,
URL-кодек і noindex за замовчуванням, Design System v1 (токени: основна кнопка
brand-600 для AA, текст 16 px, статусні/картографічні токени), 12 прогалин API.

Figma (*Homies — DESIGN-001 Seeker v1*, приватний файл): змінні, 12 текстових
стилів, 9 компонентів, десктопні Home / Результати / 404. Детальна сторінка має
дефект обрізання, мобільні макети не створено — вичерпано ліміт MCP-викликів
тарифу Starter. Це рішення засновника (оновити тариф або прийняти).

## 2026-10-03 — PROGRAM-001: FE-001 і FE-002

**FE-001** ([фундамент](frontend/FE-001-foundation.md)): `frontend/web` на
Next.js 16 / React 19 / TS 5.9 / Node 24, точно запінено. BFF: токени лише в
`__Host-` httpOnly cookies, allowlist-проксі `/bff/v1`, single-flight refresh
(бекенд відкликає токен при refresh), CSRF (Sec-Fetch-Site + Origin + заголовок),
пересилання IP клієнта й request id до бекенду; у production без
`TRUST_PROXY_HOPS ≥ 1` сервер не стартує. `proxy.ts`: nonce-CSP, заголовки
безпеки, noindex-вимикач. Типізований клієнт з OpenAPI + перевірка дрейфу;
одна модель помилок (503 на запис = результат невідомий). Польський каталог +
Intl. Аналітика лише через consent-gate (без згоди нічого не емітиться; без
вендорних SDK — G-12).

**FE-002** ([шукач](frontend/FE-002-seeker-search-detail.md)): головна з пошуком
і «Najnowsze w Krakowie», результати `/wynajem/{miasto}/{obszar}` (фільтри як GET-
форма з живим лічильником, сортування, чипи, порожній стан зі справжніми
послабленнями), карта (maplibre лише в режимі карти, без тайлів за
замовчуванням — G-11, стеки замість вигаданих позицій), сторінка оферти
(витрати, факти, свіжість, приватність локації). Бекенд адитивно:
`ClassifiedOut.facts` (G1), `GET /v1/geo/localities/by-slug` (G7), fictional
E2E-seed.

**Вивчено:** `loading.tsx` на маршруті з `notFound()` дає soft-404 (200) —
прибрано; E2E-бекенд без вимкнених лімітів = 429 (усі воркери з одного IP);
`networkidle` ненадійний через відкриті prefetch-запити.

**CI:** GROWTH/DESIGN впали на pin-тесті freshness (нові факти) — виправлено,
факти запінено точно (b7df168).

**Статус:** на гілках програми, не в `main`. Production: NOT READY, NOT DEPLOYED.

## 2026-10-04 — PROGRAM-001 у main; рішення D-102; DESIGN-001C; чернетка FE-003

**Злиття:** рев'ю GPT-5.6 Sol (прийнято з умовами) + схвалення засновника →
точний кандидат `779b30f` влито в `main` (`c32ac63`, дерево = кандидат).

**D-102 (канон 04a §24):** `floor` публічний, `floors_total` ні; паркінг у
місячному підсумку лише як обов'язковий платіж (вибір «опційний» у вводі
власника — прогалина моделі, підсумки не змінено); точна адреса/місце зустрічі
лише після CONFIRMED і лише учасникам (моделі ще немає — нічого не
розкривається); F6 — обмежений за G-14 запитувач не може запросити перегляд
для того самого покоління публікації. **F6 виправлено в коді** (409
`RECONTACT_BLOCKED`), тести SQLite + PG, canary-мутант вбито.

**D-103:** напрям 1C Dzielnica; DESIGN-001C у роботі в Claude Design; жодних
токенів 1C у production до схваленого handoff.

**FE-003:** інвентаризація бекенду і чернетка контракту
(`docs/tasks/FE-003-save-conversation-viewing-DRAFT.md`); реалізація не
дозволена. Бета-блокери: BG-1, BG-5, маршрути постачання за PropertyAuthority,
G9, G4-ввід, явне джерело скасування перегляду.

## 2026-10-04 (пізніше) — FE-003: фінальний кандидат контракту r2; D-104

**Контракт:** звірено з кодом `995b05f` (схема `a3c5e7f9b1d4`). Паркінг входить
у `monthly_total_estimate` — узгоджено з G4. Рев'ю засновника/GPT: *PASS WITH
REQUIRED CHANGES* → рішення **D-104** (канон 04a §24): G-14 скасовує майбутні
перегляди обмеженого запитувача (атомарно, з явним джерелом скасування) і
блокує показ телефону; власник бачить «Ім'я І.»; «Zgłoś wiadomość» у FE-003c;
1C-токени — окрема FE-VIS-001; публічні **похідні** слоти для PUBLIC-оголошень
(бекенд + security review). Нові передумови: BP-7 (заборона скасування після
початку) — обов'язкова; BP-9 (верифікація PropertyAuthority для приватної
взаємодії — security gate); BP-10 (ідемпотентні повідомлення); BP-11
(публічні слоти). Борг DEBT-1: прострочені REQUESTED.

**Нові питання:** OD-7 (репорт вимагає верифікації, повідомлення — ні), OD-8
(повторний reveal для обмеженого запитувача).

**Статус:** `FE-003 IMPLEMENTATION AUTHORIZED: NO`; гілка
`claude/FE-003-contract`, не в `main`.

## 2026-10-04 (фінал) — FE-003: контракт схвалено; D-105

Фінальне рев'ю засновника/GPT: *CONDITIONALLY APPROVED* → обмежений прохід r3.
**OD-7:** скарга на чуже USER-повідомлення учасником розмови — без вимоги
верифікованого e-mail/телефону (лише MESSAGE; LISTING зберігає вимогу) → BP-12.
**OD-8:** G-14 блокує і новий, і повторний показ телефону; перевірка перед
fast path повтору (BP-8). **BP-9:** канонічне правило — приватна взаємодія
(MANAGE_MESSAGES / MANAGE_VIEWINGS) лише через VERIFIED PropertyAuthority;
захисти від конфлікту інтересів не звужуються. **OD-1/F6:** прибирання
наявних майбутніх переглядів ≠ генераційний гейт нової взаємодії; поле
покоління у Viewing не додається. Нових суперечностей не знайдено.

**Статус:** `FE-003 CONTRACT APPROVED — IMPLEMENTATION NOT AUTHORIZED`;
`FE-003 IMPLEMENTATION AUTHORIZED: NO`. Гілка `claude/FE-003-contract`, не в `main`.

## 2026-10-05 — P-0: DESIGN-001C implementation handoff (чернетка на рев'ю)

Створено `docs/design/DESIGN-001C-HANDOFF.md` з `main` `c87616a`: лише правила,
відновлювані з канону, контракту FE-003, DESIGN-001, DESIGN-SYSTEM-v1,
UI-STATE-MAP і FE-002 (сирий `.dc.html` 1C недоступний — нічого з нього не
взято). 30 розділів + IMPLEMENTATION BINDING CHECKLIST; 8 невирішених
візуальних питань (U-1…U-8) і 7 розбіжностей між документами (C-1…C-7), серед
них: «Odwołane przez Homies» у UI-STATE-MAP проти контракту; IA Panel проти
ContextSwitch; фільтри — `<details>`, не діалог.

**Статус:** P-0 READY FOR FOUNDER/GPT REVIEW; `FE-003 IMPLEMENTATION AUTHORIZED: NO`.

**P-0 рев'ю (2026-10-05):** *PASS WITH BOUNDED OWNER DECISIONS* → `P-0 APPROVED —
IMPLEMENTATION BINDING READY`. Вирішено: C-1 (лише «Oglądanie odwołane»), C-2/U-8
(IA Panel: `/panel/leady`, `/panel/ogladania`; ContextSwitch = Szukam ↔ Panel),
C-3/U-3 (повний CostBreakdown угорі на мобільному), U-2 (dock ховає нижню
навігацію на деталі), U-4 (слоти ≥ 1024 — модальний діалог, підтвердження —
наступний крок), U-6, C-4…C-7. Невирішені й неблокуючі: U-1, U-5, U-7 (FE-VIS-001).

## 2026-10-05 — Поправка засновника HM-1: карта на Home (docs-only)

У `DESIGN-001C-HANDOFF.md` додано §31 (HM-1) і U-9: Home має функціональну
карту/дослідження районів Кракова (десктоп: пошук ліворуч, карта праворуч;
мобільний: окрема повноширинна секція під пошуком); Home-карта ≠ карта
результатів (без десятків пінів); вибір району → результати за канонічною
формою `/wynajem/{locality-slug}/{area-slug}` (slug з geo API, нічого не
вигадано); лише реальні лічильники; D-103 повністю чинний. Власник —
FE-VIS-001, не FE-003. Залежності: геометрія районів (у geo API немає),
лічильники по районах (агрегату немає), провайдер мапи (G-11).
Гілка `claude/P-0-home-map-amendment` від `main` `673b61e` (P-0 уже злито).

## 2026-10-05 — BP-1: стабільні коди відмов (FE-003 передумова)

Від `main` `dc74da3` на `claude/BP-1-stable-api-codes`. 16 кодів у наявній
конвенції `"CODE: текст"` у `detail` (OWN_LISTING, VIEWINGS_NOT_OFFERED,
SLOT_NOT_OFFERED, SLOT_FULL, VIEWING_ALREADY_BOOKED, VIEWING_STATE_CONFLICT,
VIEWING_CHANGED, VIEWING_TIME_PASSED, VIEWING_NOT_STARTED, MESSAGES_ONLY,
PHONE_NOT_VERIFIED, REVEAL_QUOTA, CONVERSATION_QUOTA, SAVED_LIMIT,
SAVED_SEARCH_DUPLICATE, SAVED_SEARCH_LIMIT); HTTP-статуси, квоти, ліміти,
авторизація і стани переглядів без змін. Нове: `Retry-After` для
CONVERSATION_QUOTA з ковзного вікна. Вимкнені налаштування переглядів тепер
VIEWINGS_NOT_OFFERED (раніше «slot not offered»). Повний прогін 1874 passed;
hostile review: 0 blocker / 0 material. Контракт: `docs/tasks/BP-1-stable-api-codes.md`.
`FE-003 IMPLEMENTATION AUTHORIZED: NO`.

## 2026-10-05 — BP-2 + BP-7: контракт API переглядів

Від `main` `6be148b` на `claude/BP-2-BP-7-viewing-api-contract`. **BP-2:**
`viewing-slots` → типізований `ViewingSlotsOut {slots, duration_minutes,
timezone}`; `timezone` — IANA-зона з налаштувань переглядів (і для вимкнених),
`null` без налаштувань; авторизація, видимість і похідні слоти без змін
(`+00:00` → `Z`, той самий момент). **BP-7:** скасування з моменту початку
(`now >= starts_at`) → 409 `VIEWING_STARTED` для обох сторін, REQUESTED і
CONFIRMED; термінальні стани — як і раніше `VIEWING_STATE_CONFLICT`; лок і CAS
без змін; без expiry, джерела скасування, G-14-прибирання, міграцій. Повний
прогін 1895 passed; hostile review: 0 blocker. Борг: часові перевірки модуля
переглядів на app-clock (04a §20). `docs/tasks/BP-2-BP-7-viewing-api-contract.md`.
`FE-003 IMPLEMENTATION AUTHORIZED: NO`.

**BP-7 корекція (рев'ю засновника/GPT):** рішення про скасування тепер на
годиннику БД (`freshness.db_now(db)`, 04a §20) — один момент для перевірки,
`cancelled_at` рядка і fact. Інші app-clock перевірки модуля переглядів не
змінено — окремий борг.

## 2026-10-06 — BP-12: скарга на повідомлення без верифікованого контакту

Від `main` `6adca78` на `claude/BP-12-message-report-verification-exception`
(D-105 / OD-7). У спільному `_validated` — явний прапорець
`require_verified_contact`: LISTING `True` (ворота без змін, і далі перед
пошуком цілі), MESSAGE `False`. Решта без змін: автентифікація, `side()` до і
після локу, 409 для SYSTEM/власних, однаковий 404 для сторонніх і відсутніх,
причини/текст/OTHER, дублікати, спільні квоти, локи, поля верифікації у
модератора. Неверифікований сторонній тепер отримує 404 замість 403. OpenAPI:
403 — лише LISTING. Повний прогін 1900 passed; hostile review 0 blocker /
0 material. `docs/tasks/BP-12-message-report-verification-exception.md`.
`FE-003 IMPLEMENTATION AUTHORIZED: NO`.

## 2026-10-06 — TASK-016: репозиторій як єдине джерело правди (документація)

Від `main` `a7756e1` (злиття BP-12, CI `37417946174` зелений) на
`claude/TASK-016-source-of-truth-docs-reconciliation`; лише документація.
Phase A (read-only аудит `6adca78`) знайшла: застарілий README («next work» з
уже злитими задачами), `PROJECT-STATUS` з `next_task: PROGRAM-001`, відсутні
P-0/HM-1/BP-1/BP-2+7 у roadmap і convergence, «not merged» у злитих задачах,
суперечливий DR-ранбук (`alembic downgrade`), іменований комерційний
benchmark у каноні 07 §5, невизначені родини ідентифікаторів. Зроблено:
рішення засновника **D-106** (репозиторій — єдиний довговічний system of
record; чати, пам'ять агентів і стан дизайн-інструментів — лише вхідні дані;
відсутнє першоджерело — прогалина, а не реконструкція; дослідження
ненормативні; `PROJECT-STATUS` — єдиний власник волатильного статусу; HEAD
визначає Git) і **D-107** (індекс походження P-0 і HM-1, без нової
семантики); 05 §14 і крок узгодження індексу в 05 §7; 00 — кваліфікатор
рішення засновника і `docs/research/**` поза драбиною; 07 §5 — незалежна
доктрина ринкових доказів; новий `docs/research/README.md` (MARKET-001 —
окрема майбутня задача); `HANDOFF-INDEX`; TRACEABILITY — нові родини,
колізії, п'ять ідентичностей походження, правило самопосилання;
`PROJECT-STATUS` розділяє останню формальну базу (IBB-001), останній
code-bearing стан `main` (`a7756e1`) і HEAD з Git; disposition-рядки у
злитих задачах. 01/02/03 не реконструйовано — прогалини лишаються; D-88
milestone — CANONICAL DECISION REQUIRED. Наступна інженерна задача: BP-10
(не розпочата). `FE-003 / FE-VIS-001 IMPLEMENTATION AUTHORIZED: NO`;
`PRODUCTION READY: NO`; `DEPLOYMENT: NO`.

## 2026-10-11 — AGENT-001: multi-vendor agent foundation (candidate)

Founder-authorized Codex Session B in an isolated feature worktree: six read-only
Claude specialists and six Codex roles, bounded routing and mandatory escalation,
Copilot instructions, corrected micro-cycle/security-probe skills, opt-in bounded
context archives. Product code and canonical decisions are outside scope.
Contract: `docs/tasks/AGENT-001-agent-foundation.md`; actual validation evidence and
limitations: `docs/engineering/AGENT-001-AUDIT.md`. Candidate pending founder decision;
no merge or deployment. BP-10 Session A is not repeated.

## 2026-10-10 — BP-10 Phase B: ідемпотентні відправки повідомлень (кандидат, не змерджено)

**Зроблено** (гілка `claude/BP-10-idempotent-message-send` від `be150da`;
D-108; [контракт](tasks/BP-10-idempotent-message-send.md)):
- `messages.client_message_id` + частковий UNIQUE `uq_messages_sender_client_message`
  (sender, key); міграція `11d778ab87a3` (EXPAND, rollback BLOCKED, migrate first);
  port deviation #23.
- Обидва маршрути відправки вимагають `client_message_id` (UUID v4); той самий ключ →
  201 з тим самим повідомленням (replay нічого не пише); інше тіло чи ціль → 409
  `IDEMPOTENCY_KEY_REUSED`; доступ на append перевіряється першим (ключ — не capability).
- Транзакційний advisory-лок (sender, key) до будь-якого row-lock і до будь-якої
  відмови; lookup окремою інструкцією (READ COMMITTED). `hide_parameters=True` для PG;
  IntegrityError → повний rollback → свіжий lookup → replay/409, інакше санітизована
  помилка без DETAIL. Лічильник `homies_message_idempotency_total{route,outcome}`.
- FE-003 доповнено (CF-22, §1.2, §3.2, §6.6, §9.1, §10.1); код зареєстровано в BP-1;
  IMPLEMENTATION-CONVERGENCE і RELEASE-AND-MIGRATION оновлено.

**Вивчено:**
- Allowlist Phase A пропустив тести, що закріплюють голову схеми й форму ланцюжка
  (`test_moderation_core`, `test_schema_compat`, `test_release_pg`) і записи
  release-policy: grep літерала голови не знаходить тестів, які беруть голову з графа,
  але жорстко задають кількість кроків. Майбутній Phase A із міграцією має їх
  інвентаризувати.
- SQLite повертає `DateTime(timezone=True)` без зони (UTC) — у SQLite-тестах
  порівнюємо моменти, на PostgreSQL рядки збігаються точно.
- Advisory-лок несе навантаження лише в тристоронній інтерлівінгу (T22): у двосторонній
  гонці unique-індекс тримає сам, тож мутанти «без лока» вбиває тільки PG-харнес T22.
- Скіл `micro-cycle` містить застарілі інструкції (push у `main`) — не застосовано;
  діють поточні правила гілки й злиття.

**Далі:** Phase C (C1, C2, обов'язковий Codex-аудит) по точному SHA кандидата;
`MERGE AUTHORIZED: NO`; FE-003 keyed-відправки — лише коли BP-10 на всіх інстансах.

## 2026-10-11 — BP-10: незалежний аудит і staging доказів прийняття

На окремій `codex/BP-10-acceptance-integration` від frozen implementation
`c385136c93826879b41509f1e30533ef46eee64c` — лише документація/докази,
за явним дозволом засновника. Код, міграції, тести, generated API і гілки
BP-10/AGENT-001 не змінено. Оригінальний Codex-аудит скопійовано байт-у-байт
у `docs/reviews/2026-10-11-bp10-codex-final-audit.md`; SHA256
`5b289d02391b7f049df65c71c2e4e6cb4a2fa6d48241100e4520d36678a9461a`.
Вердикт PASS_WITH_NONBLOCKING_NOTES: P0/P1/P2=0, P3=4, NOTE=5.

**D-109:** затверджено лише вузький CX-01 exception (власний rejected key
відправника в `detail[].input` HTTP 422), CX-02 temporal authority debt без
твердження про незмінну частоту/відсутність amplification, CX-03 malformed
Unicode500 debt, CX-04 permanent T22 coverage/cleanup/oracle debt. У BP-10 §8
є локальні DEBT-1…3, власники й критерії закриття; repairs не зроблено й не
авторизовано. Усі п'ять NOTEs збережено, зокрема raw PG DETAIL і EXPAND /
rollback BLOCKED; all 28 semantic kills не сертифіковано. Receipt зберігає
хеші C1/C2/builder і шість підтверджених scope extensions.

Окремо засновник схвалив AGENT-001 як постійну configuration foundation
(шість Claude specialists + шість Codex roles); native dispatch лишається
неперевіреним, vendor caches/memories не названо синхронізованими. PR #5
не змінено; це не prerequisite FE-003. Рекомендований порядок рішень:
BP-10, потім reconciliation AGENT-001; обидва DEVLOG entries треба зберегти.

Це staging, не вже виконаний merge. Після окремо дозволеного merge BP-10
наступні BP-5 + BP-6 потребують власного контракту/дозволу. IBB-001 — остання
формальна база, IBB-002 немає. BB-11 лишається all-serving-instances gate.
BP-10 / AGENT-001 MERGE AUTHORIZED: NO;
FE-003 / FE-VIS-001 IMPLEMENTATION AUTHORIZED: NO;
PRODUCTION READY: NO; DEPLOYMENT: NO.

## 2026-10-11 — Фінальна авторизація інтеграції та BP-5/BP-6 (D-110)

Засновник прийняв BP-10 та конфігурацію AGENT-001 для подальшої розробки
і дозволив послідовні history-preserving merges PR #6, потім PR #5 після
reconciliation та required CI. Попередній staging entry і D-109 залишено
без переписування; чотири P3, п'ять NOTEs та технічний борг збережено.
Це запис дозволу, не вигаданий merge SHA: інтегрований статус набуває сили
після відповідного merge; фактичні SHA/CI визначають Git і PR.

Після обох інтеграцій Codex — тимчасовий єдиний writer для BP-5, потім BP-6;
контракт, код, тести, feature-branch commits/push і Draft PR дозволено.
Нова R2 реалізація потребує окремого незалежного exact-SHA review та нового
дозволу на її merge. Native routing AGENT-001 лишається NOT VERIFIED там,
де його не спостерігали; це прийняте неблокуюче обмеження.
IBB-001 без змін; EXPAND / rollback BLOCKED / migrate-first / BB-11 gate
збережено; FE-003/FE-VIS-001 не авторизовані; production/deployment — NO.

## 2026-10-11 — BP-10 інтегровано; reconciliation AGENT-001 (D-110)

PR #6 змерджено звичайним GitHub merge зі збереженням історії:
`064be3e1827d279890a9e026e9b1a48e476d7dbd`, дерево
`40b438dc8b596459633d0eabd8e73113763944c9`. Candidate
`a936e7a127c6eabff87a1f328f47321c15281bfc`, CI `38129196394` SUCCESS 6/6.
Merge tree дорівнює перевіреному candidate; audited code, report SHA256 і D-109
не змінено. Перевірку post-merge CI веде GitHub; тут немає твердження про
результат незавершеного запуску.

PR #5 reconciled з цим main у власному worktree. Єдиний конфлікт DEVLOG
вирішено збереженням обох повних історичних entries: AGENT-001, потім BP-10
staging і фінальної авторизації. Всі agent definitions, конфігурації,
permissions, skills/hooks і privacy rules збережено. AGENT-001 ACCEPTED FOR
CONTINUED DEVELOPMENT; INTEGRATED набуває сили після PR #5 merge та required
CI. Це не твердження про ще не створений merge SHA. Native dispatch лишається
NOT VERIFIED, де runtime не був доступний; попередні static/runtime evidence
не повторювалися. Далі авторизовані BP-5, потім BP-6, окремий R2 review і Draft
PR без дозволу на його merge. IBB-001 без змін; FE-003/FE-VIS-001 та deployment
не авторизовані, production NOT READY.


## 2026-10-12 — Integration receipt and BP-5 candidate (D-110)

PR #5 normally merged as `74a7065e167e6cea8d4251a17138ffe775b02a54`,
tree `735e1557a1362c0070f815c4875bab7fa69920f8`, identical to reconciled
candidate `ff6392e410dca239017dbf6c5a668e353d1a230b` (CI `38152688469`,
SUCCESS 6/6). PR #6 post-merge CI `38152493505` also SUCCESS 6/6.
Final main CI `38217864176` pending at this entry. Original BP-10 and
AGENT-001 ancestry, immutable audit report, D-109, both complete DEVLOG
entries, six Claude/six Codex specialists and their permissions preserved.
Native dispatch remains NOT VERIFIED where unavailable; no new claim of
shared vendor memory/cache. IBB-001 unchanged; production/deployment NO.

BP-5 implemented on the dedicated BP-5/BP-6 branch: durable immutable
REQUESTER/PROVIDER/HOMIES attribution in model, writes and API; generated
OpenAPI/types; migration `23e89acb98b4` after `11d778ab87a3`. Historical
unknowns retain a sealed private legacy exception; no invented actor.
Strict database guards reject missing new sources and changes to known
sources. Actual old-writer incompatibility is proven, so the migration is
BARRIER / rollback BLOCKED under release policy, refining the preliminary
FE-003 EXPAND estimate. Historical BP-10 restrictions remain intact.

Completed checks so far: targeted SQLite 85 passed; PostgreSQL backfill,
guards, old-writer and round trip 1 passed; release/schema/OpenAPI 87 passed;
ruff clean, mypy clean (126 files), generated frontend types/typecheck pass.
Broader PostgreSQL/restore evidence and the later BP-6 slice are pending.
This is implementation evidence, not independent acceptance. Separate
exact-SHA R2 review, required CI and Draft PR remain due; new PR merge is
not authorized. FE-003/FE-VIS implementation remains unauthorized.

BP-5 slice completion: PostgreSQL regression 68 passed; strengthened restore
attribution/immutable guard drill 1 passed after correcting its requester-token
fixture. Final integrated main CI `38217864176` SUCCESS 6/6. BP-5 is ready as a
coherent implementation commit; continue immediately with BP-6. Full candidate
CI and independent review are still pending, not waived.


## 2026-10-12 — BP-6 implementation candidate (D-104/D-105, D-110)

G-14 now cancels the restricted requester's existing future REQUESTED/CONFIRMED
viewings on that listing, strictly after the decision's database instant,
regardless of publication generation. Listing FOR NO KEY UPDATE orders the
restriction against new requests/confirmations before conversation/viewing
locks; concurrent party cancellation preserves its winning source. Atomic
HOMIES attribution, cancellation facts with decision ID, and neutral notices
to requester and current MANAGE_VIEWINGS providers. No allegation/reason in
viewing notices; no change to F6's separate generation gate or BP-10 behavior.

Targeted real PostgreSQL 10 passed (eight observed blocking schedules plus
boundary/isolation/rollback/repeats and republish). Ruff/mypy clean. Full suite,
required CI, independent exact-SHA review and Draft PR are pending. The code
is a candidate only; production/deployment NO; new PR merge not authorized.


## 2026-10-12 — BP-5/BP-6 bounded verification repair

Draft PR #7 opened on candidate `f7e7280`; separate reviewer reproduced four
obsolete regression-test expectations caused by the new source CHECK and
intentional earlier G-14 listing lock. Updated only those test oracles and
thread cleanup; product code unchanged. New source guard and original
cancellation timestamp guard are both asserted. Builder PostgreSQL rerun
14 passed, Ruff/diff checks clean. Initial local full run was interrupted
(542 passed/5 failed/1 skipped), including a fixture-setup 401 not attributed
conclusively; no full-pass claim. Full exact-head CI and the reviewer's delta
verification remain gates. New provider notice recipients inherit BP-9/BB-10
authority-qualification debt. No deployment or new PR merge authorization.

## 2026-10-13 — BP-5/BP-6 final migration-head pin

Full Linux CI on `fec9993`: 1982 passed/1 failed/1 skipped; only failure was
an old current-Alembic-head literal in test_moderation_core. Corrected that
literal/comment without changing product code; targeted head/release/schema
82 passed. Independent reviewer confirmed previous bounded repairs (12 passed)
and closed the original verification finding. New exact-head CI and the final
test-only delta review remain required. PR #7 stays Draft; no merge/deployment.

## 2026-10-14 — D-111 founder BP-5/BP-6 acceptance and BP-8 execution
Founder accepts exact b400bc9ea8f638e5915c9892b29abe444db7d242 with independent
PASS WITH NONBLOCKING NOTE. PR #7 merged normally as
38db9c100eae331fbe978432c9197d5ceb893121, tree225cc074f8358b521bbf79f033b57313ebe7821e.
Candidate CI38363820860 SUCCESS6/6; main run38546637969 started.
Full independent reports are archived byte-for-byte in docs/reviews; final
BP56-independent-review-b400bc9-final.md SHA256
fe185b69d0a9238a34422bd4b0a038b0dfeab50fd5ef05e4c25c32b9cf0a9d04.
BARRIER/rollback BLOCKED, sealed historical NULL, BP-9/BB-10 notification
VERIFIED-root gate and all technical debt retained. Local Docker clock
instability is not a certified application defect. IBB-001 unchanged;
FE-003/FE-VIS not authorized; production NOT READY/NOT DEPLOYED.
Codex authorized as sole bounded BP-8 writer under D-104/D-105 OD-2/OD-8:
block current-generation restricted new AND repeat contact reveal before
repeat fast path with neutral RECONTACT_BLOCKED/no phone. Preserve later
generations, normal authorization, quotas, repeats and audit semantics.
Contract, implementation, tests, feature-branch commit/push and Draft PR
are authorized immediately, separate exact-SHA review per governance9.
New BP-8 PR merge is NOT authorized; no general BP-5/BP-6 re-audit.

## 2026-10-14 — BP-8 G-14 phone restriction candidate
Founder-authorized D-111 implementation: listing FOR SHARE OF lock and refreshed generation, G-14 before repeat fast path, revalidation after rollback fallback. Same current-generation restriction; later generation normal rules. Private phone/refusal/audit and quota tests, real PG blocking observations. Combined focused31passed; Ruff/mypy126/OpenAPI6/type generation+typecheck passed. Contract BP-8-contact-reveal-restriction.md records actual initial failures/corrections. Exact-head CI and independent review pending; Draft PR only, no merge/deploy.

## 2026-10-16 — HOMIES-DELIVERY-002 / BP-8 integration

Merged exact accepted BP-8 PR #9 normally as4ed8fe8; candidate/tree unchanged,
ancestry verified. Archived independent report byte-for-byte. Recorded D-112
full founder directive and conditional FE-003 authorization. No product code
changed in this documentation branch. Product implementations use separate
branches and Draft PRs; mandatory independent reviews remain separate.

## 2026-10-16 — BP-9 verified private engagement candidate

Founder HOMIES-DELIVERY-002 / D-105: Codex is sole bounded BP-9 writer from
integrated BP-8 `4ed8fe8ab334a8d8e344b80e266da2be3b661aee`. Private provider
engagement now requires VERIFIED, in-force, scoped authority; own requester
access and broader self-dealing/conflict guards remain. BP-6 provider notices
and assignment/provider participant capture use the tightened rule. Fresh
post-wait checks cover sends/replays, lead mutations and viewing actions;
this is the bounded CX-02 repair, not strict commit-time authorization.

Evidence: [BP-9 contract](tasks/BP-9-verified-engagement-authority.md).
Host conversation/viewing/BP-9 selection 100 passed; expanded targeted
SQLite/PostgreSQL/OpenAPI selection 117 passed and two inherited Windows
commit-deadline failures; the same two probes passed on Linux Python 3.12.
Two additional conservative-conflict tests passed. Ruff clean; mypy126 clean.
No migration or public API shape change. Independent exact-SHA review and CI
remain required; feature branch/Draft PR only, no merge or deployment.
IBB-001, BARRIER/rollback BLOCKED, all other debt and external beta BP-9/BB-10
gate retained until integration/verification. PROJECT-STATUS owner unchanged.

## 2026-10-16 — BP-3 provider listing enumeration

Added optional scope to GET /v1/me/classifieds. Default PUBLISH_LISTING preserves
existing owner-management output; MANAGE_MESSAGES and MANAGE_VIEWINGS use
VERIFIED effective authority and return only id/title/status/scope. Neither
projection grants rights to later operations. 35 focused/authority tests and6
OpenAPI checks passed; Ruff/mypy126/generated API/TypeScript checks passed.
Separate branch under HOMIES-DELIVERY-002, Draft only; independent review and
CI required. BP-9 remains prerequisite for private engagement and FE-003.

## 2026-10-17 — BP-11 public derived viewing slots (builder candidate)

Founder HOMIES-DELIVERY-002 sections5–6 executed from integrated BP-8 main.
Anonymous PUBLIC slot reads retain only UTC starts/duration/timezone; writes
remain authenticated. Replaced per-candidate occupancy SQL with three bounded
interval projections. Dedicated fail-closed IP budget, explicit trusted proxy
CIDRs/hops and preserved socket attribution; bounded date/row/CPU requests
refuse without partial availability. No migration, index, cache or deployment.

Identical synthetic PostgreSQL fixtures: 2488→8 HTTP SQL calls on large
schedules; max-days median7415→126ms, identical slot arrays. Detailed actual
checks/failures and limitations: docs/tasks/BP-11-performance.md. Builder
verification complete; required CI and separate exact-SHA review pending.
Draft PR only. IBB-001, existing debt and BARRIER/rollback BLOCKED preserved.

## 2026-10-16 — AGENT-002 candidate

HOMIES-DELIVERY-002 section 4: one implementation-orchestrator role per vendor,
six specialists and AGENT-001 hooks/settings preserved. Added deterministic
selection, exclusive shared-Git context claims, exact-SHA checkpoint recovery,
independent review and Draft-only preparation. 21 synthetic tests and Ruff pass.
Claude finds seven roles; invocation blocked by expired OAuth. Codex strict
project config loads; native named-role invocation NOT VERIFIED. See
docs/engineering/AGENT-002-EVIDENCE.md. No product code or deployment.

## 2026-10-17 — AGENT-002 independent-review repairs

Addressed A-01/A-02: orphan operation markers block selection/acquisition,
acquisition serializes with release, and task/checkpoint/Draft branch identity
is bound to the active claim and Git checkout. Added focused regression cases.
Builder verification and independent review remain separate; the new candidate
requires an exact-SHA addendum. No product code, merge or deployment changes.

## 2026-10-17 — BP-4 requester display projection

Provider conversation and viewing DTOs now include server-projected unverified
requester_display_name under BP9 authorization. FounderD113: first word and
last-word initial, one word unchanged, normalized whitespace/Unicode retained,
empty fallback Użytkownik Homies. Bulk queries select only account id/full_name;
no legal identity, email, phone or verification metadata is projected. Tenant
DTOs unchanged. 24focused/API checks passed; broader126pass2setuperrors with
4-case rerunpass; Ruff/mypy127/API/typecheckpass. Independent review and CI pending.

## 2026-10-25 — HOMIES-DELIVERY-002 protected integration

Founder D-114 executed through normal ancestry-preserving GitHub merges:
DEP-001, BP-3, BP-11, BP-9, AGENT-002, BP-4 and FE-003 are integrated. Each
current-base candidate passed the six required checks. PR16 composition is
incorporated through PR17 and closed with its ancestry receipt; no empty merge.
Exact merge/candidate/CI identities and retained limitations are reconciled in
PROJECT-STATUS. Original review reports remain byte-for-byte; all five newly
archived report hashes and the unchanged full archive were verified. This
final documentation reconciliation changes no application or CI source.
IBB-001 remains the last formal baseline; BARRIER/rollback BLOCKED, existing
debt and beta gates remain. FE-VIS-001 is not authorized. No deployment or
paid-provider activation. PR10 and final main retain required CI gates.

PR10's first final candidate hit a test-only authentication frame-queue race
(CI40174842047, 205/206 units passed). Controlled delayed registration reproduces
the failure; awaiting the registered frame passes, with all original assertions
and product code unchanged. R1 helper repair: 206/206 local units, typecheck and
lint passed; new exact-head Linux CI required. Historical failure is retained.

## 2026-11-06 — FE-UX-KRK-002: результати, карта, деталь Кракова

**Зроблено:** стан форм іде за URL (Back/Forward, чипси), фільтри не зсувають панель, близькі маркери групуються на екрані без зміни координат, картка карти доходить до кожної оферти, деталь показує ціну й дію на першому екрані, чесне розрізнення заявки й підтвердженого перегляду, іконка вкладки.

**Вивчено:** `foundation` падав на Edge через відсутню іконку й на базі PR25 теж; CI-браузер цього не бачить, тому додано окремий тест. `loading.tsx` не можна використати: стрімінг перетворив би 404 на 200.

**Далі:** незалежне рев'ю, інтеграція PR25, потім перенаправлення цього PR на main. Деталі: `docs/reviews/FE-UX-KRK-002-verification.md`.

## 2026-11-06 — FE-UX-KRK-002R: точкові виправлення

**Зроблено:** чесний час перегляду поки невідома зона, повернення лише туди, звідки відкрито оголошення, картка карти закривається разом зі зниклою групою, ціни в картці читаються заново, сортування до гідратації більше не губиться. Тести закомічено перед виправленнями.

**Вивчено:** bfcache у Chromium тут не спрацьовує через no-store, тому шлях відновлення покрито лише синтетичними подіями. Fallback UTC для відсутнього розкладу є рішенням FE-003, його не змінено.

**Далі:** завершити рев'ю PR26, потім незалежне рев'ю цієї гілки. Деталі: `docs/reviews/FE-UX-KRK-002R-verification.md`.

## 2026-11-07 — FE-UX-KRK-002R: виправлення після незалежного рев'ю

**Зроблено:** фокус більше не губиться в картці карти, коли остання порція нічого не додала; доступні назви кнопок перегляду не називають години, поки зона невідома. Тести закомічено перед виправленнями.

**Вивчено:** мій висновок про еквівалентність мутанта C6 був хибний: без перевірки abort старе читання затирає нову сторінку. Перевірку лишено, сценарій закрито тестом, запис виправлено. Запускач мутацій більше не зараховує TypeError і таймаути.

**Далі:** CI і вузьке незалежне рев'ю нового SHA, окремо gate PR25. Деталі: `docs/reviews/FE-UX-KRK-002R-verification.md`.

## 2026-12-22 — FE-VIS-002 і DEP-002: новий вигляд продукту

**Зроблено:** головна починається з обіцянки, пошуку (тепер і за кімнатами) та справжнього прикладу повної вартості; картки, карта, сторінка житла і вхід перероблені. Демо-дані мають намальовані інтер'єри. Next.js оновлено до 16.4.6, закрито вразливості.

**Вивчено:** повний браузерний набір під навантаженням дав таймаути, які зникли на 4 воркерах і чистій базі. Перший прогін не вважаємо зеленим.

**Далі:** незалежне рев'ю, потім кабінет власника.

## 2026-12-22 — AUTH-001: вхід кодом на пошту або телефон

**Зроблено:** один потік входу й реєстрації без пароля, захист від заздалегідь зайнятої пошти, тести гонок на PostgreSQL. У Safari фокус повертається після закриття вікна; виправлено рівні заголовків і назви сторінок.

**Вивчено:** карта у Firefox перевіряється в Linux лише з xvfb і програмним WebGL. Справжнього SMS-провайдера немає.

**Далі:** обов'язковий аудит Codex, вибір провайдерів, регламент і політика приватності.

## 2026-12-24 — OWN-001: кабінет власника

**Зроблено:** власник додає житло за три кроки, завантажує фото, бачить, що далі й хто це робить, публікує однією кнопкою, змінює текст, ціну та години перегляду. Для команди з'явилися черги прав власності й нових фото.

**Вивчено:** тест виявив, що після невдалого збереження й виправлення адреси лишалася стара адреса; виправлено. «Збережено» більше не з'являється, коли жодне фото не прийнято.

Нестабільний браузерний тест виявився справжнім дефектом сайту: коли бекенд мовчав, `fetch` інколи не чув скасування і сторінка чекала безкінечно (12 з 48 запитів, 0 з 432 після виправлення в `deadline.ts`).

**Далі:** обов'язковий аудит Codex, окремий застосунок адміністратора (ADM-001).

## 2026-12-24 — ADM-001: застосунок команди

**Зроблено:** окремий застосунок `frontend/admin`: лічильники роботи, перевірка права власності, нові фото, розгляд скарг на оголошення, повідомлення й фото, історія дій, користувачі. Сесія 30 хвилин, лише для адміністраторів.

**Вивчено:** React очищає форму після дії, тому чернетка рішення губилася саме тоді, коли хтось вирішив раніше; тест це впіймав до релізу.

**Далі:** обов'язковий аудит Codex; другий фактор або VPN для адміністраторів до запуску.

## 2026-12-24 — LAUNCH-001: другий фактор, SMS, чернетки правил

**Зроблено:** адміністратор входить лише з кодом із застосунку; ключ видається тільки на сервері й не лежить у базі. Адаптер SMSAPI.pl. Чернетки регламенту й політики приватності польською. Рішення засновника D-115: аудит Codex на запит, один PR замість двох.

**Вивчено:** тестова заглушка SMS писала номер телефону в журнал; виправлено.

Годинник Docker раз на 12 с стрибає назад на 0,7 с, тому щойно виданий токен інколи відхилявся. Це причина давніх випадкових 401 у локальних тестах; тепер є допуск 5 с, корисний і для кількох серверів.

**Далі:** злиття засновником, облікові записи постачальників, юрист, тестовий сервер.

## 2026-12-24 — STAGE-001: тестовий сервер однією командою

**Зроблено:** комплект для одного сервера (сайт, адмінка, API, база, HTTPS, тестова пошта, нічні зашифровані копії), перевірка після запуску, відновлення. Відрепетировано локально і в CI. Сервера ще немає.

**Вивчено:** адаптер пошти не перевіряв сертифікат сервера, виправлено. Сайт пам'ятає список міст, тому після демо-даних його треба перезапустити.

**Далі:** рішення засновника про оренду сервера й домен.
