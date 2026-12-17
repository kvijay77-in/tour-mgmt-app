ENV ?= dev
export AWS_PROFILE

.PHONY: web-infra web-publish env-local eas-sync-dev

web-infra:
	bash tools/web.sh infra --env $(ENV)

web-publish:
	bash tools/web.sh publish --env $(ENV) $(if $(DRY_RUN),--dry-run,)

# Local Expo: write backend values for ENV (dev|test) into .env.local
env-local:
	node tools/backend-config.mjs dotenv --env $(ENV) --read-ssm

# EAS 'development' environment from the dev backend (dev builds are manual; CI never writes it)
eas-sync-dev:
	node tools/backend-config.mjs sync-eas --environment development --read-ssm $(if $(DRY_RUN),--dry-run,)
