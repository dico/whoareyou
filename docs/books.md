# Photo books

A print-ready book of timeline posts. The API (`routes/books.js`, `/api/books`) and saved books (`book_jobs`) exist; the app has no pages for them yet ([todo.md](todo.md#later-phase-8-pages-that-went-with-v1)). Visibility and sensitive mode apply to the people and posts in a book ([security-access.md](security-access.md#sensitive-content-mode)). Earlier design notes: `git show f59ab70:docs/todo.md`.

## API

Photo book generation. Books are definitions stored in `book_jobs`; the HTML preview is rendered client-side from `/data`, and PDF is produced via browser print (`window.print()` with `@media print` CSS). No server-side PDF generation.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | List current user's books |
| POST | `/` | Create a book (title, contact_uuids, date_from/to, layout_options) |
| POST | `/preview` | Estimate post + page count for a set of params without creating a book. Returns `{ postCount, estimatedPages }`. Used by the wizard for live page-count feedback. |
| GET | `/:uuid` | Book metadata |
| PATCH | `/:uuid` | Update title/subtitle/layout_options (including `layout_options.overrides` for per-post weight, template, focal point, media/post exclusion, custom text, comment visibility, batch order/variant) |
| DELETE | `/:uuid` | Delete book |
| GET | `/:uuid/data` | Full rendered content: contacts + posts (with media, comments, reactions). Posts come from the saved **snapshot** (`layout_options.snapshot.postUuids`) — falls back to a dynamic query for legacy books without one. **Never includes `private` posts from any user** — enforces `WHERE visibility IN ('shared','family')`. Comment rows include `author_avatar` (thumbnail_path) for bubble rendering. |
| GET | `/:uuid/regenerate-preview` | Returns `{ added, removed, total, currentTotal, generatedAt }` describing what a regenerate would change. Shows that new posts are available. No mutation. |
| POST | `/:uuid/regenerate` | Re-runs the post query for the book's current contacts/dates/visibility, replaces `layout_options.snapshot`, and prunes per-post overrides (`postWeight`, `templates`, `customText`, `hideComments`) that reference posts no longer in the book. Returns `{ added, removed, total, generatedAt }`. |
| POST | `/:uuid/cover` | Upload a custom cover image (multipart `cover` field, image only). Processed via sharp, stored under `/uploads/books/{uuid}/cover_*.webp`, replaces previous cover file. Updates `layout_options.theme.coverImage`. |
| DELETE | `/:uuid/cover` | Remove the custom cover image, reverting to the default gradient or theme color. |

**`layout_options` shape:**
```
{
  language: 'nb' | 'en',
  chapterGrouping: 'year' | 'contact' | 'none',
  includeComments: boolean,
  includeReactions: boolean,
  showPageNumbers: boolean,
  pageSize: 'bf-170x240' | 'bf-a5' | 'bf-a4' | 'small-square' | 'large-square' | ...,
  theme: {
    coverImage: '/uploads/books/{uuid}/cover_*.webp' | null,
    coverBg: '#hexcolor' | null,
    titlePosition: 'center' | 'top' | 'bottom' | 'bottom-left',
    accent: '#hexcolor',
    fontFamily: 'CSS font-family value',
    fontSize: 'small' | 'normal' | 'large',
    backText: 'custom back cover text' | null,
  },
  overrides: {
    postWeight:    { [postUuid]: 'full' | 'small' | 'hidden' },
    excludedMedia: [file_path, ...],
    mediaFocal:    { [file_path]: 'X% Y%' },
    mediaRotation: { [file_path]: 90 | 180 | 270 },
    templates:     { [postUuid]: 'hero-top'|'full-bleed'|'grid-2'|'grid-3'|'grid-4'|'text-heavy'|'image-side' },
    customText:    { [postUuid]: 'overrides post.body in book' },
    hideComments:  { [postUuid]: true },
    batchOrder:    { [batchKey]: [postUuid, ...] },
    batchVariant:  { [batchKey]: 'horizontal'|'vertical'|'big-left'|'big-top'|'grid'|'rows'|'columns' },
  },
  snapshot: {
    generatedAt: ISO timestamp,
    postUuids:   [post_uuid, ...]   // frozen list — see /regenerate
  }
}
```

`pageSize` selects the physical book dimensions in mm. Two groups: Bokfabrikken (Norwegian, much cheaper for Norwegian customers — 130×210, A5, 170×240, A4) and Blurb ImageWrap Hardcover (mini/small/large square + standard portrait/landscape + large landscape).

**Security notes:**
- Override values are saved as JSON. The book reader must check them against allow-lists before rendering, to prevent CSS or class injection (v1's reader did).
- Cover files at `/uploads/books/{uuid}/` are scoped to the book owner only (never readable by other tenant members or portal guests). Checked in `middleware/uploads-access.js`.
- `/preview` enforces tenant isolation and visibility filtering (same rules as `/data`).
