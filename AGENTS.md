# SAVORIS development rules

- Preserve uncommitted work in `savoris_be` and `savoris_fe`; never reset, clean, force-push or merge main implicitly.
- Keep Spring Boot 4/Java 17/PostgreSQL/Flyway and React/TypeScript/Vite unless an approved architecture decision says otherwise.
- Backend permission + resource scope is authoritative. Frontend guards only shape the interface.
- Never trust client branch/user/price/total fields. Resolve resource scope and calculate money in backend transactions.
- Never commit passwords, tokens, private keys or provider secrets. Local secrets belong under ignored `.local-run`; deployed secrets come from the environment/secret manager.
- All schema changes are additive Flyway migrations first. Never clean an application database. Test cleanup is allowed only in the dedicated `savoris_test` schema of a dedicated test database.
- Preserve transaction snapshots (item name/price/tax) and use BigDecimal/numeric for money.
- Sensitive actions require permission, data scope, audit and approval where policy applies. Do not permit self-approval when separation of duties is required.
- Do not create empty pages or mocked APIs to claim a module is complete. Mark gaps in `docs/upgrade/UPGRADE_PROGRESS.md`.
- Run relevant backend integration tests and frontend test/build after each group. Record blockers honestly; do not weaken tests to pass.
