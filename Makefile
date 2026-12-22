# Developer shortcuts. Run `make` for the list. Guide: docs/guides/development.md

ENV      ?= dev
EAS_ENV  ?= development
PLATFORM ?= android
EAS      ?= npx --yes eas-cli@latest

# An empty AWS_PROFILE makes the AWS CLI fail, so pass it on only when it has a value.
ifneq ($(strip $(AWS_PROFILE)),)
export AWS_PROFILE
else
unexport AWS_PROFILE
endif

BACKEND_CONFIG := node tools/backend-config.mjs
DRY := $(if $(DRY_RUN),--dry-run,)

.DEFAULT_GOAL := help
.PHONY: help install lint lint-fix typecheck test check start android prebuild-android \
	env-local eas-sync eas-sync-dev eas-google-services build-dev build-dev-store build-local-apk \
	web-infra web-info web-publish

help: ## Show this list
	@awk -F ':.*## ' '/^[a-z-]+:.*## / {printf "  %-21s %s\n", $$1, $$2}' $(firstword $(MAKEFILE_LIST))

# ---- Code checks ----

install: ## Install dependencies (npm ci)
	npm ci

lint: ## Run ESLint
	npm run lint

lint-fix: ## Run ESLint and fix what it can
	npm run lint:fix

typecheck: ## Run the TypeScript checks
	npm run typecheck

test: ## Run the unit tests
	npm test

check: lint typecheck test ## Run lint, typecheck and tests

# ---- Run locally (dev identity unless APP_VARIANT is set) ----

start: ## Start Expo with a clean cache [BANNER=off hides the DEV/TEST strip]
	-adb shell am force-stop com.tourmgmt.app.dev
	$(if $(BANNER),EXPO_PUBLIC_ENV_BANNER=$(BANNER) )npx expo start --clear --localhost --dev-client

android: ## Build the native Android app without starting the bundler
	npx expo run:android --no-bundler

prebuild-android: ## Recreate android/ (after changing APP_VARIANT or native config)
	$(if $(wildcard google-services.json),GOOGLE_SERVICES_JSON=$${GOOGLE_SERVICES_JSON:-./google-services.json} )npx expo prebuild --clean -p android

# ---- Backend values (tools/backend-config.mjs; reads SSM with AWS_PROFILE) ----

env-local: ## Write backend values into .env.local [ENV=dev|test]
	$(BACKEND_CONFIG) dotenv --env $(ENV) --read-ssm

eas-sync: ## Sync an EAS environment from SSM [EAS_ENV=development|preview|production DRY_RUN=1]
	$(BACKEND_CONFIG) sync-eas --environment $(EAS_ENV) --read-ssm $(DRY)

eas-sync-dev: ## Sync the EAS development environment from the dev backend [DRY_RUN=1]
	$(BACKEND_CONFIG) sync-eas --environment development --read-ssm $(DRY)

eas-google-services: ## Upload google-services.json to EAS [EAS_ENV=... FILE=path DRY_RUN=1]
	$(BACKEND_CONFIG) google-services --environment $(EAS_ENV) $(if $(FILE),--file "$(FILE)",) $(DRY)

# ---- Dev builds (com.tourmgmt.app.dev; Test and Production are built by GitHub Actions) ----

build-dev: ## Dev build on EAS, installable APK on Android [PLATFORM=android|ios|all]
	$(EAS) build --profile development --platform $(PLATFORM)

build-dev-store: ## Dev store build on EAS [PLATFORM=android|ios|all SUBMIT=1 also submits it]
	$(EAS) build --profile development-store --platform $(PLATFORM) $(if $(SUBMIT),--auto-submit,)

build-local-apk: ## Standalone dev APK compiled on this machine (needs Android SDK and JDK)
	$(EAS) build --profile localpreview --platform android --local

# ---- Web hosting (tools/web.sh; needs AWS_PROFILE and ENV=dev|test|prod) ----

web-infra: ## Deploy the web hosting stack [ENV=dev|test|prod AWS_PROFILE=...]
	bash tools/web.sh infra --env $(ENV)

web-info: ## List what exists for the web hosting [ENV=dev|test|prod AWS_PROFILE=...]
	bash tools/web.sh info --env $(ENV)

web-publish: ## Build and publish the web app [ENV=dev|test|prod AWS_PROFILE=... DRY_RUN=1]
	bash tools/web.sh publish --env $(ENV) $(DRY)
