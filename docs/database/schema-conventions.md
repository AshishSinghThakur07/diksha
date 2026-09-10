# Schema Conventions

Detailed guidelines for database schema definitions in the DIKSHA platform.

## Column Type Conventions

- **IDs**: `UUID` (primary key, default `gen_random_uuid()`).
- **Strings**: `TEXT` (prefer over `VARCHAR` in Postgres unless a hard limit is required).
- **Numbers**: `INTEGER` for counts/IDs, `NUMERIC` for precise financial values, `FLOAT` where precision is less critical.
- **Booleans**: `BOOLEAN` (default `false` or `true` explicitly).
- **Dates/Times**: `TIMESTAMPTZ` (Timestamp with time zone).

## Relationship Patterns

- **One-to-Many**: Standard foreign key on the 'many' side.
- **Many-to-Many**: Use a junction table (e.g., `batch_members` linking `batches` and `users`).

## Enum Handling

- Prefer **Check Constraints** for simple, static lists of values (e.g., status flags).
- Use **Reference Tables** (foreign keys) for lists that may change or expand over time.
- Avoid native PostgreSQL `ENUM` types as they are harder to modify in migrations.

## JSON/JSONB Column Guidelines

- Use `JSONB` for flexible data structures (e.g., user preferences, feature flags).
- Do not overuse JSONB; relational data should stay in columns.

## Full-Text Search Preparation

- Utilize Postgres full-text search capabilities (e.g., `tsvector` columns) for search-heavy entities like student records or course material.

## Audit Trail Considerations

- Core tables should have `created_by` and `updated_by` columns tracking the UUID of the user who made the changes, alongside timestamps.

## Sample Table Template

```sql
CREATE TABLE public.example_entities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'inactive', 'archived')),
    metadata JSONB DEFAULT '{}'::jsonb,
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID REFERENCES public.users(id),
    
    CONSTRAINT uq_example_name_per_institute UNIQUE (institute_id, name)
);

CREATE INDEX idx_example_entities_institute_id ON public.example_entities(institute_id);

-- Apply updated_at trigger
CREATE TRIGGER update_example_entities_modtime
BEFORE UPDATE ON public.example_entities
FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
```

## Migration File Naming

- Format: `YYYYMMDDHHMMSS_description.sql`
- Example: `20231027153000_create_institutes_table.sql`
