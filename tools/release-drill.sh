#!/usr/bin/env bash
set -euo pipefail
umask 077

release_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
release_image="${1:-diksha-release:candidate}"
release_tmp="$(mktemp -d)"
release_id="diksha-drill-$$"
release_db="$release_id-db"
release_app="$release_id-app"

cleanup() {
  local status=$?
  if (( status != 0 )); then
    docker logs --tail 12 "$release_app" 2>/dev/null || true
  fi
  docker rm -fv "$release_app" "$release_db" >/dev/null 2>&1 || true
  docker network rm "$release_id" >/dev/null 2>&1 || true
  rm -rf -- "$release_tmp"
}
trap cleanup EXIT

release_admin_pw="$(openssl rand -hex 20)"
release_migrate_pw="$(openssl rand -hex 20)"
release_runtime_pw="$(openssl rand -hex 20)"
release_jwt="$(openssl rand -hex 32)"

openssl req -x509 -newkey rsa:2048 -noenc -days 2 -subj '/CN=DIKSHA isolated drill CA' \
  -keyout "$release_tmp/ca.key" -out "$release_tmp/ca.crt" > /dev/null 2>&1
openssl req -new -newkey rsa:2048 -noenc -subj '/CN=db' \
  -keyout "$release_tmp/server.key" -out "$release_tmp/server.csr" > /dev/null 2>&1
printf '%s\n' 'subjectAltName=DNS:db' 'extendedKeyUsage=serverAuth' > "$release_tmp/server.ext"
openssl x509 -req -in "$release_tmp/server.csr" -CA "$release_tmp/ca.crt" -CAkey "$release_tmp/ca.key" -CAcreateserial \
  -days 2 -extfile "$release_tmp/server.ext" -out "$release_tmp/server.crt" > /dev/null 2>&1
chmod 644 "$release_tmp/ca.crt"
chmod 711 "$release_tmp"

docker network create "$release_id" > /dev/null
docker run --rm -d --name "$release_db" --network "$release_id" --network-alias db \
  -e POSTGRES_PASSWORD="$release_admin_pw" postgres:16-bookworm > /dev/null
for _ in {1..40}; do
  if docker exec "$release_db" pg_isready -q -h 127.0.0.1; then break; fi
  sleep 1
done
docker exec "$release_db" pg_isready -q -h 127.0.0.1
docker cp "$release_tmp/server.crt" "$release_db:/var/lib/postgresql/data/server.crt"
docker cp "$release_tmp/server.key" "$release_db:/var/lib/postgresql/data/server.key"
docker exec -u root "$release_db" chown postgres:postgres /var/lib/postgresql/data/server.crt /var/lib/postgresql/data/server.key
docker exec -u root "$release_db" chmod 600 /var/lib/postgresql/data/server.key
docker exec "$release_db" psql -X -v ON_ERROR_STOP=1 -U postgres -c "ALTER SYSTEM SET ssl = 'on'" > /dev/null
docker exec "$release_db" psql -X -v ON_ERROR_STOP=1 -U postgres -c 'SELECT pg_reload_conf()' > /dev/null
for _ in {1..15}; do
  if [[ "$(docker exec "$release_db" psql -XAt -U postgres -c 'SHOW ssl')" == on ]]; then break; fi
  sleep 1
done
[[ "$(docker exec "$release_db" psql -XAt -U postgres -c 'SHOW ssl')" == on ]]

docker exec -i "$release_db" psql -X -v ON_ERROR_STOP=1 -U postgres > /dev/null <<SQL
CREATE ROLE diksha_migrator LOGIN PASSWORD '$release_migrate_pw';
CREATE ROLE diksha_runtime LOGIN PASSWORD '$release_runtime_pw';
CREATE DATABASE diksha OWNER diksha_migrator;
SQL

release_migration_url="postgresql://diksha_migrator:$release_migrate_pw@db:5432/diksha"
release_runtime_url="postgresql://diksha_runtime:$release_runtime_pw@db:5432/diksha"
release_common=(--network "$release_id" -v "$release_tmp/ca.crt:/run/drill-ca.crt:ro" -e NODE_EXTRA_CA_CERTS=/run/drill-ca.crt)
docker run --rm "${release_common[@]}" -e DIRECT_DATABASE_URL="$release_migration_url" \
  "$release_image" node scripts/postgres-migrate.js
docker exec -i "$release_db" psql -X -v ON_ERROR_STOP=1 -U postgres -d diksha -v runtime_role=diksha_runtime \
  < "$release_root/server/scripts/runtime-grants.sql" > /dev/null
[[ "$(docker exec "$release_db" psql -XAt -U postgres -d diksha -c \
  "SELECT has_schema_privilege('diksha_runtime','public','CREATE') OR has_table_privilege('diksha_runtime','schema_migrations','INSERT') OR has_table_privilege('diksha_runtime','platform_events','UPDATE')")" == f ]]

docker run -d --name "$release_app" "${release_common[@]}" -e DATABASE_URL="$release_runtime_url" \
  -e JWT_SECRET="$release_jwt" -e CLIENT_URL=https://diksha.drill.test -e DIKSHA_WORKERS=false "$release_image" > /dev/null
for _ in {1..30}; do
  if docker exec "$release_app" node -e "fetch('http://127.0.0.1:5000/api/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then break; fi
  sleep 1
done
docker exec "$release_app" node scripts/smoke-release.js http://127.0.0.1:5000 diksha.drill.test

release_platform_pw="$(openssl rand -hex 20)"
printf '%s\n' "$release_platform_pw" | docker exec -i \
  -e DIKSHA_BOOTSTRAP_EMAIL=platform@diksha.drill.test -e DIKSHA_BOOTSTRAP_NAME='Release Drill Operator' \
  "$release_app" node scripts/bootstrap-platform.js
docker exec -e RELEASE_DRILL_PLATFORM_PASSWORD="$release_platform_pw" "$release_app" node -e "
  const assert = require('node:assert/strict');
  fetch('http://127.0.0.1:5000/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'platform@diksha.drill.test', password: process.env.RELEASE_DRILL_PLATFORM_PASSWORD })
  }).then(async (response) => {
    assert.equal(response.status, 200, 'Release platform login');
    const cookie = response.headers.get('set-cookie');
    for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax']) assert.ok(cookie.includes(flag), flag);
    assert.equal((await response.json()).data.user.role, 'super_admin');
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
"

docker exec "$release_db" psql -X -v ON_ERROR_STOP=1 -U postgres -d diksha \
  -c "INSERT INTO institutes (name,slug) VALUES ('Release restore fixture','release-restore-fixture')" > /dev/null
docker exec "$release_db" pg_dump -Fc --no-owner --no-acl -U postgres diksha > "$release_tmp/restore.dump"
docker exec "$release_db" createdb -U postgres diksha_restored
docker exec -i "$release_db" pg_restore --exit-on-error --no-owner --no-acl -U postgres -d diksha_restored < "$release_tmp/restore.dump"
[[ "$(docker exec "$release_db" psql -XAt -U postgres -d diksha_restored \
  -c "SELECT name FROM institutes WHERE slug = 'release-restore-fixture'")" == 'Release restore fixture' ]]
[[ "$(docker exec "$release_db" psql -XAt -U postgres -d diksha_restored \
  -c 'SELECT count(*) FROM schema_migrations')" == "$(find "$release_root/server/migrations/postgresql" -maxdepth 1 -name '*.sql' | wc -l | tr -d ' ')" ]]
echo 'Restore drill passed: PostgreSQL fixture and migration ledger recovered into an isolated database.'
docker stop --time 25 "$release_app" > /dev/null
