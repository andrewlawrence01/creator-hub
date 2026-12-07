# CreatorHub Entity Relationship Diagram

This diagram was generated from the SQL schema files supplied with the CreatorHub project:

- `schema.sql`
- `content-schema.sql`
- `collaboration-schema.sql`

It documents the ten application tables and their declared primary-key and foreign-key relationships. It does not include the PostgreSQL session-store table because that table is managed separately by the session-store package and was not declared in these schema files.

## Files

- `creatorhub-erd.png` — image suitable for inclusion in the project submission.
- `creatorhub-erd.svg` — scalable version of the diagram.
- `creatorhub-erd.dot` — editable Graphviz source.

## Important verification note

This ERD is derived from the project's supplied SQL files. Before submitting, compare it with the live Render PostgreSQL schema to confirm that the deployed database has the same tables and constraints. This diagram is not represented as an export from pgAdmin.

## Render verification without changing data

Use Render's database connection information to connect with a PostgreSQL client or the Render database shell. Run read-only catalog queries only. Do not run schema scripts, `INSERT`, `UPDATE`, `DELETE`, `DROP`, or `ALTER` commands for this verification.

To list application tables:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type = 'BASE TABLE'
ORDER BY table_name;
```

To list foreign-key relationships:

```sql
SELECT
    tc.table_name,
    kcu.column_name,
    ccu.table_name AS foreign_table_name,
    ccu.column_name AS foreign_column_name,
    tc.constraint_name
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
  ON tc.constraint_name = kcu.constraint_name
 AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage AS ccu
  ON ccu.constraint_name = tc.constraint_name
 AND ccu.table_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_schema = 'public'
ORDER BY tc.table_name, kcu.column_name;
```

These queries only read PostgreSQL metadata.
