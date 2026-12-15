# Payment Engine — instructions for coding agents and future chats

These are the repository owner's standing project conventions. Apply them within the current user's authorization and available tool permissions.

## Recover context before changing code

1. Confirm the target is chmoreira12/payment-engine, not Portal do Colaborador or another project. Inspect the live repository, target branch, latest commits and any open work. The initial baseline is main; do not assume it remains the active branch.
2. Read this file, README.md, docs/continuity/current-state.md, docs/architecture/overview.md, docs/business-rules/payment-processing.md and docs/event-contracts/payment-events-v1.md. Read relevant ADRs, tests, source, build and deployment files as they appear.
3. Compare the handoff checkpoint against the actual current tree, commit history, CI results and, when relevant, open pull requests. The handoff is a guide, not a replacement for inspecting the repository. If it is stale, reconstruct the state from evidence and record the discrepancy. Do not redo completed work or overwrite concurrent changes.
4. Identify the next incomplete milestone, prerequisites, affected files and validation strategy. Briefly tell the owner where the project stands and what you will tackle. Continue the authorized scope without requiring the owner to repeat this context.
5. If permissions, branch protection or execution facilities are missing, report the precise limitation. Do not claim to have run builds, containers, tests, deployments or pushed commits that you have not actually verified.

## Project intent and boundaries

Build a small but technically substantial financial transaction processing platform for a Java backend portfolio. The business domain is simulated; the engineering must be real and demonstrable. It is not a clone of a specific bank, a real Pix integration or a production financial service. Use only fictional accounts and funds.

Prioritize an end-to-end payment flow, correctness, tests and recoverability before adding UI polish or operational complexity. Do not enlarge the business scope into a full digital bank. Keep two independently deployable services (payment-service and transaction-processor), a service-owned database for each, and an Angular operations console. Java 21, Spring Boot, Maven, PostgreSQL, Flyway, Kafka, Docker Compose, Kubernetes, GitHub Actions and Jenkins are planned; add observability, security and load tooling incrementally. Pin compatible versions when introduced and verify them against actual build results. Document significant changes to these choices as ADRs.

Preserve the monetary invariants and event contracts in the referenced domain documents. In particular, do not replace durable idempotency with an in-memory cache, use floating-point money, share service-owned tables, acknowledge messages before durable processing, or label a DLT event as proof of a failed financial posting. Do not claim end-to-end exactly-once delivery. All guarantees require evidence.

## Development and commit policy

- The owner wants actual code changes committed directly to the GitHub repository through authorized tooling, not merely suggested snippets. For every change, respect the current target branch and avoid conflicts. Use isolated branches when concurrent development or branch rules require them; never silently merge unrelated work.
- Use English identifiers, code comments, commit messages and repository documentation. Communicate with the owner in Brazilian Portuguese unless requested otherwise.
- Use Conventional Commits with meaningful scopes, e.g. feat(payment), feat(ledger), feat(outbox), feat(kafka), test(processor), ci(jenkins), docs(architecture), chore(build). Keep one coherent implementation concern per commit. Include its necessary tests/migrations/config when appropriate for an atomic change. Do not create arbitrary one-file commits solely to inflate history, nor one giant commit with unrelated domains.
- Keep commits buildable where practical; explicitly document an intentional intermediate state. Do not squash, amend, force-push or rewrite published history. Preserve the study trail.
- Prefer simple, readable, idiomatic Java and Angular, clear service boundaries, explicit validation and well-named tests. Apply SOLID pragmatically, not as a reason to overengineer.
- Never commit credentials, access tokens, personal information, production data, or secrets. Keep demo fault injection and load scenarios bounded and isolated; never expose arbitrary infrastructure controls to public users.
- Validate incrementally. Use Maven, integration tests, Docker Compose, CI logs and later Kubernetes/k6 as applicable and actually available. A successful commit is not proof of a successful build. Report failures, fixes and unexecuted checks separately.

## Handoff maintenance (mandatory)

Update docs/continuity/current-state.md at the end of each meaningful implementation batch and before ending or transferring a development session. Use a separate docs(handoff) commit when the update is not part of another coherent documentation change. Keep it concise and factual, replacing outdated state rather than accumulating an unbounded chat transcript.

Record the date, branch, latest implementation commit SHA (not the handoff commit's own SHA), completed work, files/modules touched, significant decisions or ADR links, actual checks and outcomes, pending work, known bugs/blockers and the next concrete action. Include any necessary run commands and configuration assumptions as they become available. Distinguish planned, implemented and verified features. Where a validation cannot be executed here, state exactly what remains for the owner or CI to run. Verify the handoff commit exists remotely. Keep README setup instructions aligned with the executable project.

On a future session, read the updated checkpoint and inspect everything committed after its referenced SHA. Do not depend on ChatGPT conversation memory or previous chat availability. If a new instruction conflicts with the existing documented scope, follow the user's current authorized direction and record the change rather than silently discarding earlier decisions.

## Delivery definition

A portfolio milestone is only verified when its stated acceptance criteria have been demonstrated with relevant tests or reproducible execution evidence. Use measured results rather than fictional metrics in the finished dashboard and documentation. Report implemented and unverified items honestly. The initial next step is to scaffold the two Java/Maven services; later handoff updates supersede that initial step.
