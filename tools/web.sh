#!/usr/bin/env bash
# Web hosting infra deploy, publish and info. Usage: tools/web.sh infra|publish|info --env dev|test|prod [--dry-run] [--skip-checks]
# info is read-only: it prints one table (name, type, ARN) of the stack resources and the shared GitHub OIDC providers.
set -euo pipefail

CMD="${1:-}"; shift || true
ENV_NAME=""; DRY_RUN=false; SKIP_CHECKS=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --env) ENV_NAME="${2:-}"; shift 2 ;;
    --dry-run) DRY_RUN=true; shift ;;
    --skip-checks) SKIP_CHECKS=true; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ "$CMD" == "infra" || "$CMD" == "publish" || "$CMD" == "info" ]] || { echo "Usage: $0 infra|publish|info --env dev|test|prod [--dry-run] [--skip-checks]" >&2; exit 2; }
[[ "$ENV_NAME" == "dev" || "$ENV_NAME" == "test" || "$ENV_NAME" == "prod" ]] || { echo "--env must be dev, test or prod" >&2; exit 2; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
IN_CI="${GITHUB_ACTIONS:-false}"

# Allow-listed keys only; the env file is parsed, never sourced.
INFRA_KEYS=(WEB_AWS_ACCOUNT_ID WEB_AWS_REGION WEB_STACK_NAME WEB_OWNER WEB_CSP WEB_CSP_MODE WEB_GITHUB_OIDC_PROVIDER_ARN WEB_GITHUB_OIDC_SUBJECT)
BUILD_KEYS=(APP_VARIANT EXPO_PUBLIC_ENVIRONMENT EXPO_PUBLIC_LOG_LEVEL EXPO_PUBLIC_AWS_REGION EXPO_PUBLIC_AWS_USER_POOL_ID EXPO_PUBLIC_AWS_USER_POOL_WEB_CLIENT_ID EXPO_PUBLIC_AWS_IDENTITY_POOL_ID EXPO_PUBLIC_TOUR_DATA_API_BASE_URL EXPO_PUBLIC_PAYMENTS_API_BASE_URL EXPO_PUBLIC_USE_MOCK_DATA EXPO_PUBLIC_QR_DEV_FORMAT)
# Backend values: CI passes them in the environment; local publishes read them from SSM (never from the file).
BACKEND_KEYS=(EXPO_PUBLIC_AWS_REGION EXPO_PUBLIC_AWS_USER_POOL_ID EXPO_PUBLIC_AWS_USER_POOL_WEB_CLIENT_ID EXPO_PUBLIC_AWS_IDENTITY_POOL_ID EXPO_PUBLIC_TOUR_DATA_API_BASE_URL EXPO_PUBLIC_PAYMENTS_API_BASE_URL)
ALLOWED=("${INFRA_KEYS[@]}" "${BUILD_KEYS[@]}" CONFIG_AWS_REGION)

declare -A CFG
ENV_FILE=".env.web.${ENV_NAME}.local"
if [[ -f "$ENV_FILE" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^[[:space:]]*(#|$) ]] && continue
    [[ "$line" =~ ^([A-Z0-9_]+)=(.*)$ ]] || { echo "Invalid line in $ENV_FILE (expected KEY=VALUE)" >&2; exit 1; }
    key="${BASH_REMATCH[1]}"; val="${BASH_REMATCH[2]}"
    if [[ "$val" =~ ^\"(.*)\"$ || "$val" =~ ^\'(.*)\'$ ]]; then val="${BASH_REMATCH[1]}"; fi
    for k in "${ALLOWED[@]}"; do [[ "$k" == "$key" ]] && CFG[$key]="$val"; done
  done < "$ENV_FILE"
else
  for k in "${ALLOWED[@]}"; do [[ -n "${!k+x}" ]] && CFG[$k]="${!k}"; done
fi
cfg() { echo "${CFG[$1]:-${2:-}}"; }

case "$ENV_NAME" in dev) DEFAULT_VARIANT=dev ;; test) DEFAULT_VARIANT=test ;; prod) DEFAULT_VARIANT=production ;; esac
REGION="$(cfg WEB_AWS_REGION ap-south-1)"
STACK="$(cfg WEB_STACK_NAME "tour-mgmt-web-${ENV_NAME}")"
EXPECTED_ACCOUNT="$(cfg WEB_AWS_ACCOUNT_ID)"
[[ -n "$EXPECTED_ACCOUNT" ]] || { echo "WEB_AWS_ACCOUNT_ID is required" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing required tool: $1" >&2; exit 1; }; }
need aws; need node; need npm
[[ "$(aws --version 2>&1)" == aws-cli/2* ]] || { echo "AWS CLI v2 is required" >&2; exit 1; }
[[ "$CMD" == "infra" ]] && need sam
if [[ "$IN_CI" != "true" && -z "${AWS_PROFILE:-}" ]]; then echo "AWS_PROFILE must be set" >&2; exit 1; fi
export AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION"

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
[[ "$ACCOUNT" == "$EXPECTED_ACCOUNT" ]] || { echo "Wrong AWS account: got $ACCOUNT, expected $EXPECTED_ACCOUNT" >&2; exit 1; }

if [[ "$CMD" == "info" ]]; then
  # Read-only. One table: name, type, ARN. Stack resources first, then shared resources the stack uses but does not own.
  arn_of() { # type physical-id -> ARN (or "-" when the type has none)
    case "$1" in
      AWS::S3::Bucket) echo "arn:aws:s3:::$2" ;;
      AWS::CloudFront::Distribution) echo "arn:aws:cloudfront::${ACCOUNT}:distribution/$2" ;;
      AWS::CloudFront::OriginAccessControl) echo "arn:aws:cloudfront::${ACCOUNT}:origin-access-control/$2" ;;
      AWS::CloudFront::CachePolicy) echo "arn:aws:cloudfront::${ACCOUNT}:cache-policy/$2" ;;
      AWS::CloudFront::ResponseHeadersPolicy) echo "arn:aws:cloudfront::${ACCOUNT}:response-headers-policy/$2" ;;
      AWS::IAM::Role) echo "arn:aws:iam::${ACCOUNT}:role/$2" ;;
      *) echo "-" ;;
    esac
  }
  echo "env=${ENV_NAME} account=${ACCOUNT} region=${REGION} stack=${STACK}"
  ROWS="$(mktemp)"; trap 'rm -f "$ROWS"' EXIT
  printf 'NAME\tTYPE\tARN\n' > "$ROWS"

  if RES="$(aws cloudformation describe-stack-resources --stack-name "$STACK" \
      --query 'StackResources[].[LogicalResourceId,ResourceType,PhysicalResourceId]' --output text 2>&1)"; then
    while IFS=$'\t' read -r lid typ pid; do
      [[ -n "$lid" ]] && printf '%s\t%s\t%s\n' "$lid" "$typ" "$(arn_of "$typ" "$pid")" >> "$ROWS"
    done <<<"$RES"
    SITE_URL="$(aws cloudformation describe-stacks --stack-name "$STACK" \
      --query "Stacks[0].Outputs[?OutputKey=='SiteUrl'].OutputValue | [0]" --output text 2>/dev/null || true)"
    OIDC_ARN="$(aws cloudformation describe-stacks --stack-name "$STACK" \
      --query "Stacks[0].Parameters[?ParameterKey=='GitHubOidcProviderArn'].ParameterValue | [0]" --output text 2>/dev/null || true)"
  else
    echo "Stack $STACK not readable in $REGION (not deployed, wrong name or region, or no cloudformation access): ${RES}" >&2
    SITE_URL=""; OIDC_ARN=""
  fi

  # Shared, account-level resources: not owned by this stack, so list them from IAM and mark the one the stack trusts.
  if PROVIDERS="$(aws iam list-open-id-connect-providers --query 'OpenIDConnectProviderList[].Arn' --output text 2>&1)"; then
    for arn in $PROVIDERS; do
      mark=""; [[ "$arn" == "$OIDC_ARN" ]] && mark=" (used by this stack)"
      printf '%s\t%s\t%s\n' "${arn##*/}${mark}" "AWS::IAM::OIDCProvider (shared)" "$arn" >> "$ROWS"
    done
    if [[ -n "$OIDC_ARN" && "$OIDC_ARN" != "None" && " $PROVIDERS " != *" $OIDC_ARN "* ]]; then
      printf '%s\t%s\t%s\n' "MISSING (stack parameter)" "AWS::IAM::OIDCProvider (shared)" "$OIDC_ARN" >> "$ROWS"
    fi
  else
    echo "OIDC providers not readable (needs iam:ListOpenIDConnectProviders): ${PROVIDERS}" >&2
  fi

  column -t -s $'\t' "$ROWS"
  [[ -n "${SITE_URL:-}" && "$SITE_URL" != "None" ]] && echo && echo "SiteUrl: $SITE_URL"
  exit 0
fi

if [[ "$CMD" == "infra" ]]; then
  [[ "$IN_CI" != "true" ]] || { echo "infra is not allowed in CI" >&2; exit 1; }
  CSP_MODE="$(cfg WEB_CSP_MODE REPORT_ONLY)"
  sam deploy --config-env "$ENV_NAME" --stack-name "$STACK" --parameter-overrides \
    "Environment=\"${ENV_NAME}\"" \
    "Owner=\"$(cfg WEB_OWNER)\"" \
    "ContentSecurityPolicy=\"$(cfg WEB_CSP)\"" \
    "CspMode=\"${CSP_MODE}\"" \
    "GitHubOidcProviderArn=\"$(cfg WEB_GITHUB_OIDC_PROVIDER_ARN)\"" \
    "GitHubOidcSubject=\"$(cfg WEB_GITHUB_OIDC_SUBJECT)\""
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output text
  exit 0
fi

# ---- publish ----
SHA="$(git rev-parse HEAD)"
if [[ "$IN_CI" == "true" ]]; then
  # CI: test publishes only from develop, prod only from main; dev is never published from CI.
  case "$ENV_NAME" in
    dev)  echo "dev is published manually only, not from CI" >&2; exit 1 ;;
    test) REQUIRED_REF=refs/heads/develop ;;
    prod) REQUIRED_REF=refs/heads/main ;;
  esac
  [[ "${GITHUB_REF:-}" == "$REQUIRED_REF" ]] || { echo "CI publish to $ENV_NAME requires $REQUIRED_REF (got ${GITHUB_REF:-none})" >&2; exit 1; }
elif [[ "$ENV_NAME" == "prod" ]]; then
  [[ -z "$(git status --porcelain)" ]] || { echo "Prod publish requires a clean worktree" >&2; exit 1; }
  git fetch origin main
  git merge-base --is-ancestor HEAD origin/main || { echo "HEAD must be an ancestor of origin/main" >&2; exit 1; }
fi

if [[ "$IN_CI" != "true" ]]; then
  # Local: read the backend values from the tour-data-api SSM handover, as the workflow does.
  for k in "${BACKEND_KEYS[@]}"; do
    if [[ -n "${CFG[$k]:-}" ]]; then echo "Ignoring $k from $ENV_FILE; backend values come from SSM" >&2; fi
    unset "CFG[$k]"
  done
  SSM_PATH="/tour-data-api/${ENV_NAME}/mgmt"
  PARAMS="$(aws ssm get-parameters-by-path --path "$SSM_PATH" --region "$(cfg CONFIG_AWS_REGION ap-south-1)" \
    --query 'Parameters[].[Name,Value]' --output json)"
  case "$ENV_NAME" in dev) PARAMS_VAR=DEV_PARAMS ;; test) PARAMS_VAR=TEST_PARAMS ;; prod) PARAMS_VAR=PROD_PARAMS ;; esac
  BACKEND_ENV="$(env "$PARAMS_VAR=$PARAMS" node tools/backend-config.mjs web-env --env "$ENV_NAME")"
  while IFS= read -r line; do
    if [[ "$line" =~ ^(EXPO_PUBLIC_[A-Z0-9_]+)=(.*)$ ]]; then CFG[${BASH_REMATCH[1]}]="${BASH_REMATCH[2]}"; fi
  done <<<"$BACKEND_ENV"
  echo "Backend values read from $SSM_PATH"
fi

out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" --output text; }
BUCKET="$(out BucketName)"; DIST_ID="$(out DistributionId)"; SITE_URL="$(out SiteUrl)"
for v in "$BUCKET" "$DIST_ID" "$SITE_URL"; do
  [[ -n "$v" && "$v" != "None" ]] || { echo "Missing stack outputs (BucketName, DistributionId, SiteUrl) on $STACK" >&2; exit 1; }
done

npm ci
if $SKIP_CHECKS; then
  echo "Skipping lint, typecheck and tests (--skip-checks)"
else
  npm run lint
  npm run typecheck
  npm test
fi

OUT_DIR="dist/web-${ENV_NAME}"
rm -rf "$OUT_DIR"
BUILD_ENV=("PATH=$PATH" "HOME=$HOME" "EXPO_NO_DOTENV=1" "CI=1" "APP_VARIANT=$(cfg APP_VARIANT "$DEFAULT_VARIANT")" "EXPO_PUBLIC_ENVIRONMENT=$(cfg EXPO_PUBLIC_ENVIRONMENT "$ENV_NAME")" "EXPO_PUBLIC_USE_MOCK_DATA=false" "EXPO_PUBLIC_QR_DEV_FORMAT=false")
for k in "${BUILD_KEYS[@]}"; do
  case "$k" in APP_VARIANT|EXPO_PUBLIC_ENVIRONMENT|EXPO_PUBLIC_USE_MOCK_DATA|EXPO_PUBLIC_QR_DEV_FORMAT) continue ;; esac
  [[ -n "$(cfg "$k")" ]] && BUILD_ENV+=("$k=$(cfg "$k")")
done
for v in TMPDIR XDG_CACHE_HOME npm_config_cache; do [[ -n "${!v:-}" ]] && BUILD_ENV+=("$v=${!v}"); done
env -i "${BUILD_ENV[@]}" npx expo export --clear --platform web --output-dir "$OUT_DIR"

[[ "$(find "$OUT_DIR" -maxdepth 1 -name index.html | wc -l)" -eq 1 ]] || { echo "Export must contain exactly one root index.html" >&2; exit 1; }
[[ -z "$(find "$OUT_DIR" -name '*.map' -print -quit)" ]] || { echo "Export contains source maps" >&2; exit 1; }

DRY=(); $DRY_RUN && DRY=(--dryrun)
S3="s3://${BUCKET}"
# Content-hashed output lives under _expo/static and assets.
aws s3 sync "$OUT_DIR/_expo/static" "$S3/_expo/static" "${DRY[@]}" --cache-control "public, max-age=31536000, immutable"
aws s3 sync "$OUT_DIR/assets" "$S3/assets" "${DRY[@]}" --cache-control "public, max-age=31536000, immutable"
aws s3 sync "$OUT_DIR" "$S3" "${DRY[@]}" --exclude "_expo/static/*" --exclude "assets/*" --exclude "index.html" --cache-control "no-cache"
if $DRY_RUN; then
  echo "Dry run: skipping index.html upload and invalidation"
else
  aws s3 cp "$OUT_DIR/index.html" "$S3/index.html" --cache-control "no-cache" --content-type "text/html" --metadata "source-sha=${SHA}"
  aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null
  ok=false
  for _ in $(seq 1 24); do
    hdrs="$(curl -sI "${SITE_URL}/" || true)"
    if grep -qE '^HTTP/[0-9.]+ 200' <<<"$hdrs" && grep -qi "^x-amz-meta-source-sha: ${SHA}" <<<"$hdrs"; then ok=true; break; fi
    sleep 5
  done
  $ok || { echo "Smoke check failed: ${SITE_URL}/ did not serve sha ${SHA} within ~2 min" >&2; exit 1; }
fi
echo "env=${ENV_NAME} account=${ACCOUNT} site=${SITE_URL} sha=${SHA}"
