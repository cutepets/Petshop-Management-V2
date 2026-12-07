#!/usr/bin/env bash
set -euo pipefail

# ═══════════════════════════════════════════════════════════════
# Petshop Management — Production Deploy Script
# ═══════════════════════════════════════════════════════════════
# Usage: ./deploy.sh [branch]
# Default branch: main
# ═══════════════════════════════════════════════════════════════

PROJECT_DIR="${PROJECT_DIR:-/root/petshop}"
APP_DIR="${APP_DIR:-$PROJECT_DIR/Petshop_Management_V2}"
COMPOSE_FILE="${COMPOSE_FILE:-$PROJECT_DIR/docker-compose.prod.yml}"
BRANCH="${1:-main}"
export BUILD_DATE="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
export BUILD_CONTEXT="$APP_DIR"

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

log()  { echo -e "${GREEN}✅ $1${NC}"; }
warn() { echo -e "${YELLOW}⚠️  $1${NC}"; }
fail() { echo -e "${RED}❌ $1${NC}"; exit 1; }

echo '═══════════════════════════════════════════'
echo '🐾 Petshop — Production Deploy'
echo "   Branch: $BRANCH"
echo '═══════════════════════════════════════════'

# Step 1: Sync latest code
echo ''
echo '🔄 Step 1/6: Syncing latest code...'
cd "$APP_DIR" || fail "Missing app directory: $APP_DIR"
git fetch origin || fail 'Git fetch failed'
git checkout "$BRANCH" || fail "Git checkout failed for branch: $BRANCH"
git pull origin "$BRANCH" || fail 'Git pull failed'
VERSION=$(node -p "require('./package.json').version" 2>/dev/null || echo 'unknown')
COMMIT=$(git rev-parse --short HEAD 2>/dev/null || echo 'unknown')
export BUILD_NUMBER="$(git rev-list --count HEAD 2>/dev/null || date -u '+%Y%m%d%H%M%S')"
export GIT_SHA="$COMMIT"
log "Code updated: v$VERSION ($COMMIT) from branch: $BRANCH"
log "Build date: $BUILD_DATE"
log "Build number: $BUILD_NUMBER"

# Step 2: Build Docker images
echo ''
echo '🔨 Step 2/6: Building Docker images (3-5 minutes)...'
cd "$PROJECT_DIR"
docker compose -f "$COMPOSE_FILE" build api worker web || fail 'Docker build failed'
log 'Images built successfully'

# Step 3: Recreate containers
echo ''
echo '🚀 Step 3/6: Recreating containers...'
docker compose -f "$COMPOSE_FILE" up -d --force-recreate api worker web || fail 'Container recreate failed'
log 'Containers recreated'

if docker compose -f "$COMPOSE_FILE" exec -T web sh -lc "grep -R 'localhost:3001' /app/apps/web/.next/static >/dev/null 2>&1"; then
  fail 'Web bundle still contains localhost:3001. Check production NEXT_PUBLIC_API_URL build args.'
fi
log 'Web bundle API URL check passed'

# Step 4: Wait for startup
echo ''
echo '⏳ Step 4/6: Waiting for services to start (10s)...'
sleep 10

# Step 5: Run migrations
echo ''
echo '🗃️ Step 5/6: Running database migrations...'
docker compose -f "$COMPOSE_FILE" exec -T api \
  /app/packages/database/node_modules/.bin/prisma migrate deploy \
  --schema=/app/packages/database/prisma/schema.prisma || fail 'Database migrations failed'
log 'Migrations applied'

# Step 6: Health check
echo ''
echo '🏥 Step 6/6: Health check...'
API_HEALTH=$(curl -sf http://127.0.0.1:3003/api/health 2>/dev/null || echo 'FAIL')
WORKER_READY=$(docker compose -f "$COMPOSE_FILE" exec -T worker wget -q -O - http://127.0.0.1:3002/ready 2>/dev/null || echo 'FAIL')
WEB_STATUS=$(curl -so /dev/null -w '%{http_code}' http://127.0.0.1:3002/ 2>/dev/null || echo '000')

if echo "$API_HEALTH" | grep -q 'healthy'; then
  log "API: healthy"
else
  fail "API health check failed: $API_HEALTH"
fi

if echo "$WORKER_READY" | grep -q 'ready'; then
  log "Worker: ready"
else
  fail "Worker readiness check failed: $WORKER_READY"
fi

if [ "$WEB_STATUS" = '307' ] || [ "$WEB_STATUS" = '200' ]; then
  log "Web: responding (HTTP $WEB_STATUS)"
else
  fail "Web health check failed: HTTP $WEB_STATUS"
fi

echo ''
echo '═══════════════════════════════════════════'
echo "📦 Version: v$VERSION"
echo "🔖 Commit:  $COMMIT"
echo "🌿 Branch:  $BRANCH"
echo "📅 Date:    $(date '+%Y-%m-%d %H:%M:%S')"
echo '───────────────────────────────────────────'
docker ps --filter name=petshop --format 'table {{.Names}}\t{{.Status}}'
echo '═══════════════════════════════════════════'
echo '🎉 Deploy complete!'
echo '═══════════════════════════════════════════'
