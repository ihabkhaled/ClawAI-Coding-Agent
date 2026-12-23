# Platforms: observability, security and testing

> 36 ready-made connections to monitoring, incident, security and testing tools. You pick one, see the address or command, and sign in.

## Why

- **Business:** teams already pay for these tools. Connecting one should take a minute, not a search through vendor docs.
- **Product:** before, you had to find the server address or package yourself. Now it is in the list, with who publishes it and how you sign in.
- **Technical:** each platform is one row of data in `src/core/platforms/catalog/quality-platforms-*.ts`. There is no code per vendor.

## How it works

- Hosted servers from the vendor are preferred. Local ones carry an exact version.
- Where a vendor has regions, you type the server address for your region and only that vendor's own addresses are accepted.
- Prometheus is the only community server here, because the project has no server of its own.

## How it fails

- A typed address that does not match the vendor's pattern is refused before anything is connected.
- Local servers need `npx`, `uvx` or Docker on your computer.
- PagerDuty needs an OAuth app you register there first.
- For Elastic, paste the key as `ApiKey`, a space, then the key.

## Security

- Every row was checked against the vendor's own page or repository on 2026-12-23. `docsUrl` names that page.
- A token is sent over plain `http` only to this computer (Grafana). SonarQube Server requires `https`.
- HashiCorp Vault is left out: its own README says it may show secret values to the model.
- Okta asks only for permission to read users and groups. Chrome DevTools starts with Google usage statistics off.

## Not verified

- No sign-in was completed and no tool was called on any platform.

## Sign-in details fixed on 2026-12-23

- Elastic sends `Authorization: ApiKey <key>`: the row now carries the `ApiKey ` prefix (Elastic's API-key page).
- PagerDuty has no automatic client registration: the user registers an OAuth app and gives its client ID and secret.
