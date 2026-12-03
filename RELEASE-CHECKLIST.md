# Release checklist

## Local MVP release

- [x] Clean backend test suite.
- [x] Frontend lint and production build.
- [x] Document install, configuration, limitations, and demo data.
- [x] Add CI workflow for the backend and frontend checks.
- [ ] Confirm the CI workflow passes on the target GitHub branch.
- [ ] Follow the README on a clean machine and complete the first-admin flow.
- [ ] With Ollama running, demo document upload/citations and spreadsheet SQL using `demo/sample_sales.csv`.
- [ ] Review the generated SQL and confirm the demo answers match the data.
- [ ] Pick the release tag and publish the `0.5.1` changelog entry.

## Before production or sensitive shared data

- [ ] Complete an independent security review and address findings.
- [ ] Configure HTTPS, trusted proxy/host handling, allowed origins, and secure cookies for the target deployment.
- [ ] Define backups, restore drills, monitoring, rate limits, dependency update policy, and incident response.
- [ ] Test deployment upgrades and recovery on a clean environment.
- [ ] Measure retrieval and answer quality with a fixed evaluation set.
- [ ] Run authorization, prompt injection, SQL safety, upload abuse, and concurrency checks against the deployment.

Silvera remains a local-development MVP until the production checklist is completed for a specific environment.
