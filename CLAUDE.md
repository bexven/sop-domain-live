@AGENTS.md

# Product Pipeline SOP & Task Manager — project rules

Internal SOP + task tool for a Bangladesh e-commerce team: "Linear for our product launch pipeline".
Not an accounting or analytics product. English UI, Asia/Dhaka time, BDT with lakh grouping.

## Working agreement
- Build **one phase at a time** on its own branch (`phase-N-name`). At the end of a phase run
  `npm run check` (typecheck + lint + tests), push, summarise, list deferred items, then **stop for review**.
- **Ask when a business rule is ambiguous. Never invent business rules.** Decisions already made are
  recorded below under "Agreed decisions".
- **No fake data in production code paths.** Demo/initial data lives only in `prisma/seed.ts`.
- Small, meaningful commits. No model names in commits, PRs or code.

## Status
All six phases are built (foundation, research & SOP engine, creative & review, launch & live,
collaboration & views, overview & polish). The owner asked to build straight through and test at the end.
Browser acceptance scripts were run per phase against a local Postgres; Lighthouse accessibility = 100 on
every page.

## Stack (pinned)
Next.js 16 App Router + TypeScript strict · Tailwind CSS v4 · shadcn-style components on `radix-ui`
(hand-written in `src/components/ui`, the shadcn registry is not reachable from cloud sessions) ·
lucide-react · motion · sonner · cmdk · TanStack Table **v8** (v9 is a different API) · @dnd-kit (checklist reordering + the Tasks board) ·
Prisma 7 + PostgreSQL via `@prisma/adapter-pg` · zod v4 · Vitest · Geist fonts via the `geist` package.

## Portability (non-negotiable)
- Standard Next.js + Prisma + Postgres only. **No Vercel-only services** (KV, Blob, Edge Config, Vercel Postgres SDK).
- `output: "standalone"` stays on; the app must run with `node .next/standalone/server.js` on a VPS.
- Uploads: images (creative work, profile photos) are compressed in the browser (WebP, ≤2000 px; avatars
  384 px square) and stored in Postgres (`Asset.bytes`), served by `/api/assets/[id]`. No object storage
  service, so it stays portable. Videos stay as Drive links (too large). Can move to S3/R2 later.
- **Two repos.** `bexven/sop` = development + Vercel previews (test data). `bexven/sop-domain-live` = live
  (**sop.bexven.tech**, Docker on the owner's VPS, real data). "Push it to live domain" = push the approved
  `sop` main to `sop-domain-live` main (`git push live main`; remote `live`). The server polls every 5 min.
- Live stack (`Dockerfile`, `deploy/docker-compose.yml`): `db` (postgres:17, external volume `sop-db-data`),
  `app` (standalone image `sop-app:<sha>`), `migrate` (one-off `prisma migrate deploy`). HTTPS = the server's existing
  Traefik (labels on `app`); `app` is published on `127.0.0.1:8097` only.
  `deploy/setup.sh` sets up the server once; `deploy/sop.sh` is the `sop` command (update, rollback, backup,
  restore, import, status, logs). Update = backup → build → migrate → switch → `/api/health` release check →
  switch back on failure. **Migrations must stay additive / backwards-compatible.**

## Rendering model
- `cacheComponents` is **off** on purpose: every page is authenticated and request-specific.
- Pages that read the DB but no cookies (e.g. `/login`) must call `await connection()` so they are not
  prerendered at build time.
- Next 16 renamed middleware to **`src/proxy.ts`**. It only checks the cookie signature (edge-safe, no DB).

## Architecture rules
- **All business rules live in `src/lib/domain/`** as pure, unit-tested functions (no Prisma client,
  no Next imports; importing enums from `@/generated/prisma/enums` is fine). Tests sit next to the file
  (`*.test.ts`).
- Domain functions for workflow steps return **plans** (task updates, new tasks, stage change, events,
  notifications); the server applies a plan inside **one** Prisma transaction.
- **Every server action uses `defineAction`** (`src/lib/server/action.ts`): authenticate → authorise by
  capability → validate with zod → transaction → ActivityEvent → notifications → revalidate.
- **Never trust the client** for identity, role or permissions. UI hiding is cosmetic. Pages call
  `requireUser()` / `requireCapability()`; actions declare a `capability`.
- Permissions are **per person** (`User.permissions`, capability keys ticked by the Master Admin on
  `/team/roles`). `src/lib/domain/permissions.ts` lists the capabilities with labels and each job role's
  defaults (used for new people, a job-role change and the one-off migration). Admin access / Master = all.
  `can(subject, cap)` takes `{ role, permissions }` (CurrentUser or Viewer), never a bare role.
- State changes use guarded updates (`updateMany where status = <expected>`) so races fail cleanly.
- Money is `Decimal` in the DB (never Float); pass it to the client as strings; do maths with `decimal.js`.
- Zod schemas live in `src/lib/validation/` and are shared by forms and actions.
- Sessions: JWT (jose, HS256) in an httpOnly cookie, 30 days, carrying `sessionVersion`. Bumping
  `User.sessionVersion` revokes all of that user's sessions (deactivate, PIN reset, PIN change).

## Layout
```
prisma/            schema.prisma, migrations/, seed.ts
src/proxy.ts       cookie-signature gate
src/app/(auth)/    login, change-pin
src/app/(app)/     authenticated shell + pages
src/lib/domain/    pure business rules + tests
src/lib/server/    db, env, auth/, action.ts, actions/, queries/
src/lib/validation zod schemas
src/components/    ui/ (primitives), common/, shell/, auth/, team/, settings/, …
src/generated/     Prisma client (generated, git-ignored)
```

## Design system (ClickUp-style redesign, Nov 2026 — supersedes the old "glass" look)
- **White workspace, light grey sidebar (`bg-sidebar`), one purple accent** `--primary #6b4fe0` (Tailwind `indigo-*` is remapped
  to the same purple in `globals.css`, so old `indigo-*` classes follow). Product pages no longer take the brand colour
  (`BRAND_THEMED_PAGES = false` in `brand-color.ts`); brand shows as a coloured square dot (`BrandPill`).
- `glass` / `glass-strong` are now **solid white + soft shadow, no blur** (names kept for menus, dialogs, toasts). `surface` =
  white + thin border (`--line #e8eaed`), no shadow. Row hover `bg-hover`. Canvas is plain white (no colour blobs).
- Type: `text-page` 20/600, `text-section` 14/600, `text-body` 14, `text-meta` 12/500. `num` = tabular figures in the normal font.
- Radius: `rounded-panel` 10px, `rounded-control` 8px; tags `rounded-[5px]`.
- **Status / stage / campaign = small-caps tags** (`TAG` in `pills.tsx`); group / column headers = solid tags with white text using
  **700 shades** (AA). **Priority = coloured flag + word**, **due = quiet text** (rose when overdue, amber today), **margin = coloured
  text**. Colour only for status and real warnings.
- Shared pieces in `components/common/list-view.tsx`: `ListGroup` (collapsible `<details>` group + count), `ListColumns`, `ListRow`
  (dense clickable row; `tone="danger"` = rose left bar), `StatStrip`, `BoardColumn`, `ViewTabs` (underlined view / section tabs).
  `PropertyRow` + `PROP_CONTROL` (`common/property-row.tsx`) for task-window properties.
- Motion 150–250 ms ease-out; respect `prefers-reduced-motion`. Skeletons, not spinners. Every empty state says what will appear
  and what to do next. WCAG AA contrast (axe: 0 violations on every page), visible focus.

## Redesign layout (Nov 2026)
- **Shell** (`app/(app)/layout.tsx`, `NAV_LAYOUT = "sidebar"`; `"top"` brings back the old top menu): collapsible left sidebar
  (`shell/sidebar.tsx`: Home · Work · Products · Admin; collapsed state in cookie `sop_sidebar`), slim header with breadcrumb,
  search, alerts and profile (`shell/app-header.tsx`), and a **bottom tab bar on phones** (Home · Creative · Tasks · Products · More).
  "Dashboard" is labelled **Home**.
- **Home** = **My Work** (grouped dense list: Overdue · Waiting for my review · Needs changes · Due today · Upcoming · Unassigned ·
  Test orders · Tasks board) with a stat strip; Admins also get **Team** (`?tab=team`): products in progress grouped by step
  (list) or the grid view. Old `?show=` / `?view=` links open Team.
- **Creative**: Mine / Everyone tabs (`?who=`, makers default to Mine) and Board / List (`?view=`). **Tasks board**: Board / List
  (list grouped by status, "+ Add task" per group). **Products** (`/products`) and **Pipeline** (`/pipeline`) are its List and
  Board views (`ProductViewTabs`).
- **Task windows** (creative `task-dialog.tsx`, Tasks board `manual-task-dialog.tsx`): ClickUp size (`max-w-6xl`), breadcrumb,
  big title, property grid, work left, **Activity** (comments) right; bottom sheet on phones.
- **Product page**: compact header + one-line property bar, lighter stepper, underlined phase tabs; on very wide screens (2xl) the
  creative tab shows brief / website / resources beside the board, otherwise above it.

## Gotchas learned the hard way
- Horizontal scroll containers must be `relative`: `sr-only` text inside them is `position:absolute`
  and otherwise escapes the scroller and widens the whole page on mobile.
- Grid/flex children that hold wide content need `min-w-0` / `grid-cols-[minmax(0,1fr)]`.
- Never dim content with `opacity` (fails AA contrast); use a muted background instead.
- `--color-slate-500` is overridden (darker) in `globals.css` so tertiary text passes AA on glass.
- Events written in one transaction share a timestamp: order timelines by `createdAt` then `id`.
- `npm run typecheck` runs `next typegen` first (route types for `PageProps<"/route">`).
- A `"use server"` file may only export async functions.

## Owner's redesign (after first test) — supersedes the brief where they differ
- (Superseded Nov 2026 by the sidebar redesign — see "Redesign layout".) **Top menu bar**, no sidebar. Items: Dashboard · Research (researcher/admin) · Creative (designers,
  editor, media buyer, admin) · Pipeline · Products · Admin ▾ (Overview, Team, Settings). Labels + hints. (Round 9: Settings moved to the profile menu.)
  (Nov 2026: Products ▾ groups Products · Pipeline · Orders; Products ▾ / Admin ▾ / profile menus open on hover.)
- **No slide-over panel.** Products open as a full page `/products/[id]` (back link + breadcrumb);
  `?task=<id>` opens and scrolls to a task.
- (Superseded by Round 14.) **No global "New product".** Only the **Research** page has "Add product" (shortcut `C` → `/research?add=1`).
- **Dashboard** (`/dashboard`, was My Queue) per person: summary counts + their pending tasks.
- **Creative** split into **Images** (image designer: website image, 3 ads, store listing) and **Videos**
  (video editor). Designers upload multiple images per task; Media Buyer/Admin 👍/👎 and comment on each
  image or link. **Approve can also ask for a different angle / different size / something else**, which
  creates a follow-up task (same type, person and batch; keeps the batch open).
- **Profile photos** (`/profile`).
- **No "Scaling" step** in the stepper and SCALING isn't offered as a campaign status (enum kept in DB).

## Round 4 (research revamp)
- **All prices are BDT.** `Product.chinaPriceBdt` / `shippingPerUnitBdt` / `sellingPriceBdt`; landed cost =
  China price + shipping (no exchange rate). Research enters **Weight (kg)** and **Shipping by Air / Sea** (`Product.shippingMethod`, both
  required to submit); the server sets shipping = weight × that method's rate per kg (`Settings.shippingRatePerKgBdt` = Air,
  `Settings.seaShippingRatePerKgBdt` = Sea; snapshot `Product.shippingRatePerKgBdt`, refreshed while in Research, frozen
  at submit; an Admin switching the method later uses today's rate). Older products keep the shipping they were entered with. `rmbToBdtRate` stays in Settings/Product as reference only.
- **Brand colours are hex** (`Brand.color`, e.g. Mr.WOW `#15803D`, Timtom `#0369A1`). `src/lib/brand-color.ts`
  derives AA-safe variants. The product page wraps itself in `brandThemeStyle()` so every primary button,
  checkbox, stepper and focus ring uses the product's brand colour. Primary-coloured UI must use `primary`
  / `ring` / `accent` tokens (not hard-coded indigo) to follow the brand. Dialogs are portaled, so they keep indigo.
- **Research page tabs**: Pending approval (default) · Approved · In research · Not approved (killed at research/review).
- **Product page "simple" layout** (no tabs: details + review + discussion) for job role RESEARCHER always,
  and for everyone while a product is in Research / Product review (or killed there). Tasks and Timeline
  tabs appear only from Creative on, and never for researchers.
- **Step guides ("How we do this") removed** from the UI; the `TaskTypeConfig.guide*` columns are kept but unused.

## Round 5 (phases, boards, orders, permissions) — supersedes earlier rounds where they differ
- **Product page = phase tabs**: Product review · Image creative · Video creative · Meta ads · Orders
  (`phasesFor()` in `product-view.tsx`; `?phase=` selects one; `?task=<id>` opens that task's phase;
  `&ready=1` opens its "ready" form). Researchers and early-stage products get only Product review (no tabs).
  **No Timeline and no Tasks tab** anywhere on the product page (events are still logged).
- **Creative brief** sits between the header and Research on Product review — hidden until approved —
  and at the top of both creative tabs.
- **Each phase has its own discussion** (`Comment.phase`: REVIEW, IMAGES, VIDEOS, ADS, ORDERS; replies keep
  their thread's phase). Never show one phase's comments in another.
- **Creative chain** (new batches): Website product images (one product-page URL) → Meta ads portrait
  (links) → Meta ads square (links); Main video → Square video (links). Each step unlocks when a **Senior**
  (`task.review` permission) approves the previous one. Landscape ads and the store listing are no longer
  created (enum values kept; a data migration cancelled unapproved ones on products in Creative).
  No image uploads / previews / per-image reactions for creative any more; "Something else" follow-up removed
  (angle / size remain as "Approve + ask for…").
- **Kanban board** (`components/creative/product-board.tsx`): rows = sections, columns = To do · In review ·
  Needs changes · Approved. Drag = the same action as the card's buttons (ready → opens the link form;
  Senior: approve / needs changes; maker: take back). Every drag has a button equivalent.
- **Meta ads tab**: campaign status + running info, launch panel, "Move to ordering", floating
  **Image assets / Video assets** buttons (bottom-left; links the makers submitted).
- **Orders**: `Product.orderingSince` (set by "Move to ordering", live products only), `ProductOrder`
  (per-unit buying / shipping / selling prices, independent of research prices, courier % snapshot),
  scaling (`scalable` YES/NO/NOT_SURE + `scalePlans`). Maths in `domain/orders.ts`. `/orders` page lists them.
- **Stepper**: Research · Product review · Image creative · Video creative · Meta ads · Ordering.
  For Admin / Master Admin each reached step is a button that opens its tab (`STEP_PHASE` in `product-view.tsx`).
- **Dashboard**: Admin tiles = whole team (open tasks on running products), others = their own queue; the
  menu badge uses the same queries. Tiles link to the matching list/filter. Auto-refresh every 30 s.
- Floating UI on the product page sits bottom-left because toasts are bottom-right.

## Round 6 (creative boards v2) — supersedes Round 5 where they differ
- **No drag and drop on creative work** (dnd-kit is only for checklist reordering and the manual Tasks board). Boards are status columns
  (To do · In review · Needs changes · Approved) of **clickable cards**; a card opens the **task window**
  (`components/creative/task-dialog.tsx`): links, "ready" form, Senior Approve / Needs changes /
  Approve + ask for…, checklist, admin due-date editor, and the **task's own discussion** (`Comment.taskId`).
- Image/video tabs: brief → (images) "Is the product added on the website?" + link (`Product.websiteUrl`,
  set by the designer, a Senior or Admin) → **batch switcher** → board. No phase discussion under the boards.
  Website product images are submitted as image links like the other tasks.
- **Batches have names**: required when requesting a new batch (`CreativeBatch.name`); batch #1 shows as
  "First creatives". The requester is shown as a `PersonChip` in their avatar colour.
- **Product review**: no discussion, and **no send-back from review** (approve or not approved only).
  Research form no longer has Target customer / Selling angle (DB columns kept, no longer written).
- **Meta ads**: no floating asset buttons; two cards open the Image / Video creative tabs.
- **Stepper** is clickable for everyone who has phase tabs; only the clicked step is highlighted (sliding
  pill, `motion` layoutId). Phase tabs use a sliding pill and fade between panels. Respect reduced motion.
- Due pills read "Due 6 Nov" / "Due tomorrow 6 pm" with a clock icon; full date/time in the tooltip.

## Round 7 (orders, test orders, drop/delete, campaigns, Tasks board)
- **Orders**: each order has weight (kg) + Air/Sea; the server sets `shippingCostBdt` = weight × the method's rate and keeps
  that rate on the order (`ProductOrder.shippingRatePerKgBdt`) while the method stays the same. Older orders keep their typed shipping.
- **Orders have names** (`ProductOrder.name`, required on save; older ones show "Order #n" via `orderTitle()`).
- **Test orders** (`TestOrder`) sit **in the order list**, steps via `testOrderState()`: **requested** (name + note, by
  `orders.manage`; notifies Media Buyer, Admins and Supply Chain) → **ordered**: an Admin / Media Buyer / Supply Chain
  (`canPlaceTestOrder()`) clicks **Mark as ordered** and enters the expected arrival (`placedAt/By`, `expectedOn`) — only now
  the row turns amber (rose when overdue); no separate banner → **arrived** (Confirm arrived; quality Passed/Failed after).
  Everyone who sees the Orders tab sees them. Not counted in order totals. New orders notify the Media Buyer and every Admin.
- **Kill is now "Drop"** in the UI (status "Dropped"); enum/columns stay `KILLED` / `kill*`. Dropping is one tap: reason chips and note are
  optional (no reason = Other). **Admins can delete for good**: "Drop & delete for good" in the Drop window, or "Delete for good"
  (one confirm) on a dropped product; everything cascades; a `PRODUCT_DELETED` event keeps name + number.
- **Campaigns**: many per product in `AdCampaign` (number, **name**, **type**: Image / Video / Carousel / Pre-order /
  Catalogue / Messages). The old one-per-product `Campaign` table is kept unused (rows copied as #1) so older releases still run.
  Product campaign status = `overallCampaignStatus()` (running while any campaign runs). The first campaign launches with
  the launch task; Media Buyers/Admins (`campaign.manage`) add more with **New campaign** while live; status and details
  are changed per campaign. Drop / complete stop every campaign.
- **Tasks board** (`/tasks`, everyone): `ManualTask` (title, details, To do / In progress / In review / Done, urgency =
  `Priority`, due time (Dhaka), assignee, optional product, links) + `ManualTaskComment` with @mentions. Drag and drop
  (pointer, touch, keyboard) or the Status field in the task window. Creator, assignee and Admins can change / move;
  creator or Admin can delete; anyone can comment. Tasks linked to a restricted-brand product are hidden like the product.
  Notifications carry `Notification.link` (`/tasks?task=…`). Dashboard lists "From the Tasks board".
  Actions take `manualTaskId` (never `taskId`, which `brandAllowed` reads as a workflow task).

## Round 8 (running products, resources, dashboards, reminders)
- **New product** button on the dashboard for Admins and Media Buyers (`canAddProduct` / `canAddRunningProduct` in
  `domain/resources.ts`; Media Buyers can now add products too). The add window has two modes: **New product** (research as
  before) and **Already running** (Admins / Media Buyers): name + brand required, image / supplier / resources optional;
  it starts **Live** (`Product.addedRunning`, campaign #1 "Running campaign" RUNNING) and the picked creative batch
  (name, formats, due) is created and assigned straight away.
- **Resources = one shared list**: product links (`referenceLinks`) + links added on the Image tab (`imageResourceLinks`)
  + Video tab (`videoResourceLinks`) all show on Product review and on both creative tabs, each tagged Product / Images /
  Videos. A tab's makers, Seniors, Media Buyers and Admins add there (`canEditResources`) and can remove that tab's links.
- **Dashboards** lead with the product (brand + name), then "Your task: …"; Creative cards the same. Supply Chain / Media
  Buyers / Admins get a **Test orders** section (to place / on their way). Every job role has a help line.
- **Due reminders** (`domain/reminders.ts`, `runDueReminders`, on every `/api/cron/morning` call): one "Due soon" ~3 h
  before and one "Overdue" notification per due time (`dueSoonNotifiedAt` / `overdueNotifiedAt` on Task and ManualTask),
  also sent to phones / Telegram. On Vercel the scheduler only runs daily; on the VPS every 10 minutes.
- A named batch #1 shows its own name (falls back to "First creatives").

## Round 9 (Add Product, Shipments, Ad budget, roles)
- **"Add Product"** everywhere (button, window, shortcut). New permission **Add running products** (`product.addRunning`,
  Media Buyers by default; Shakil has it and `product.create`). Already-running products take name, brand, product URL
  (`websiteUrl`), picture, **old image / video assets** (`Product.oldImageAssets` / `oldVideoAssets`, shown with Resources
  tagged "Old images" / "Old videos") and resources; **new creatives are optional** (tick box). Shared service
  `services/running-product.ts`.
- **Settings** lives in the profile menu (removed from Admin ▾).
- **Shipment Management** (`/shipments`, Products ▾; `shipments.view` / `shipments.manage`, Supply Chain + Media Buyers by
  default): `ShippingVendor` (Al Baraka default, add more inline), `Shipment` (product, vendor, ordered by (text), order date,
  total weight, quantity, shipping cost typed in BDT, ETA, shipping paid?, arrived?, note). States via `shipmentState()`
  (ordered / on the way / late / arrived — arrived cards are green); filters All · On the way · Payment pending · Arrived.
  **Request reorder** creates a new shipment for the same product (`reorderOfId`, `reorderDraft()`). "Add a product for
  listing" creates a running product. **Every new product order (Orders tab) creates a shipment** (`productOrderId`,
  default vendor, weight × qty, shipping × qty) and notifies Supply Chain; order rows link to it.
- **Ad budget** (`/ad-budget`, Admin ▾; `adbudget.view` / `adbudget.manage`, Admins only by default): `AdProvider`,
  `AdAccount` (currency code; `CURRENCIES` in `domain/ad-budget.ts`; editable), and **ad funds** (see Round 10).
- **Roles & permissions**: every capability has a feature `group` (`CAPABILITY_GROUPS`); a new capability shows up on the
  Roles page automatically, unticked. `PermissionRole` = named permission set; `User.permissionRoleId` + `extraPermissions`;
  `User.permissions` always = `effectivePermissions(role, extras)` (recomputed when a role or person changes), so `can()`
  is unchanged. New people / job-role changes start on the role named after the job role. Roles tab (grouped grid) and
  People tab (job role, permission role, admin access, extras, restricted brands).

## Round 10 (ad funds, shipment dates) — supersedes Round 9 where they differ
- **Ad fund** = one `AdPayment` row (kept the table): provider, fund receive date (`paidOn`), credited accounts (`AdCredit`s),
  the **provider bill** (`amountBdt`, computed by `fundBill()`): BDT credits + a typed fee (`feeBdt`) + USD credits × the fund's
  dollar rate (`usdRate`, no fee). Paid? YES/NO (`paid`, `paidAt` = paid date), reference, note. "Record Ad Fund" on Overview.
- Overview tiles in order: Ad fund cost this month · Provider balance (unpaid bills = what we owe) · Received BDT accounts ·
  Received USD accounts. **Ad spend tab is automatic**: the fund bills month by month (no manual entries; `AdSpend` table and
  its actions are kept unused). Month switcher uses ‹ › buttons (the native month input's icon was invisible).
- A fund's bill shown everywhere = its credits' BDT values (USD × rate; older funds use `AdCredit.rateToBdt`) + fee, so every
  month total includes USD; `costBreakdown()` shows the parts. **History tab** (`fundHistory()`): every fund received per
  account, provider fee and payment to the provider (on its paid day), newest first, grouped by month.
- **Shipments**: tiles On the way · Shipping unpaid · Shipping paid (BDT) · Active Shipments (= all shipments); tiles that
  match a filter are clickable; the page opens on **All**. `Shipment.shippingPaidOn` / `arrivedOn` (Dhaka days; `flagDay()`):
  set to today by the one-tap buttons, editable in the dialog. Desktop = table, below `lg` = cards.

## Round 11 (edit access, optional research checklist, new permissions)
- **View for all, edit for assigned**: everyone who can see a product can view it; changing it needs an Admin, **Edit every
  product** (`product.editAll`), or being **assigned** = the product's media buyer or anyone who has / had a task on it — and the
  matching role permission. Rule in `domain/product-access.ts` (`canEditProduct`); enforced by `defineAction({ productEdit: true })`
  (brief, resources, website link, campaigns, launch, new batch, complete, drop, send back, override, due override) and mirrored
  in the UI by `ProductDetail.editable` (edit controls hidden, header shows "View only"). **Not edits** (stay open to anyone with
  the permission): Senior reviews / Product review, comments, orders & test orders, shipments, the maker's own task.
- **Research SOP checklist is optional**: `researchBlockers()` no longer counts it; `ChecklistPanel optional` shows it as a guide.
  Creative / launch checklists keep their required items.
- **New permissions** (unticked by default): `product.editAll` (Edit every product), `orders.placeTest` (Place test orders — Media
  Buyers / Supply Chain still can by job role), `tasks.manageAll` (Manage all board tasks: edit / move / delete anyone's).
  `product.override` is now labelled "Edit product details" (Round 15).

## Round 12 (quick actions, more time, my products, search, history, guide)
- **Home quick actions** (`components/queue/quick-actions.tsx`): review rows have **Approve / Changes** (note popover);
  own open tasks have **Send for review** (opens the task's ready form); unassigned rows have **Assign** (eligible job role, brand
  access). Rows use a link overlay with the actions above it (`relative z-10`).
- **Ask for more time** (`requestMoreTimeAction`, `task/more-time.tsx`, in the task window for the assignee of an open task):
  posts a ⏱ note in the task discussion and notifies the product's media buyer + Admins; an Admin then changes the due date
  (existing due editor). No schema change.
- **My products** filter on Products (`ProductRow.mine` = media buyer or has / had a task); on by default for Media Buyers.
- **Search (⌘K)** also finds open tasks, Tasks-board tasks, orders and shipments (`paletteMoreAction`, brand-scoped).
- **History** side panel on the product page (`history-button.tsx`, `productHistoryAction`, lines from `domain/history.ts`
  `describeEvent()`), loaded on open, grouped by day.
- **Welcome guide** on Home per role (`domain/guide.ts`, `dashboard/welcome-guide.tsx`); dismissed per person in localStorage.

## Round 13 (no lock, merged first step, Home groups)
- **No lock on creative work** (supersedes Round 5's chain gating and Q3): every creative task is created **TODO** with its due date
  straight away; `dependsOnId` only orders the board. Approving a step unlocks nothing; reopening never re-locks. Data migration
  `20261124090000_unlock_creative_tasks` opened every LOCKED task (due = batch due, else now + SLA). LOCKED stays in the enum.
- **Stepper: one first step "Research & review"** (5 steps; `STEPPER_STEPS`), with a `note` "Researching" / "Waiting for review"
  while early. The phase tab is labelled "Research & review". Code that used step indexes: images = 1, videos = 2, ordering = 4.
- **Home**: new groups **Sent for review** (my SUBMITTED) and **Done — last 14 days** (my APPROVED, collapsed); **Products to
  approve** (stage REVIEW) for people with `product.approve`. Admins see reviews as **Waiting for review** with "Waiting N days"
  (no Approve / Changes in the row); review rows show "Sent <date>" instead of the maker's due date. The stat strip hides zero
  counters (except "my open tasks"). Due column widened.
- Website link card stacks vertically and truncates the link (no overflow in the side panel).

## Round 14 (where to add products and creatives)
- **Add Product** lives on **Products** (List `/products` and Board `/pipeline` headers, plus their empty states) and Home —
  **not** on Research. The C shortcut, search and links open `/products?add=1`.
- **Creative → "Add New Creative"** (`creative/add-creative-button.tsx`): **Existing product** = pick a live product the person
  may edit (`batch.request` + `canEditProduct`) and request a new batch (same `requestBatchAction` as the product page's
  "New batch"; shared fields in `creative/batch-fields.tsx`); **New product** = add an already-running product with its new
  creatives — the Add Product form is shown right in the window (`NewProductForm embedded`: no mode choice, creatives always requested). Shown to people with `batch.request` or `product.addRunning`.

## Round 15 (Image Designers research, Edit product)
- **Image Designers** get **See Research**, **Add products** and **Edit product details** by default (role defaults + data
  migration `20261205090000_image_designer_research`, which updates the "Image Designer" permission role and recomputes its
  people's permissions). A Researcher **or Image Designer** keeps the research task of a product they add (`keepsOwnResearch()`),
  so they fill it in and submit it themselves.
- **Edit product**: `product.override` is labelled **"Edit product details"**. After research, Admins or people with it who may
  edit the product (`canEditProductDetails()` = permission + assigned / Edit every product) see **Edit product** on Research &
  review (the research form, changes logged old → new) and **Edit product…** in the ⋯ menu (all fields).

## Round 16 (research for everyone who adds products, one edit flow, video count)
- **Research while in Research**: the assignee, an Admin **or anyone with Add products** (`product.create`) can fill in, tick
  and submit it (`canWorkOnResearch()` in `domain/product-access.ts`), even when a researcher holds the task.
- **The person who added a product counts as assigned** (`ProductAssignment.createdById`), so they can keep editing it.
- **One edit flow**: ⋯ → **Edit product** (after research; Admins or Edit product details + assigned) opens Research & review
  with the research form in edit mode (`EDIT_PRODUCT_EVENT`). The old field-by-field window is **Admin override…** and is
  Admin-only (server too: it also changes courier % and media buyer). Hidden during Research (the form is already there).
- **Video count per brand**: `Brand.minVideos` (Settings → Brands → "Videos"; Mr.WOW = 3 by migration
  `20261205120000_brand_video_count`). Video tasks of that brand ask "How many videos are in the folder?" (≥ minimum) when
  sent for review (`videosRequired()` / `videoCountError()` in `domain/labels.ts`); stored on `TaskSubmission.videoCount` and
  shown to the reviewer ("4 videos in the folder").

## Round 17 (bill payments, change log, shipment delete) — supersedes Rounds 9–10 where they differ
- **Bills are paid in parts**: `AdBillPayment` (amount, paid on, reference, note) per ad fund. `billStatus()` = unpaid / part / paid and what's left; every
  "paid / left to pay" total comes from the payments. `AdPayment.paid` / `paidAt` are only kept in step by `syncFund()` for older releases: never read them.
  A payment can't be more than what's left or dated in the future, and a bill can't be edited to less than what's already paid. "Mark paid" was replaced by **Add payment** (50% / full buttons).
- **Edit and delete** on Ad budget: funds and payments on the row (History rows open the same windows); accounts and providers on the Accounts tab,
  deletable only while nothing uses them (otherwise make the account inactive).
- **Change log** tab (`AdBudgetLog`, `logAd()`, `diffFacts()`): who added, edited (old → new) or deleted what; deleted records keep their details there.
  Every new Ad budget action must call `logAd()`. Funds are loaded with `lockFund()` before changing them.
- **Shipments** have Delete beside Edit and Reorder; the product order it came from stays; the product's History shows "deleted shipment S-n".

## Round 18 (installments, orders ↔ shipments) — supersedes Rounds 9, 10 and 17 where they differ
- **Installments = any amount, any number of times** (`domain/installments.ts`, `components/common/installments.tsx`): total · We paid · Due. Shared by ad fund
  bills and shipping. No percentage or "half" shortcuts (owner's rule). A new fund has an optional "Paid now" amount.
- **Shipping payments**: `ShipmentPayment`. `Shipment.shippingPaid` / `shippingPaidOn` are kept in step by `syncShipping()`; use `shippingStatus()`. A shipment
  without a cost still goes by its paid tick. Load with `lockShipment()` before changing money. Tiles count part payments.
- **Editing an order updates its shipment** field by field (`syncFromOrder()`), except fields changed by hand on the shipment, or a cost below what's paid; the message says what was kept.
- **Delete order** (`orders.manage`): asks whether to delete its shipment too (ticked unless it arrived or has payments).
- **Reorder** also adds a product order (ticked by default) when the product is in ordering, has an earlier order and the person has `orders.manage`.
- **Alerts** (`services/supply-alerts.ts`) to the media buyer, Admins and Supply Chain: on arrival, and once when late (`lateAlertDue()`: from 10:00 the day after the
  estimated day, sent by `runDueReminders`; `Shipment.lateNotifiedAt` resets when the estimated day changes).

## WhatsApp follow-up — removed (Dec 2026)
- A WhatsApp follow-up / Pathao / Replibee module was built and then **removed at the owner's request** (no pages, nav, permissions,
  cron or webhooks remain). Its migrations (`20261209090000_whatsapp_followup`, `20261210090000_followup_sequence`,
  `20261210150000_replibee_sync`) had already run, so the tables (`Followup*`, `MessageTemplate`, `Replibee*`) stay in the schema,
  unused.
  The full code is in git history (commits up to `45d1fe1`) if it's wanted again.

## Audit phase 1 — fix and tidy (Dec 2026)
- **Home row button = the task's real next step** (`MyTaskQuickAction`): creative → Send for review, Campaign Launch → **Launch**,
  research → **Open research**, product approval → **Review product**.
- **Stepper state `open`** ("0/3 approved", not ticked): a step the product is past but whose creative isn't all approved. `laneProgress()`
  counts the newest batch while in Creative and **every batch** once Ready to launch / Live.
- **Search** ranks with `searchScore()` (`domain/search.ts`): every typed word must appear; whole word > start > middle; no fuzzy letters.
- **Sign-in returns to the page being opened**: `proxy.ts` adds `?next=` and passes the address in the `x-sop-path` header for
  `requireUser()`; always go through `safeNextPath()` / `withNext()` (`domain/next-path.ts`, only paths inside the app).
- **No access** → Home with a note (`/dashboard?denied=<area>`, `domain/no-access.ts`). A new gated page needs an area there + `AREA_FOR`.
- **Real 404 for missing / hidden products**: `products/[id]/layout.tsx` checks on direct opens (a page under `loading.tsx` always
  answers 200). That's why the Products list lives in `products/(list)/`: its `loading.tsx` must not wrap `[id]`.
- **Pipeline board**: the 5 open stages fit a 1280 px screen (empty ones are slim); Completed / Dropped fold underneath.
- `RETIRED_TASK_TYPES` (Landscape, Store listing) are hidden from Settings. Migration `20261222090000_remove_followup_permissions`
  removed the leftover `followup.*` permission keys.

## Audit phase 2 — smoother daily work (Dec 2026)
- **Days off** (`Settings.weeklyOffDays`, default Friday; `Settings.holidays`; Settings → Days off): `dueAtFrom(start, hours, off)` skips them for
  automatic due dates (whole days, no office hours). Server code loads them with `daysOff(tx)`. Hand-picked batch dates are not moved.
- **Late = the due day has passed** (`dueBucket` / `daysLate`, Dhaka days); something due earlier today is still "due today" ("Was due 3 pm").
  Home splits late work into **3 days or more** and **1–2 days late**. The word in the UI is "late", not "overdue".
- **Briefs to write** (`domain/brief.ts`, `getBriefsToWrite`): products with open creative tasks and no brief, on the media buyer's Home (Admins also see ones
  without a media buyer), in the morning summary, and one reminder after 24 h (`Product.briefReminderAt`). `?brief=1` opens the brief for writing. Makers see "Brief pending".
- **Task window** shows `TaskContext`: picture, supplier / website, brief, the approved original (follow-ups) and resources. Above the ready form for makers, below the review for reviewers.
- **Rows and cards** show the batch (`batchTitle()`) and request type; review rows on Home open the submitted links (`SubmittedLinks`) before Approve.
- **Add Product → To research** only asks brand, name and supplier link, then opens the one research form, which **saves by itself** (1.2 s after the last change;
  saves within 30 min by the same person merge into one history line). Edits after research stay manual. `useUnsavedWarning()` asks before leaving.
- **Duplicate warning** (`domain/duplicates.ts`, `similarProductsAction`): same supplier page or similar name, only products the person can see. Never blocks.
- **Product pictures**: `PictureField` (upload, paste, drop or link). `Product.imageUrl` = a link or `/api/assets/<id>`; pictures of restricted brands are only served to people with access.
- **Alerts are grouped per product and kind** (`domain/notification-groups.ts`) in the bell and on phones. Mentions, comments and alerts with their own link stay single.

## Navigation feel (Nov 2026)
- **Loading bar** (`components/shell/nav-progress.tsx`, in the app layout): starts on any same-site link click (document
  listener) or a push/replace from `useNavRouter()` (use it instead of `useRouter()` when navigating in code); finishes once
  the new page has replaced its `[data-skeleton]` placeholder. Shown after 120 ms only. The top menu highlights the clicked
  item at once (`usePendingPath()`).
- **Every route has a `loading.tsx`** whose skeleton root carries `data-skeleton` (`components/common/skeletons.tsx`; the
  product page one is shaped like the page). `app/(app)/template.tsx` wraps pages in `.page-flow`: top-level blocks glide in
  (240 ms); placeholders fade in only after 140 ms so fast pages never flash grey. Clickable cards (`raised-hover`) press in.
- The server renders in ~15–60 ms; slowness is network / hosting distance (Vercel function ↔ database), not rendering.

## Alerts: phone push + Telegram + 10:00 summary
- **Web Push** (free, `web-push`): `public/sw.js` shows notifications; `src/app/manifest.ts` + `/public/icons`
  make the app installable (iPhone only allows push from a home-screen app). VAPID keys are generated on first
  use and stored in `Settings` — no env vars. Devices: `PushDevice` (removed when the push service says 404/410).
- **Telegram** (free): an Admin pastes the BotFather token in **Settings → Notifications**; the server checks it
  (`getMe`), sets the webhook to `/api/telegram/webhook` with a random `secret_token` and stores token/username/
  secret in `Settings`. People link from **My profile → Connect Telegram** (one-time `/start <code>`, 15 min).
  Bot commands: `/today`, `/stop`. Telegram needs a public https address (won't work on localhost).
- **Instant alerts**: every in-app `Notification` is also sent to the person's devices/Telegram after the
  action's response (`after()` in `defineAction` → `flushAlerts()`, claimed via `pushedAt`). Per-person
  `alertsInstant` / `alertsDigest` toggles.
- **Morning summary** (`domain/digest.ts`, `runMorningDigest`): `/api/cron/morning`, scheduled by `vercel.json`
  (`0 4 * * *` UTC = 10:00 Dhaka; on Vercel Hobby it may arrive any time within that hour). On a VPS use system
  cron. Idempotent: never before 10:00 Dhaka and once per day (`Settings.lastDigestOn`). Optional `CRON_SECRET`.
- `/api/telegram`, `/api/cron`, `/sw.js`, `/manifest.webmanifest` are public in `proxy.ts` (they check their callers).
- **`/` is a public front page** ("eCom SOP system" + Log in / Open dashboard).
- **Push self-heals**: `PushSync` (app shell) re-saves this browser's subscription once per tab and replaces one made with
  an older VAPID key; the server deletes devices that answer 401/403/404/410.

## Team & restricted brands (Nov 2026)
- Team: Sk Moni (Master Admin) · Inamul (Reviewer, every permission except Bexven) · Jewel Rana (Admin) ·
  Shohagh (Media Buyer) · Rony (Video Editor) · Shakil (Image Designer, took over Kamrul's open work) ·
  Antu (Customer Support) · Fahim (Office Boy; enum `OFFICE_SECRETARY`) · Saddam (Supply Chain, `SUPPLY_CHAIN`,
  default `orders.manage`; added by a data migration without a PIN). New job roles: `CUSTOMER_SUPPORT`, `OFFICE_SECRETARY`
  (no default permissions). No PINs in migrations/seed: the Master Admin uses **Team → PIN for everyone**
  (sets one temporary PIN, forces a new PIN at next sign-in).
- **Removed people**: `User.removedAt` (Team → inactive → Remove). Hidden everywhere, history kept; sessions die.
- **Restricted brands** (`Brand.restricted`, e.g. **Bexven**): only the Master Admin and people ticked in the
  brand's column on Roles & permissions (`User.brandAccess`) see its products — even Admins need the tick.
  Enforced by `productScope()/taskScope()` (`services/brand-scope.ts`) in every product/task query,
  `getProductDetail(id, viewer)` (null → 404), `brandAllowed()` in `defineAction` (any action naming a
  productId/taskId/brandId), `notify()` (no notifications to people without access) and auto-assignment
  (`autoAssign(..., { brandId })` only picks people with access; otherwise unassigned).
  Only the Master Admin can mark a brand restricted (Settings → Brands).
- Research task: creator keeps it when they're a researcher / image designer **or when no researcher exists**; anyone with
  Add products can still finish it (Round 16).

## Mobile patterns
- Horizontal swipe rows use `no-scrollbar` (no visible scrollbar). Phase tabs never wrap and keep the open
  tab in view. Stepper has a compact phone layout (`CompactStepper`). Wide tables become card lists below
  `md` (products, orders); the pipeline stacks stages as collapsible sections; the task window is a
  bottom sheet on phones; empty board columns collapse to one line.

## Agreed decisions (from the brief review)
- Q1 Each product has an owning Media Buyer (`Product.mediaBuyerId`), auto-assigned at research submit;
  they write the brief, get review notifications and launch. Any Media Buyer or Admin may still review.
- Q2 Send-back Creative → Research cancels open creative tasks and reopens Research as REVISION;
  resubmitting creates a new batch (next number) with Phase 1 gating.
- Q3 If a Phase 1 task is reopened, its non-approved Phase 2 dependents go back to LOCKED; approved stay approved.
- Q4 Media Buyer may send back Creative → Research and Ready to Launch → Creative; Admin any stage to an
  earlier one. When sending to Creative the actor picks which tasks to reopen.
- Q5 No send-back from LIVE (use a new creative batch or Kill).
- Q6 Mark Completed auto-cancels open tasks (with confirmation).
- Q7 KILLED is terminal.
- Q8 Deactivating someone re-runs auto-assignment on their open tasks; if nobody is available they stay
  unassigned and Admin is notified.
- Q9 The creative brief is not a gate; tasks show "Brief pending" until it is written.
- Q10 Batch #N may include any of the 6 creative types (never the store listing); it snapshots the brief.
- Q11 Seeded non-admins and admin PIN resets set `mustChangePin`.
- Q12 Everyone can view all products/pipeline; mutations are role-gated.
- Q13 Stepper shows "Creative: step 2 & store" once both Phase 1 tasks are approved.
- Q14 Campaign STOPPED ≠ COMPLETED; completion is an explicit action.
- Auto-assignment counts LOCKED + TODO + REVISION + SUBMITTED as open; tie → least recently assigned.
- Research task belongs to its creator (Admin-created → auto-assigned to a Researcher; if none, the creator keeps it).
- Rate snapshot refreshes on every save while in RESEARCH and freezes at submit.
- Due dates = unlock time + SLA hours (wall clock, Asia/Dhaka for display/"due today").
- Margin badge is informational only, never blocks submit.
- Admin override edits data fields only, never stage/status.
- Notifications are in-app, polled (~30 s) — no websockets.

## Commands
`npm run dev` · `npm run check` · `npm test` · `npm run db:migrate` (create migration, local) ·
`npm run db:deploy` · `npm run db:seed` · `npm run build`
