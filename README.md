# LendLoop

**Borrow what you need. Lend what you don’t.**

LendLoop is a neighborhood tool-lending board. Neighbors list the tools they own, borrow one for a date range, and coordinate the hand-off. Lending is closed out when the owner marks the loan as returned. Admins can remove listings, see every loan, and mark a lender as trusted. Two n8n automations send request notifications and daily overdue reminders.

Built with **Next.js (App Router) + TypeScript**, **Clerk**, **Convex**, and **self-hosted n8n** (Docker Compose).

## What is in the box

- **Public landing page** — company tagline, a read-only list of tools available right now (name and category only), and a “Sign in to lend or borrow” button.
- **Dashboard** (signed-in only) — five tabs: Browse tools, My listings, My requests, Incoming requests, and Admin (admins only).
  - Browse tools with availability, category filter, tool details, trusted-lender badge, and a borrow-request form.
  - List, edit, and remove your own tools (removal is a soft delete).
  - Approve or decline requests on your tools and mark approved loans as returned.
  - Recent automation activity is shown on each request card in **My requests** and **Incoming requests**.
  - Admin: all loans, remove any listing, mark or unmark a lender as trusted.
- **Convex backend** — schema, RBAC-enforced queries and mutations, scheduled outbound notifications, HMAC-authenticated HTTP endpoints, and idempotent reminder write-backs.
- **n8n workflows** — exported as JSON in [`n8n/`](n8n): request notifications, daily overdue reminders, and a shared error workflow.
- **Tests** — `node --test test/*.test.ts` covers HMAC signing/verification and the pure availability/date logic.

## How it fits together

```mermaid
flowchart LR
  Browser["Browser: Next.js app<br/>Clerk sign-in"] -- "queries/mutations with Clerk JWT" --> Convex["Convex deployment<br/>schema, RBAC, HTTP actions, scheduler"]
  Convex -- "signed POST<br/>scheduled action" --> n8n["n8n (Docker)<br/>request webhook + daily schedule"]
  n8n -- "signed POST<br/>/automation/overdue<br/>/automation/reminder-result" --> Convex
  Convex --> Tables["Tables: users, tools,<br/>requests, automationEvents"]
  n8n --> Mock["Mock notification log<br/>+ execution history"]
```

- **Next.js** renders the public page and dashboard. [`middleware.ts`](middleware.ts) protects `/dashboard(.*)` with Clerk. The UI only shows actions the user is allowed to attempt; every rule is enforced again in Convex.
- **Clerk** authenticates the browser and issues a JWT for Convex. [`convex/auth.config.ts`](convex/auth.config.ts) validates that JWT using the Clerk issuer domain and application ID `convex`.
- **Convex** is the single source of truth. Mutations write data and schedule the outbound notification action after commit. HTTP Actions expose the server-to-server endpoints n8n calls.
- **n8n** receives signed request events and runs a daily overdue job. Both workflows use only environment variables for secrets; the exported JSON contains no credentials.

## Repository map

```text
lendloop/
├── app/                         Next.js App Router pages and global CSS
│   ├── dashboard/page.tsx       Signed-in dashboard and tabs
│   ├── sign-in/[[...sign-in]]/  Clerk SignIn page
│   ├── sign-up/[[...sign-up]]/  Clerk SignUp page
│   ├── layout.tsx               ClerkProvider + Convex provider
│   ├── page.tsx                 Public landing page
│   └── providers.tsx            ConvexProviderWithClerk
├── components/                  Dashboard panels, tool/request forms, activity
├── convex/
│   ├── schema.ts                users, tools, requests, automationEvents
│   ├── users.ts                 profile sync, admin trust toggle
│   ├── tools.ts                 public/authenticated board, CRUD
│   ├── requests.ts              borrow lifecycle, admin view, internal automation
│   ├── automation.ts            "use node" action calling the n8n webhook
│   ├── http.ts                  HMAC-protected overdue + reminder endpoints
│   ├── lib/                     auth helpers, validators, error helper
│   └── _generated/              committed placeholders (see note below)
├── lib/                         shared pure helpers (security, availability, formatting)
├── test/                        node:test suites
├── n8n/                         exported n8n workflow JSON files
├── docker-compose.yml           self-hosted n8n
├── middleware.ts                Clerk route protection
└── .env.example                 placeholders only
```

> **About `convex/_generated`:** the folder is committed with small hand-written placeholders so `npx tsc --noEmit` and the Node tests work offline without a Convex deployment. Running `npx convex dev` (or `npm run convex`) generates the real files for your deployment and overwrites these placeholders. Do not hand-edit them afterwards.

## Data model

All dates are calendar dates in `YYYY-MM-DD` form, interpreted in UTC. Date ranges are inclusive on both ends. Availability is derived when reading: a tool is **lent** while an approved request covers today’s date; otherwise it is **available**.

| Table | Purpose | Fields | Indexes |
| --- | --- | --- | --- |
| `users` | One profile per Clerk subject. Created/updated by `users.sync` when the dashboard loads. | `clerkSubject`, `email`, `name?`, `role` (`admin` \| `user`), `trustedLender`, `createdAt` | `by_clerk_subject` |
| `tools` | A listing. Soft-deleted by setting `active: false`, so old requests stay readable. | `ownerId` (Clerk subject), `ownerName`, `name`, `category`, `condition`, `description`, `active`, `createdAt`, `updatedAt` | `by_owner`, `by_active` |
| `requests` | A borrow request and, later, a loan. | `toolId`, `ownerId`, `borrowerId`, `borrowerEmail`, `borrowerName`, `startDate`, `endDate`, `status` (`pending` \| `approved` \| `declined` \| `returned`), `reminderStatus` (`none` \| `sent` \| `failed`), `lastReminderAt?`, `reminderKey?`, `createdAt`, `updatedAt` | `by_tool`, `by_borrower`, `by_owner`, `by_status` |
| `automationEvents` | Short activity log shown in the app. | `requestId`, `toolId`, `type`, `message`, `createdAt` | `by_request` |

Categories: power tools, hand tools, garden, kitchen, camping, other. Conditions: new, like new, good, fair, well used. These lists live in [`lib/constants.ts`](lib/constants.ts) and are validated by the Convex argument validators and the mutation handlers.

## Roles and RBAC

Roles are `admin` and `user`. “Tool owner” is not a separate role: every signed-in user can list tools and borrow from someone else. Access is checked in Convex functions, not only in the UI.

| Action | Signed-out visitor | Signed-in user (not owner, not admin) | Tool owner | Admin |
| --- | --- | --- | --- | --- |
| View public board (available tools, name + category only) | Yes | Yes | Yes | Yes |
| View full board (availability, condition, description, owner name, trusted badge) | No | Yes | Yes | Yes |
| Create a listing | No | Yes (becomes its owner) | Yes | Yes |
| Edit a listing | No | No | Own listing only | No — admins may remove, not rewrite |
| Remove a listing (soft delete) | No | No | Own listing only | Any listing |
| Request to borrow | No | Yes, except own tools | Yes, on other people’s tools | Yes, except own tools |
| Approve or decline a request | No | No | Pending requests on own tools only | Only requests on tools they own |
| Mark a loan returned | No | No | Approved loans on own tools only | Only approved loans on tools they own |
| View “My requests” | No | Own requests only | Own requests only | Own requests (plus all loans below) |
| View “Incoming requests” | No | No (unless they own the tool) | Requests on own tools only | Requests on own tools only |
| View all loans | No | No | No | Yes |
| Mark/unmark a trusted lender | No | No | No | Yes |
| View automation activity for a request | No | Own request only (as borrower) | Own request only (as owner) | Any request |
| Call `/automation/*` HTTP endpoints | No | No | No | No — shared HMAC secret required; admin sign-in alone does not grant access |

Where each rule lives:

- **Users:** [`convex/users.ts`](convex/users.ts) — `sync` derives subject, email, and name from the Clerk identity; the client cannot choose its role or owner fields. `role` becomes `admin` only when the lowercased email is in `ADMIN_EMAILS`; otherwise the existing role is kept (new users get `user`). `setTrustedLender` calls `requireAdmin`.
- **Tools:** [`convex/tools.ts`](convex/tools.ts) — `listPublic` is the only public query and projects only `name` and `category` for active tools that are not currently lent. `listAuthenticated` calls `requireUser`. `create` takes the owner from the identity. `update` requires ownership. `remove` allows the owner or an admin and sets `active: false`.
- **Requests:** [`convex/requests.ts`](convex/requests.ts) — `create` requires a user, rejects the user’s own tool, invalid dates, dates in the past, and overlaps with pending/approved requests on that tool. `decide` requires the tool owner, a pending request, and (for approval) no overlapping approved loan. `markReturned` requires the tool owner and an approved loan. `listMine`/`listIncoming` are scoped by the caller’s identity rather than an argument. `listAll` requires admin. `listActivity` allows the two parties or an admin.
- **HTTP:** [`convex/http.ts`](convex/http.ts) — every POST must pass HMAC verification before the body is parsed or any internal function runs.
- **UI:** `middleware.ts` redirects signed-out visitors away from `/dashboard`; the Admin tab is only rendered for admins. These are conveniences; the Convex checks above are the actual boundary.

Known behavior from the brief: removing someone from `ADMIN_EMAILS` does not demote an existing admin because `sync` keeps an existing role unless the email grants admin. See [What I would change for production](#what-i-would-change-for-production).

## Automation flows

### 1. Request notification (Convex → n8n)

[`n8n/request-notification.json`](n8n/request-notification.json) — Webhook POST `/webhook/request-notification` → **Verify signature** → **Format notification** → **Notify (mock)** → **Respond to Webhook**.

```mermaid
sequenceDiagram
    participant U as Signed-in user
    participant C as Convex mutation
    participant A as Convex action
    participant N as n8n request workflow
    participant D as Dashboard activity

    U->>C: Create / approve / decline / mark returned
    C->>C: Commit data change
    C-->>A: Schedule notifyRequestEvent (after commit)
    A->>N: POST signed JSON payload
    N->>N: Verify timestamp + HMAC over raw body
    N->>N: Log mock notification for the recipient
    N-->>A: 200 {"ok": true}
    A->>D: Add "notification_delivered" event
    Note over A,N: On network error, timeout or non-2xx, the action retries twice.<br/>After the last failure it records "notification_failed" instead.
```

- The mutation schedules `internal.automation.notifyRequestEvent` with `ctx.scheduler.runAfter(0, …)` after the write. [`convex/automation.ts`](convex/automation.ts) is a `"use node"` internal action. It signs the exact JSON string it sends with `N8N_WEBHOOK_SECRET` and posts to `N8N_REQUEST_WEBHOOK_URL`.
- Payload fields: `event`, `requestId`, `toolId`, `toolName`, `startDate`, `endDate`, `status`, `recipientName`, `recipientEmail`, `message`. Events are `request_created` (recipient: tool owner), `request_approved`, `request_declined`, `request_returned` (recipient: borrower).
- The n8n **Verify signature** Code node uses the raw body and headers, rejects a timestamp more than 300 seconds from its clock, and compares signatures with `crypto.timingSafeEqual`. It validates an allowlist of events and the required fields, strips control characters, and drops `requestId`/`toolId` before the notification step. **Notify (mock)** logs one line and returns it in the node output. Replace it with an Email Send, Slack, or Discord node using n8n credentials for real delivery.
- Failure handling: a bad signature or missing field makes the workflow fail (n8n returns a non-2xx response), so the Convex action retries and eventually records `notification_failed`. The failed n8n execution is visible in **Executions** and triggers the error workflow if one is configured.
- Retry note: this notification path is at-least-once. If n8n processes a request but its response is lost, a retry can notify twice. The in-app event is still only recorded after a success or final failure. Production would pass an idempotency key to the delivery provider.

### 2. Overdue reminders (n8n → Convex → n8n → Convex)

[`n8n/overdue-reminders.json`](n8n/overdue-reminders.json) — Schedule Trigger (daily 09:00 UTC) → **Sign overdue request** → **Fetch overdue loans** → **Read overdue loans** → **Has overdue loans?** → **Split overdue loans** → **Notify borrower (mock)** → **Sign reminder writeback** → **Write reminder result** → **Check writeback result**.

```mermaid
sequenceDiagram
    participant S as n8n schedule (09:00 UTC)
    participant N as n8n overdue workflow
    participant H as Convex HTTP actions
    participant Q as Convex internal functions
    participant D as Dashboard activity

    S->>N: Daily trigger
    N->>H: POST /automation/overdue (signed {"action":"list_overdue"})
    H->>H: Verify HMAC + timestamp
    H->>Q: overdueInternal
    Q-->>H: Minimal overdue loan list
    H-->>N: {"loans": [...]}
    alt No overdue loans
        N->>N: End (No overdue loans)
    else Loans exist
        loop Each loan
            N->>N: Log mock reminder for borrower
            N->>H: POST /automation/reminder-result (signed)
            H->>H: Verify HMAC + timestamp
            H->>Q: recordReminderInternal (idempotent by reminderKey)
            Q-->>H: {ok: true, duplicate: true|false}
            H-->>N: {ok: true, duplicate: true|false}
            Q->>D: Add reminder event on first write
        end
    end
```

- `overdueInternal` selects **approved** requests whose `endDate` is before today, and skips any loan already marked `reminderStatus: "sent"` for the current reminder key. Loans with a failed reminder are included so the next daily run retries them. It returns only `requestId`, `toolName`, `borrowerEmail`, `dueDate` (the request’s `endDate`), `daysOverdue`, and `reminderKey`.
- Both HTTP Request nodes send the exact signed raw body, include `x-timestamp` and `x-signature`, have `retryOnFail: true` (3 tries, 5 seconds apart), and treat non-2xx responses as failures.
- The mock delivery step logs a line per borrower and passes only the fields needed for the write-back. The write-back body is `{ requestId, reminderKey, reminderDate, sentAt, status: "sent", channel: "mock" }`.
- If delivery fails, the workflow stops before the write-back, so the loan is not marked as reminded and the next daily run tries again. If the write-back fails after retries, the error workflow records it; a later run can retry because the loan is still not marked sent. The borrower could receive a second reminder in that case; see the idempotency section for the exact guarantee.

### 3. Error workflow and visibility

[`n8n/error-workflow.json`](n8n/error-workflow.json) — **Error Trigger** → **Log error** → **Alert webhook configured?** → optional **Send alert** / **No alert webhook**.

- **Log error** records the workflow name, execution ID and URL, last node, and error message, and prints one line. If `ERROR_ALERT_WEBHOOK_URL` is set, the workflow POSTs a compact JSON alert there; otherwise it only logs.
- Both LendLoop workflows save all executions (`saveDataErrorExecution: "all"`, `saveDataSuccessExecution: "all"`), so failed runs remain visible under **Executions**. The exported workflows have `active: false`; activate them after import.
- The error workflow ID is assigned by n8n on import, so it is not embedded in the exported JSON. After importing, open each of the two main workflows, choose the error workflow in its settings, and activate the error workflow too.

## Security and data minimization

### Request signing (both directions)

Every server-to-server request uses the same scheme:

```text
x-timestamp: unix seconds as a decimal string
x-signature: hex( HMAC-SHA256( secret, `${timestamp}.${rawBody}` ) )
```

- Receivers reject missing or malformed headers, timestamps more than **300 seconds** away from their own clock (stale or future), and signatures that do not match the **exact raw request body**.
- Signature comparison is timing-safe: `crypto.timingSafeEqual` in n8n and in the Convex Node action, and a constant-time character comparison in the isomorphic Web Crypto helper.
- **Convex → n8n** uses `N8N_WEBHOOK_SECRET`. The n8n **Verify signature** node computes the expected HMAC and compares it with the header; the raw body is kept by the Webhook node (`rawBody: true`) and is what gets signed on the Convex side.
- **n8n → Convex** uses `CONVEX_HTTP_SECRET`, a different secret. The n8n Code nodes sign `{action:"list_overdue"}` and each reminder write-back body separately. [`convex/http.ts`](convex/http.ts) verifies with [`lib/security.ts`](lib/security.ts) before parsing the body or calling internal functions. The same helper is what the tests exercise.
- Secrets come only from environment variables: Convex deployment variables (`npx convex env set`), the local `.env` file read by Docker Compose, and `$env.…` references in n8n Code nodes. No secret is in source code, `.env.example`, or the exported workflow JSON. `.env` is gitignored.
- The n8n Code nodes need to read `$env`; [`docker-compose.yml`](docker-compose.yml) sets `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` for that reason. In production, restrict who can edit n8n workflows and consider a secrets manager or external secrets instead. The error workflow never logs headers or secrets.

### Data minimization

| Consumer | Fields exposed | Why |
| --- | --- | --- |
| Public board (`tools.listPublic`) | `name`, `category` of active, currently available tools | Public page requirement; no IDs, owner, condition, or description |
| Signed-in board (`tools.listAuthenticated`) | ID, name, category, condition, description, owner ID, owner display name, trusted flag, availability | Needed to browse and request |
| Request notification payload (Convex → n8n) | event, request ID, tool ID, tool name, dates, status, recipient name/email, message | IDs let the action correlate events; n8n drops them before the notification step |
| Overdue response (`/automation/overdue`) | request ID, tool name, borrower email, due date, days overdue, reminder key | Enough to remind and write back; no borrower name, owner data, or description |
| Reminder write-back (`/automation/reminder-result`) | request ID, reminder key, reminder date, sent time, status, channel | Enough to record the reminder idempotently |
| Automation activity (`requests.listActivity`) | event type, short message, timestamp | Shown only to the borrower, tool owner, or an admin |

Other controls:

- All query/mutation inputs are validated: field lengths, category and condition allowlists, valid calendar dates, date ordering, and no past start dates. Request bodies on HTTP endpoints are capped at 16 KB.
- The n8n verification node validates event types and field shapes, limits string lengths, and rejects control characters before logging, so user-provided text cannot forge a new log line.
- HTTP endpoints are server-to-server only; no CORS headers are added. `GET /health` returns `{ "ok": true }` without exposing data.
- Borrower email addresses appear only to the borrower (their own requests), the owner of the requested tool (incoming requests), and admins (all loans).
- Listings are soft-deleted so loan history and automation activity remain auditable.
- There is no unauthenticated write path, and internal Convex functions are only reachable through the authenticated HTTP endpoints or Convex’s scheduler.

## Idempotency, retries, and failure visibility

- **Reminder key:** `reminderKey = "${requestId}:${endDate}"`. Convex computes the expected key from the request and rejects any write-back whose key does not match (`reminder_key_mismatch`), so a caller cannot invent keys for other records.
- **Duplicate write-backs:** `requests.recordReminderInternal` returns `{ ok: true, duplicate: true }` and writes nothing when the request already has the same `reminderKey` with `reminderStatus: "sent"`. On the first accepted write it stores `reminderStatus`, `reminderKey`, `lastReminderAt`, and adds exactly one `automationEvents` row. Retries from n8n therefore return `{ ok: true, duplicate: true }` instead of duplicating records or activity.
- **Daily query is idempotent too:** `overdueInternal` excludes loans already marked sent for their current key, and includes failed reminders so they are retried on the next daily run.
- **Write-back statuses:** `recordReminderInternal` accepts `"sent"` or `"failed"`; a failed reminder is stored as `reminderStatus: "failed"` and will be offered again on the next daily run. The included mock workflow records `"sent"` after its mock send succeeds. A real channel that reports a soft failure could call the same endpoint with `status: "failed"`.
- **Convex → n8n retries:** `notifyRequestEvent` makes up to 3 attempts (first try + 2 retries, 500 ms and 1 s apart, 8 s timeout each). A final failure is recorded as `notification_failed` in `automationEvents`; success is recorded as `notification_delivered`.
- **n8n → Convex retries:** the two HTTP Request nodes in the overdue workflow make up to 3 attempts with 5 seconds between tries. The mock notification node also has `retryOnFail` enabled (up to 3 attempts). The n8n workflow sends one write-back per loan, and the server-side duplicate check makes those retries safe.
- **No silent failures:** failed n8n executions are kept in **Executions**; the error workflow logs them and can alert through `ERROR_ALERT_WEBHOOK_URL`. Convex logs notification failures and records them in the app. A failed reminder delivery stops before the write-back, so the next daily run retries the loan.
- **Trade-off:** delivery is at-least-once. If a reminder is sent but the process fails before Convex records it, the borrower can receive the same reminder again on a later run. The write-back record itself is never duplicated.

## Local setup

### Prerequisites

- Node.js **22.18+** (developed and tested on Node 26; tests run `.ts` files directly with `node --test`).
- npm, Docker with Docker Compose, a Clerk application, and a Convex account.
- For local end-to-end webhook testing: a public HTTPS tunnel to your local n8n (for example `cloudflared` or `ngrok`), because Convex Cloud cannot reach `http://localhost:5678`. The n8n → Convex direction works against the public Convex URL directly.

### 1. Install and configure

```bash
cp .env.example .env
# Fill in .env (see the table below). Use long random values for both secrets.
npm install
```

Create a Clerk application, then:

1. In the Clerk dashboard, create a **JWT template** named `convex` (the Convex preset works). It must include `email` and `name` claims in addition to the standard subject/audience claims — LendLoop uses the email claim for `ADMIN_EMAILS` and notifications. Clerk’s stock Convex template includes both; keep them if you customize it.
2. Put the publishable key and secret key in `.env` as `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
3. Put the Clerk Frontend API / issuer URL (for example `https://your-app.clerk.accounts.dev`) in `CLERK_JWT_ISSUER_DOMAIN` and in the Convex deployment (next step).

### 2. Connect Convex and set deployment variables

```bash
npm run convex   # npx convex dev — log in, create/link a dev deployment, keep it running
```

This generates the real `convex/_generated` files (overwriting the committed placeholders), pushes the schema/functions, and writes `NEXT_PUBLIC_CONVEX_URL` into `.env.local` if you let it. Put that URL in `.env` too if your setup needs it there.

Set the Convex deployment environment variables in another terminal:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN "https://your-app.clerk.accounts.dev"
npx convex env set ADMIN_EMAILS "you@example.com,teammate@example.com"
npx convex env set N8N_REQUEST_WEBHOOK_URL "https://your-n8n-host.example.com/webhook/request-notification"
npx convex env set N8N_WEBHOOK_SECRET "<same value as .env N8N_WEBHOOK_SECRET>"
npx convex env set CONVEX_HTTP_SECRET "<same value as .env CONVEX_HTTP_SECRET>"
```

The dashboard calls `users.sync` once after sign-in. The first user whose Clerk email matches `ADMIN_EMAILS` becomes an admin on that sync; then the Admin tab appears. `ADMIN_EMAILS` is a comma-separated list and matching is case-insensitive.

### 3. Start n8n and import the workflows

```bash
docker compose up -d
# Open http://localhost:5678, create the owner account, then:
#   Workflows -> Add workflow -> ... -> Import from File
# Import all three files from n8n/.
# Activate: Request notification, Overdue reminders, and Error workflow.
# On each of the first two, open Settings -> Error Workflow and select "LendLoop - Error workflow".
```

- Docker Compose passes `N8N_WEBHOOK_SECRET`, `CONVEX_HTTP_SECRET`, `CONVEX_SITE_URL`, and optional `ERROR_ALERT_WEBHOOK_URL` from `.env` into the container. `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` lets the Code nodes read `$env`.
- The request workflow’s production webhook URL is `http://localhost:5678/webhook/request-notification` locally. Convex runs in the cloud, so set `N8N_REQUEST_WEBHOOK_URL` to a public HTTPS URL that reaches n8n (tunnel or deployed n8n). The workflow must be active for the production webhook to respond.
- The overdue workflow calls `CONVEX_SITE_URL` (for example `https://your-deployment.convex.site`). Find it in the Convex dashboard; it is the base URL for HTTP Actions.
- The **Webhook** node keeps **Raw Body** enabled. HMAC verification needs the exact bytes; if your n8n version drops that option on import, turn it back on.
- The overdue workflow’s schedule is 09:00 in the workflow timezone (`UTC` is set in both the workflow and Compose). Adjust it in the Schedule Trigger if you want a different local time.

### 4. Run the app

```bash
npm run dev
# http://localhost:3000
```

Try the flow: sign in → open Dashboard → list a tool → sign in as a second user → request it → approve as the owner → mark returned. Each of those mutations schedules a signed n8n notification. The activity appears under the request in **My requests** / **Incoming requests**.

### 5. Checks

```bash
npm test              # node --test test/*.test.ts
npm run typecheck     # tsc --noEmit
```

`npm run build` needs real-looking Clerk and Convex public environment values at build time. A local build attempt used:

```bash
NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud \
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_Y2xlcmsuZXhhbXBsZS5jb20k \
npx next build
```

### Environment variables

`.env` is used by Next.js and Docker Compose. Convex deployment variables are set separately with `npx convex env set`; Convex does not read `.env`.

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CONVEX_URL` | Next.js (browser) | Convex deployment URL |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next.js (browser) | Clerk publishable key |
| `CLERK_SECRET_KEY` | Next.js (server) | Clerk middleware / server key |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Next.js (browser) | Routes for the Clerk sign-in/up pages (`/sign-in`, `/sign-up`) |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Next.js (browser) | Where Clerk sends users after sign-in/up (`/dashboard`) |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex | Issuer domain used by `convex/auth.config.ts` to validate Clerk JWTs |
| `ADMIN_EMAILS` | Convex | Comma-separated emails promoted to admin on `users.sync` |
| `N8N_REQUEST_WEBHOOK_URL` | Convex | n8n production webhook URL for request notifications |
| `N8N_WEBHOOK_SECRET` | Convex + n8n | HMAC secret for Convex → n8n |
| `CONVEX_HTTP_SECRET` | Convex + n8n | HMAC secret for n8n → Convex (use a different value) |
| `CONVEX_SITE_URL` | n8n | Base URL of the Convex HTTP Actions (`https://…convex.site`) |
| `ERROR_ALERT_WEBHOOK_URL` | n8n (optional) | Optional webhook for error-workflow alerts; empty means log only |

`NEXT_PUBLIC_*` values are visible in the browser by design; none of them is a secret. Never commit `.env` or real values for the secret variables.

### Manual smoke test for the signed endpoints

With `CONVEX_SITE_URL` and `CONVEX_HTTP_SECRET` exported in your shell:

```bash
BODY='{"action":"list_overdue"}'
TS=$(date +%s)
SIG=$(printf '%s' "$TS.$BODY" | openssl dgst -sha256 -hmac "$CONVEX_HTTP_SECRET" | sed 's/^.*= //')
curl -sS -X POST "$CONVEX_SITE_URL/automation/overdue" \
  -H "content-type: application/json" \
  -H "x-timestamp: $TS" \
  -H "x-signature: $SIG" \
  -d "$BODY"
```

This should return `{"loans":[...]}` (possibly empty) when the signature is valid, and `401` with a bad signature or stale timestamp. It uses the secret, so treat it as an operator-only check.

## What I would change for production

- **Real notifications with delivery idempotency.** Replace the mock nodes with Email/Slack/Discord nodes using n8n credentials, and pass a per-event idempotency key to the provider so Convex retries cannot notify twice. Record provider message IDs in `automationEvents`.
- **A reminders table.** Store each reminder as a row keyed uniquely by `reminderKey` instead of a single `reminderKey`/`reminderStatus` pair on the request. That keeps full reminder history, supports concurrent workers, and lets failures be recorded with a reason.
- **Stronger identity and role management.** Sync users with a Clerk webhook or the Clerk Backend API rather than a dashboard-triggered mutation, so email/name stay current without a signed-in page load. Manage admin roles in a dedicated admin screen or identity provider roles, with demotion support and an audit log. Do not rely on `ADMIN_EMAILS` as the long-term source of truth.
- **Deploy n8n behind HTTPS and authentication.** Use a managed or private-network n8n instance with owner access restricted, execution data retention configured, and secrets in a secrets manager. Remove `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` where possible and use n8n’s credential/secret mechanisms. Consider handling overdue reminders directly in Convex if the external workflow engine is not a requirement.
- **Add abuse and replay protection.** Rate-limit request creation and the HTTP endpoints; add per-request nonces or an allowlist of callers for stronger replay protection beyond the 300-second window; add security headers/CSP in Next.js.
- **Testing and operations.** Add Convex function tests with `convex-test`, end-to-end browser tests for the borrow lifecycle, and a contract test that runs the n8n Code node scripts. Add structured logging, metrics, alerting, and a health check for the automation path. Run typecheck, tests, build, and `convex deploy` in CI.
- **Data lifecycle and scale.** Paginate boards and request lists, add retention rules for `automationEvents`, provide account deletion/export, and revisit indexes if request volume grows. Add email verification / anti-spam rules for new accounts if the board is public.
- **UX polish.** Toast notifications, keyboard-accessible inline forms, optimistic updates, and an admin activity view would make the dashboard feel finished. The current UI favors a small, readable surface over breadth.

## Verification and caveats

- `npm test` passes all 23 unit tests (12 for the HMAC scheme, 11 for the availability/date helpers). `npm run typecheck` passes.
- A local production build completed successfully with placeholder public Clerk/Convex values: `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_Y2xlcmsuZXhhbXBsZS5jb20k`. That only proves the app compiles and renders; it does not connect to a real Clerk or Convex deployment.
- The Convex deployment, Clerk instance, and live n8n instance are **not** bundled or preconfigured here. The workflow JSON was checked for valid JSON, for connections that reference existing node names, and for parseable Code node scripts, but it was not executed against a running n8n or Convex deployment in this environment. Run the setup above to exercise the live paths.
- `convex/_generated` contains placeholders in this repository. Connect a real Convex deployment and let `npx convex dev` regenerate them before deploying.
- The mock notification channel is intentionally a log line. Real delivery requires replacing the two mock Code nodes with a channel node and its credentials.
