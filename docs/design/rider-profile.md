# Rider profile rendering design

_Last updated: 2026-12-10_

`RiderProfileDefinitionsScreen.tsx` maintains definitions, with editing helpers in `src/utils/riderProfileDefinitions.ts` and `riderProfileDefinitionEditor.ts`. `RiderProfileRenderer.tsx` displays permitted attributes on a rider card and `RiderProfileAdminEditModal.tsx` edits attributes where authorized. `riderProfileConfigService.ts` and `riderProfileConfigApi.ts` obtain definitions from the backend; `riderProfileMasking.ts` and `riderProfilePermissions.ts` control presentation of restricted values.

Definitions describe how data is displayed and validated, not permission to see all rider data. Check both tour/role access and attribute-level visibility before presenting or editing a field. See [user management requirements](../requirements/user-management.md) and backend [RBAC](https://github.com/kvijay77-in/tour-data-api/blob/main/docs/design/rbac.md).

## Personal codes screen

`screens/admin/PersonalCodesScreen.tsx` (route `PersonalCodes`, `MANAGE_PERSONAL_CODES`, checked by the route registration and the screen) is separate from the configurable profile form. It searches `GET /v1/admin/riders/profiles` through `adminProfilesApi` with a "missing code only" and a current-tour filter, paging with `nextToken`. Wide screens edit inline in a table; narrow screens use a list with an edit modal. `utils/personalCode.ts` normalises to capitals and takes the length hint from the enabled `ID_CODE_FORMAT`. Backend errors (duplicate code, changed profile) show on the row. After a save it calls `refreshRiderNames()` of `NameDirectoryContext`, which reloads the QR personal-code mapping. The Applicants screen opens it filtered to the tour.
