<!-- powerhouse:begin — ph rewrites this block. Write project notes below the end marker. -->

# Powerhouse project

Before you write or change code, read the Powerhouse docs installed with this project, and follow them where other code or guidance in this repo differs. Start with `node_modules/@powerhousedao/ph-cli/dist/docs/README.md`, then read the pages it lists for your task.

Read that path directly with your file tool; searches skip `node_modules`. If the file isn't there, read the same path from the workspace root, or install dependencies.

<!-- powerhouse:end -->

## Project notes

- The project uses Bun: `bun install`, `bun run <script>`, `bunx <bin>`. The lockfile is `bun.lock`, and the Dockerfile and the CI workflow install with Bun too.
- The `Invoice` document model (`powerhouse/invoice`) is code-first and has two versions. Version 2 is the latest: `document-models/invoice/v2/definition.ts` declares the state and the operation inputs, and `v2/modules/<module>.ts` holds each module's operations, errors and reducers. Change the model there. Leave `v1/` as it is: existing documents stay at version 1 and replay through it until they are upgraded (`upgrades/v2.ts`). There is no `invoice.json` any more, and Vetra does not regenerate the model; `backup-documents/Invoice.phd` predates the conversion and is not its source.
- Line-item prices are the reducer's job. In version 2 a caller sends the quantity, the tax rate and one price, and `v2/pricing.ts` derives the other prices and the invoice totals; several prices are accepted only when they agree. The editor previews with the same functions and sends only what the user typed. A version 1 document still gets all four prices from the editor, because its reducer checks prices but doesn't derive them. Keep price arithmetic out of the editor.
- Attachment fields use the catalog scalar `ph.AttachmentRef()`. Don't declare a model type or scalar named `AttachmentRef`: Switchboard authorizes a download only through an `AttachmentRef` input field.
- `SetBaseInvoiceInput.baseInvoice` and `SetTimeTrackingReportInput.timeTrackingReport` must stay optional. The editor clears an attachment by dispatching `null` (PDF-review reject, upload-failure rollback).
- The postal-address type is `InvoiceAddress` in GraphQL, because `Address` is a catalog scalar. Its TypeScript name is still `Address`.
- Invoice content is editable only in `DRAFT` and `REJECTED`; status transitions, payments and accounting tags are not gated. The reducers enforce it with their `…NotEditableError`, `…NotAddableError`, `…NotDeletableError` and `ReceiptNotRemovableError` errors, and `editors/invoice-editor/utils/invoicePermissions.ts` mirrors it in the UI.
- The hand-written reducer tests live in `document-models/invoice/v<N>/tests/reducers/`. `vitest.config.ts` runs those and `document-model.test.ts` only, and holds reducer coverage at 95% or more (`npm run test:coverage`).
