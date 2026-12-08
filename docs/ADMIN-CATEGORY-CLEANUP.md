# Admin Category Cleanup (Safe)

## Context
- Public service categories come from the `ServiceCategory` table and are listed via `GET /api/marketplace/categories`.
- The accidental `__probe__` category was created during production verification and is currently visible in public category filters/lists.
- **Do not delete production data directly from the database.** Use the authorized admin flow.

## Safe supported mechanism (implemented)
- API: `DELETE /api/admin/categories/:id` (ADMIN only)
- Web BFF: `DELETE /api/admin/categories/:id` (authorized admin session)
- Admin UI: `/dashboard/admin/categories` (lists categories and allows delete only when `Services: 0`)

### Safety guards
- Admin authentication/role required.
- Category must exist.
- Deletion is **refused** if the category has any services (`409 Conflict`).
- No cascade delete of services.

## Authorized cleanup procedure (production)
1. Log in as an authorized ADMIN in Chrome.
2. Open `https://skillbridge-eight-umber.vercel.app/dashboard/admin/categories`.
3. Locate `__probe__` (slug `probe`).
4. Confirm it shows `Services: 0`.
5. Click **Delete** and confirm the browser prompt.
6. Verify:
   - Category disappears from `/dashboard/admin/categories`.
   - `/api/marketplace/categories` no longer includes `__probe__`.
   - `/services` category filter/list no longer shows `__probe__`.
   - Legitimate categories still appear.

## If the category is not empty
- Do **not** delete it.
- Reassign/remove services first using an approved process, then re-check count.

## Notes
- This task did **not** execute cleanup against production.
- No production DB records were modified by this code change.