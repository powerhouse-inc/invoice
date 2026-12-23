/**
 * Finds the Switchboard this app talks to. Connect knows it, on any domain;
 * the page's own address is only the fallback.
 */
import {
  ambientRenownTokenProvider,
  getPHStore,
  resolveSwitchboard,
} from "@powerhousedao/reactor-browser";

/**
 * Rewrites a Connect hostname to its sibling Switchboard hostname.
 *
 * Only the subdomain is touched, so the registrable domain survives untouched.
 * Four deployment shapes exist:
 *
 * | Connect                         | Switchboard                         |
 * | ------------------------------- | ----------------------------------- |
 * | `my-app-connect.vetra.io`       | `my-app-switchboard.vetra.io`       |
 * | `connect.my-app.vetra.io`       | `switchboard.my-app.vetra.io`       |
 * | `connect-staging.example.com`   | `switchboard-staging.example.com`   |
 * | `my-app.vetra.io`               | `switchboard.my-app.vetra.io`       |
 *
 * The last is a named Vetra domain. Any other hostname is returned unchanged.
 */
export function toSwitchboardHostname(hostname: string): string {
  const [label, ...domain] = hostname.split(".");

  let swapped: string;
  if (label === "connect") {
    swapped = "switchboard";
  } else if (label.startsWith("connect-")) {
    swapped = `switchboard-${label.slice("connect-".length)}`;
  } else if (label.endsWith("-connect")) {
    swapped = `${label.slice(0, -"-connect".length)}-switchboard`;
  } else if (
    /^[a-z0-9-]+\.vetra\.io$/i.test(hostname) &&
    !/(^|-)switchboard$/i.test(label)
  ) {
    return `switchboard.${hostname}`;
  } else {
    return hostname;
  }

  return [swapped, ...domain].join(".");
}

/**
 * Base address of the Switchboard this app talks to, such as
 * `https://switchboard.my-app.vetra.io`: the only one Connect reaches, else the
 * one of its first default drive, else the one paired with the page's address.
 *
 * This is the base for every Switchboard HTTP API, not just GraphQL: the
 * attachment store lives at `<origin>/attachments/*` and is drive-independent,
 * so an editor can upload attachments while its document sits in a local
 * browser-only drive.
 */
export function getSwitchboardOrigin(): string {
  if (typeof window === "undefined") {
    return "http://localhost:4001";
  }

  const reached = getPHStore()?.switchboards?.list() ?? [];
  if (reached.length === 1) return reached[0].base;
  const configured = baseOfDriveUrl(getPHStore()?.defaultDrivesUrl);
  if (configured) return configured;

  const baseURI = window.document.baseURI;

  if (baseURI.includes("localhost")) {
    return "http://localhost:4001";
  }

  const url = new URL(baseURI);
  // Assign `hostname`, not `host`: it leaves `url.port` alone, so a non-default
  // port is preserved by `url.origin` below.
  url.hostname = toSwitchboardHostname(url.hostname);
  return url.origin;
}

/** `<base>/d/<drive>`: the part before `/d/`. */
function baseOfDriveUrl(url: string | undefined): string | undefined {
  return url && URL.canParse(url)
    ? /^(https?:\/\/.+)\/d\/[^/]+\/?$/.exec(url)?.[1]
    : undefined;
}

/**
 * The GraphQL endpoint of one of this package's subgraphs, on the Switchboard
 * that holds the document. Asked when a call is made: Connect may not know its
 * Switchboards yet while this module loads.
 */
export async function findSubgraphUrl(
  subgraph: string,
  documentId?: string,
): Promise<string> {
  let base: string;
  try {
    const found = await resolveSwitchboard(getPHStore()?.switchboards, {
      documentId,
    });
    base = found.base;
  } catch {
    // An older Connect, or a document kept only in this browser.
    base = getSwitchboardOrigin();
  }
  return `${base}/graphql/${subgraph}`;
}

/**
 * The headers of a call to this package's subgraph, with the sign-in of the
 * user when there is one. Only for an address from {@link findSubgraphUrl}:
 * the sign-in must not reach another server.
 */
export async function subgraphHeaders(): Promise<Record<string, string>> {
  const token = await ambientRenownTokenProvider().catch(() => undefined);
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}
