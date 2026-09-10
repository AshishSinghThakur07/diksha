# Database Functions & Triggers

This document specifies all automated database routines, functions, and triggers defined in the DIKSHA database architecture.

---

## 1. `fn_set_updated_at()`

### Specification
- **Language**: `plpgsql`
- **Security Mode**: `SECURITY DEFINER`
- **Execution Context**: `SET search_path = public`
- **Target Timing**: `BEFORE UPDATE` on all mutable tables

### Parameters & I/O
- **Input**: `NEW` (row record being updated), `OLD` (existing row record)
- **Output**: `NEW` record with `NEW.updated_at = now()`
- **Return Type**: `TRIGGER`

### Purpose
Guarantees that any update to a row reflects the true database server time of modification in `updated_at`, preventing client tampering or clock skew from compromising audit accuracy.

### Attached Triggers
- `trg_set_updated_at_institutes` on `public.institutes`
- `trg_set_updated_at_branches` on `public.branches`
- `trg_set_updated_at_profiles` on `public.profiles`
- `trg_set_updated_at_institute_memberships` on `public.institute_memberships`
- `trg_set_updated_at_branch_memberships` on `public.branch_memberships`

### Security Implications
Runs as `SECURITY DEFINER` with a fixed `search_path` set to `public`. This prevents malicious path injection attacks if an untrusted user executes a statement in a context with an altered search path.

### Failure Behavior
If `now()` cannot be evaluated or the column does not exist on a newly added table, the transaction aborts and rolls back changes, preserving data consistency.

---

## 2. `fn_handle_auth_user_created()`

### Specification
- **Language**: `plpgsql`
- **Security Mode**: `SECURITY DEFINER`
- **Execution Context**: `SET search_path = public`
- **Target Timing**: `AFTER INSERT` on `auth.users`

### Parameters & I/O
- **Input**: `NEW` (new `auth.users` record containing `id`, `email`, `phone`, `raw_user_meta_data`)
- **Output**: Inserts record into `public.profiles` with `auth_user_id = NEW.id`
- **Return Type**: `TRIGGER`

### Purpose
Decouples Supabase Auth user identity management from application profile metadata. When a user registers or is invited via Supabase Auth, their corresponding application profile in `public.profiles` is immediately instantiated without requiring an external webhook or manual client call.

### Attached Triggers
- `trg_on_auth_user_created` on `auth.users`

### Security Implications
- Runs as `SECURITY DEFINER` to allow writing into `public.profiles` during system registration before client-level session tokens might have completed full RLS handshakes.
- Uses `ON CONFLICT (auth_user_id) DO NOTHING` to defend against duplicate insertion attacks or race conditions.
- Validates that `preferred_language` conforms to supported values (`'en'`, `'hi'`), defaulting to `'en'` on unexpected input.

### Failure Behavior
In the event of an unhandled error inside profile creation, the transaction rolls back, preventing orphaned auth identities without corresponding application profiles.
