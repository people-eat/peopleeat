# File Storage

## Context

The template needs a place to put user-uploaded files (today: chat attachments — images, PDFs, and audio) and a posture for any future
binary payload that isn't a row of structured data. The decision touches deployment shape, backup strategy, request paths, and the
authorization model: where the bytes live changes how every other system around them behaves.

Three broad options are on the table:

1. **Postgres** — store bytes in a `bytea` column on a regular table.
2. **Local filesystem** — write files to a path on disk, keep a row in Postgres pointing at that path.
3. **Object storage (S3 / R2 / GCS)** — upload to an external bucket, keep a row in Postgres pointing at the object key.

The constraint that drives the call: this template is shipped as a **single-container deployment** (Coolify pulls one Docker image, runs it
behind a reverse proxy, points it at a managed Postgres). It is meant to be cloned and stood up by one developer in an afternoon, with no
external services beyond a database. Anything that adds a second piece of infrastructure on day one is a tax paid by every project that
forks this template — including the ones that will never need horizontal scale.

## Decision

**Files live in Postgres as `bytea` columns** in a single, **consumer-agnostic** `FileUploads` store. Each row carries the original
filename, IANA media type, byte length, and the raw payload. `userId` is set for user-uploaded files and **nullable** for system-generated
artifacts (e.g. customer gift-card purchase receipts). Other parts of the app reference uploads by `fileUploadId` — typically through their
own join row, the way chat and outbound-email attachments do — rather than each domain growing its own blob table. An HTTP-route-side
per-file size cap (10 MB at the upload route today) bounds the in-memory cost so the payload column stays well-behaved without streaming.

The canonical store is `FileUploads` in `src/server/db/schema.ts`:

```text
FileUploads
  fileUploadId PK, userId FK → users (nullable), filename, mediaType, size, bytes bytea, createdAt
```

Chat is the first interactive consumer: the `ChatMessageUserAttachments` join row links a `ChatMessagesUser` message to one or more
`FileUploads` rows in send-order. Offer negotiation chats use `BookingRequestOfferEventAttachments` (MESSAGE_SIMPLE events); support request
chats use `SupportRequestMessageAttachments`. Booking-request kitchen photos use `BookingRequestKitchenDetailsPhotos` (owner, pool-eligible
cook, or admin download). Gift-card purchase receipts store `GiftCards.invoiceFileUploadId` and may also appear on
`OutboundEmailAttachments`. Regenerating a gift-card PDF deletes the previous file only when no outbound email or WhatsApp attachment still
references it. `OutboundEmailAttachments.fileUploadId` cascades on file delete, so an emailed copy is kept. Profile pictures store
`Users.profilePictureFileUploadId` (see [profile-pictures.md](../features/profile-pictures.md)). Google / Facebook sign-up may create a
null-owner `FileUploads` row referenced by `AuthOauthTickets.profilePictureFileUploadId` until `userCreate` assigns `userId`. New consumers
follow the same pattern — reference `FileUploads.fileUploadId` from a domain-specific join or FK, layer per-consumer cascade and
authorization rules on top. A new domain-specific blob table is the exception, not the default.

**Bytes never travel through GraphQL.** The `FileUpload` GraphQL type exposes metadata plus a URL (`fileUploadId`, `filename`, `mediaType`,
`size`, `url`). Resolvers and hydrates select only those columns via `fileUploadMetadataColumns` / `fileUploadMetadataLoad`
(`src/server/db/fileUploadMetadata.ts`). Clients fetch the payload from `GET /api/file-uploads/:fileUploadId`. The full-row loader
`fileUploadLoad` (includes `bytes`) is reserved for that download route.

The upload and download routes are likewise consumer-agnostic:

- `POST /api/file-uploads` — multipart upload, returns `{ fileUploadId, filename, mediaType, size }`. The signed-in user may store jpeg,
  png, webp, gif, PDF, plain text, Word (`.docx`), and the audio types in `src/shared/fileUploadMediaTypes.ts`. HTML, SVG, and other active
  types are rejected (`415`).
- `GET /api/file-uploads/:fileUploadId` — streams the bytes back with `X-Content-Type-Options: nosniff`. Bitmap images and audio are
  `Content-Disposition: inline`. Everything else, including PDF and any older HTML or SVG row, is `attachment`. HTML, SVG, and XML are
  served as `application/octet-stream` so the browser cannot render them on this origin. Authorization:
  1. the session user owns the upload, or
  2. the upload is any user’s **current profile picture** (`Users.profilePictureFileUploadId`) — public, no session required, or
  3. the upload is any cook’s **current logo** (`Cooks.logoFileUploadId`) — public, no session required (see
     [cook-profile.md](../features/cook-profile.md)), or
  4. a **published** city / partner / occasion / blog post references the id as hero or section image, or
  5. a **published, non-deleted** cook meal references the id as `imageFileUploadId` (see [cook-meals.md](../features/cook-meals.md)), or
  6. a **published** customer or cook testimonial lists the public URL in `imageUrls` (JSON string array of `/api/file-uploads/{id}` — see
     [testimonials.md](./testimonials.md)), or
  7. the session user is a **peer** on an offer or support chat that attaches the upload (`BookingRequestOfferEventAttachments` /
     `SupportRequestMessageAttachments` — customer, cook, or admin for offers; owning customer or admin for support), or the request owner /
     a pool-eligible cook / an admin on `BookingRequestKitchenDetailsPhotos`, or a **customer / cook / admin** on an offer whose
     offer-scoped menus (meal options) or frozen `configuredMenu` snapshot reference the id as a meal image — including **draft** meals
     (public publish is not required for offer peers; see [booking.md](./booking.md) and [cook-meals.md](../features/cook-meals.md)), or the
     guest or cook on an offer whose `cookGuestInvoiceFileUploadId` matches, or
  8. the session user is an **admin** and any content page (draft or published) or any meal (including drafts / soft-deleted) references the
     id (see [`content-sections.md`](./content-sections.md)), or
  9. the session user is an **admin** and any customer or cook testimonial (including `PENDING_REVIEW`) lists the URL in `imageUrls`, or
  10. the session user is an **admin** and the id is a gift-card `invoiceFileUploadId`, a booking-offer `customerReceiptFileUploadId` /
      `cookStatementFileUploadId` / `customerCookInvoicePreviewFileUploadId` / `cookGuestInvoiceWorksheetFileUploadId` /
      `cookInvoiceFileUploadId` / `customerInvoiceFileUploadId` / `cookGuestInvoiceFileUploadId`, an `OutboundEmailAttachments` row, or a
      `WhatsAppMessageAttachments` row (Concierge inbound media), or
  11. the cookie session’s unconsumed `AuthOauthTickets.profilePictureFileUploadId` matches (registration preview; private cache).
      Unauthenticated public pages rely on (2), (3), (4), (5), and (6).

### Why `bytea` over `oid` / large objects

- `bytea` round-trips as a normal column on `INSERT` / `SELECT`. Drizzle, the migration runner, and pg's logical replication all see it as a
  plain column. Large objects (`oid` / `pg_largeobject`) require a separate `lo_create` / `lo_write` API and a sidecar table that the rest
  of the persistence stack would also have to learn to clean up.
- The per-file cap keeps bytes small enough that streaming buys nothing — the entire payload fits in memory comfortably during the
  insert/select round trip.
- Drizzle has no first-class `bytea` builder, so the schema defines one via `customType` (`src/server/db/schema.ts`) that round-trips as a
  Node `Buffer`. This is a one-line price for a column type the rest of the codebase treats as ordinary.

### Lifecycle

- **Atomic writes**: the `bytea` insert and any consumer-side join-row inserts go in the same transaction as the owning entity's write.
  Subscribers never see a half-attached message (see [chat-persistence.md](./chat-persistence.md#attachments) for the chat-specific shape).
- **Cascade**: deletion follows the FK chain — drop the user, that user's file uploads go with them; null-owner (system) uploads are not
  cascade-deleted by user removal. Consumer join rows cascade away with their owning entity (e.g. chat-message delete drops the
  `ChatMessageUserAttachments` join rows but leaves the underlying `FileUploads` row reachable by id; that row is removed when the owning
  user is deleted, if any). Gift-card `invoiceFileUploadId` is `ON DELETE SET NULL` on the upload. No orphaned blobs to garbage-collect on a
  separate schedule.
- **Backups**: `pg_dump` covers everything. There is no second backup pipeline to set up, rotate, or test-restore.
- **Replication**: logical / physical replication carries the bytes along with the rows. Failover treats files like every other piece of
  state.

### When this stops being right

This decision is calibrated for the template's defaults — single container, managed Postgres, per-file caps in the low tens of MB. Projects
forking the template should revisit it when any of the following becomes true:

- **Total file volume is large relative to the active dataset.** A few GB of attachments alongside a 100 MB transactional dataset is fine;
  hundreds of GB of media on top of a small operational schema makes `pg_dump`, replication, and instance sizing painful.
- **Per-file size grows past tens of MB.** The "fits in memory" assumption that lets us skip streaming breaks down, and `bytea` is a poor
  fit for streaming.
- **Files need to be served directly to clients at high volume.** Postgres-backed delivery routes through the Node process; a CDN-fronted
  bucket is the right shape once read traffic dominates.
- **The deployment goes horizontally multi-region.** Postgres still works, but at that point a second piece of infrastructure (object store)
  is no longer the marginal cost it would be on day one.

The migration path off Postgres is intentionally cheap: `FileUploads` already has the metadata columns an external store would key off
(`filename`, `mediaType`, `size`), so swapping `bytes bytea` for `objectKey varchar` is a column-level change. Consumers reference uploads
by `fileUploadId` only — they never see the bytes column directly — so a swap is invisible to every join-table and resolver above the store.
Until that day, the row-shaped approach keeps the deployment surface area small.

### Exception: Garage object storage

Binaries that outgrow the Postgres `FileUploads` posture (today: LiveKit call-recording **audio**) live in Coolify-hosted **Garage** (S3
API) behind `serverRuntime.objectStorage`. Metadata for those consumers stays in Postgres (e.g. `BookingRequestOfferCallRecordings`). Chat
attachments, profile pictures, and other interactive uploads stay in Postgres.

**Key-prefix convention:** each consumer owns a prefix under the shared bucket (call recordings use
`{livekitRoomPrefix}/call-rooms/{roomId}.ogg`). New consumers add another prefix — they do not get a second bucket or a second runtime.

**Admin insight:** `/admin/file-store` lists bucket objects via `Admin.objectStorageObjects` (prefix + S3 continuation-token pagination).
Recording playback / summary / transcript live on `/admin/calls/$bookingRequestOfferCallRoomId` (`AdminCallPage`); failed recordings can be
deleted via `objectStorage.deleteObject` + DB row remove. The file-store page remains the bucket-wide ops view.

Env: `OBJECT_STORAGE_S3_*`. See [call-recordings.md](../features/call-recordings.md) and
[admin-file-store.md](../features/admin-file-store.md). MinIO is not used (community edition archived).

## Alternatives Considered

| Alternative                  | Why rejected                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local filesystem**         | Requires a Docker volume mount in Coolify (extra config per environment), couples the file lifecycle to a path the database doesn't see (orphans on failed inserts, ghosts on cascaded deletes), and forecloses horizontal scale — two app containers can't share `/var/app/uploads` without adding NFS or a shared volume. Backups now need a second pipeline alongside the DB dump.                     |
| **Object storage (S3 etc.)** | Adds a second external dependency on day one — credentials, bucket lifecycle, CORS, presigned URL plumbing, and a second authorization surface that has to stay in sync with the application's own. Pays off at scale; overkill for the single-container baseline this template targets. The migration path off `bytea` is a column-level change, so we defer the cost until a project actually needs it. |
| **`oid` / large objects**    | Separate `lo_create` / `lo_write` API, a sidecar `pg_largeobject` table the rest of the persistence stack has to learn about for cleanup, and no benefit at the file sizes a per-route cap admits.                                                                                                                                                                                                        |

## Consequences

- **Single-container deploys stay single-container.** Cloning the template and pushing to Coolify needs Postgres and nothing else; no bucket
  to provision, no volume to mount.
- **Files inherit the database's operational story.** Backups, restores, replication, transactional integrity, and authorization all work
  exactly like every other table. There is one mental model for "where state lives," not two.
- **Database size grows with file volume.** Acceptable because per-file caps bound the rate, and the deployment is sized for a transactional
  workload anyway. Projects that expect large media volumes should plan a migration before that growth becomes the dominant cost driver.
- **Reads route through the Node process.** Files served to clients flow through an authenticated route handler. This is the right shape for
  short-lived, authorized access; it is the wrong shape for high-volume public CDN delivery. Image size, format, and loading defaults live
  in [image-delivery.md](./image-delivery.md) (client WebP presets, `AppImage`, follow-ups for variants / CDN).
- **Adding a new consumer is a one-table change.** Define a join row that FKs from the consumer entity to `FileUploads.fileUploadId`, layer
  per-consumer cascade and authorization rules on top, run `npm run db:generate`. No second system to wire, no parallel blob table to
  invent.
