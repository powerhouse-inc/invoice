# @powerhousedao/invoice

A Powerhouse package for invoices: the `powerhouse/invoice` document model, its editor (`editors/invoice-editor`), and the `invoice-addon` subgraph that proposes Safe payments, creates Request Finance payments and extracts invoice data from uploaded PDFs.

## Docs

The Powerhouse docs that match this project's version are installed with it. Start with `node_modules/@powerhousedao/ph-cli/dist/docs/README.md`. `AGENTS.md` points coding agents at the same docs.

## Run the project

The project uses [Bun](https://bun.sh) to install and run scripts:

```bash
bun install
bun run vetra
```

This runs `ph run vetra`: Vetra Studio and a Switchboard. The applications this project can run are its hosts, defined under `hosts/` and started with `ph run <host>` (for example `ph run vetra` or `ph run switchboard`). See `hosts/README.md`.

## Add a module

`ph generate` writes a module's files once. After that, they are yours.

| Module                          | Command                                                   |
| ------------------------------- | --------------------------------------------------------- |
| Document model, with its editor | `ph generate document-model --name <name>`                |
| Editor                          | `ph generate editor --name <name> --document-type <type>` |
| Drive app                       | `ph generate app --name <name>`                           |
| Processor                       | `ph generate processor --name <name>`                     |
| Subgraph                        | `ph generate subgraph --name <name>`                      |

Without a global install of `ph`, run the project's copy through your package manager, such as `bunx ph-cli`.

A document model with a `<name>.json` file or a `gen/` folder, and a subgraph class that extends `BaseSubgraph` but not `Subgraph`, are legacy code. 6.4 removes support for them. See `13-legacy-and-migration/01-legacy-code.md` in the docs.

## Scripts

- `vetra`: runs the `vetra` host (`ph run vetra`): Vetra Studio and a Switchboard.
- `connect`: runs the `connect` host (`ph run connect`).
- `reactor`: runs the `switchboard` host (`ph run switchboard`).
- `build`: builds the package with `ph build`.
- `generate`: runs `ph generate`.
- `test`, `test:watch`: run the tests with Vitest.
- `test:coverage`: runs the tests and fails when reducer coverage is below 95%.
- `tsc`, `tsc:watch`: type-check the project.
- `lint`, `lint:fix`: check the code with oxlint, with type information. `lint:fix` fixes what it can.
- `format`, `format:check`: format the code with oxfmt, or report files that need it.
- `mcp`: runs the `reactor-mcp` server for coding agents. Its first tool call starts Vetra when it isn't running.

## Check your work

After a change, run these from the project root:

```bash
bun run tsc
bun run lint:fix
bun run test
```

After a change to a document model, also run `bun run test:coverage` and `ph model check`. See `01-get-started/07-check-your-work.md` in the docs.

## Build and publish

See `01-get-started/08-build-and-publish.md` in the docs. The package is published to the Powerhouse registry set in `powerhouse.config.json` (`https://registry.vetra.io`, also `ph publish`'s default):

```bash
ph login                       # once: your Renown identity
ph registry-login              # a registry token in ~/.npmrc
ph build --release             # builds, checks, writes the release approval
ph publish --require-approval  # publishes under the `latest` tag
```

A Switchboard installs it from that registry. The `invoice-addon` subgraph reads the configuration listed under `config` in `powerhouse.manifest.json`: the Request Finance account, the Safe addresses, and the keys for Safe, Alchemy and Claude. Without them the subgraph loads, but the mutations that need them return an error.

The subgraph checks who calls it, with the sign-in the editor sends along:

- **Payments** (Safe and Request Finance): the admins of the Switchboard (`ADMINS`) and the addresses in `INVOICE_PAYERS`, separated by commas. Write access to an invoice isn't enough, because anyone who signs in may create documents.
- **PDF import**: anyone who may create documents on the Switchboard.

A Switchboard without sign-in (`AUTH_ENABLED` off) can't tell callers apart and lets them all through. Don't give it the payment keys if others can reach it.
