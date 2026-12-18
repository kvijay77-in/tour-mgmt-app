ENV ?= dev
export AWS_PROFILE

.PHONY: web-infra web-publish web-info env-local eas-sync-dev eas-google-services

web-infra:
	bash tools/web.sh infra --env $(ENV)

web-info:
	bash tools/web.sh info --env $(ENV)

web-publish:
	bash tools/web.sh publish --env $(ENV) $(if $(DRY_RUN),--dry-run,)

# Local Expo: write backend values for ENV (dev|test) into .env.local
env-local:
	node tools/backend-config.mjs dotenv --env $(ENV) --read-ssm

# EAS 'development' environment from the dev backend (dev builds are manual; CI never writes it)
eas-sync-dev:
	node tools/backend-config.mjs sync-eas --environment development --read-ssm $(if $(DRY_RUN),--dry-run,)

# Upload a google-services.json as the sensitive EAS file variable GOOGLE_SERVICES_JSON
# usage: make eas-google-services EAS_ENV=development|preview|production [FILE=path/to/file.json] [DRY_RUN=1]
eas-google-services:
	node tools/backend-config.mjs google-services --environment $(EAS_ENV) $(if $(FILE),--file $(FILE),) $(if $(DRY_RUN),--dry-run,)
