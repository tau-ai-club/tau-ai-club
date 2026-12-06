<!-- Playbook file v1.0.0 (module vercel), adapted by playbook-adopt 06.12.2026 to this project's flow. Full runbook: HANDOVER.md §3. -->
# Deploy: tau-ai-club on Vercel

Pushes to `main` and database changes always ask Yonatan first, every time.

## Preview
Every branch pushed to GitHub gets a Vercel preview address. The manager clicks it on phone and desktop width, Hebrew and English.

## Go live
1. `npm run check` ends in PASS on the merged tree (or the tree equals a commit the builder already tested, docs aside).
2. A new migration goes first: Yonatan runs the SQL in a new Supabase query, the manager verifies it read-only, and its file name is added to `supabase/migrations/.applied`.
3. With Yonatan's OK: `git push origin refs/heads/launch/members:refs/heads/main` (and the same branch). Vercel deploys `main` in about 3 minutes. The manager checks the changed pages live.

## Roll back (one step)
Vercel dashboard → the project → Deployments → the last good production deployment → "Promote to Production" (Instant Rollback). A database change is undone with a new migration, never by editing an applied one.
