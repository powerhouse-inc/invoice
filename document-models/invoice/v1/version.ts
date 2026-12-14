/**
 * Version 1 of the Invoice model. To add version 2, copy this
 * directory to `v2`, set `version: 2` in its `definition.ts`, and list the
 * new version in `../family.ts` and in `../upgrades/index.ts`.
 */
import { invoiceModel } from "./definition.js";
import { invoiceGeneral } from "./modules/general.js";
import { invoiceParties } from "./modules/parties.js";
import { invoiceItems } from "./modules/items.js";
import { invoiceTransitions } from "./modules/transitions.js";
import { invoiceAttachments } from "./modules/attachments.js";

export const invoiceV1 = invoiceModel.version({
  modules: [
    invoiceGeneral,
    invoiceParties,
    invoiceItems,
    invoiceTransitions,
    invoiceAttachments,
  ],
});
