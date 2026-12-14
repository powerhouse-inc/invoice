import { useCallback, useEffect, useRef, useState } from "react";
import {
  useAttachmentService,
  usePHToast,
} from "@powerhousedao/reactor-browser";
import { ensureAttachmentService } from "../../shared/attachments.js";
import type { AttachmentRef } from "./useFileUpload.js";

/**
 * Whether a file of this MIME type may be rendered inline: a PDF (in an
 * `<iframe>`) or an image (in an `<img>`, where scripts in an SVG don't run).
 * Anything else, HTML above all, is only ever offered as a download, so a
 * stored file can't run as a same-origin page.
 */
export function isInlineViewable(mimeType: string | null | undefined): boolean {
  const type = (mimeType ?? "").toLowerCase();
  return type === "application/pdf" || type.startsWith("image/");
}

export interface UseAttachmentViewerResult {
  /**
   * Object URL for the currently-open attachment, or `null` when nothing is
   * open. Use it as an `<iframe>` / `<img>` `src` only when
   * {@link isInlineViewable} accepts {@link mimeType}; the blob behind it is
   * typed `application/octet-stream` otherwise. The modal/preview is
   * considered open exactly when this is non-null.
   */
  url: string | null;
  /** MIME type the attachment was stored with (e.g. `application/pdf`), or `null`. */
  mimeType: string | null;
  /** True while the attachment bytes are being fetched. */
  isLoading: boolean;
  /** The last fetch error, or `undefined`. */
  error: Error | undefined;
  /** Fetch the bytes for `ref` from the attachment service and open the preview. */
  view: (ref: AttachmentRef) => Promise<void>;
  /** Close the preview and release the object URL. */
  close: () => void;
}

export interface UseAttachmentViewerOptions {
  /**
   * The document whose operations reference the attachments. A remote
   * (Switchboard) attachment store authorizes a read only through it.
   */
  readonly documentId: string;
  /** Toast shown when the attachment can't be loaded. */
  readonly errorMessage?: string;
}

/**
 * Editor-wide helper for reading a stored attachment back from its
 * `attachment://` ref and exposing it as an object URL suitable for previewing
 * (e.g. a PDF in an `<iframe>`).
 *
 * Pairs with {@link useFileUpload}: upload returns a ref you store on the
 * document; this hook resolves that ref to viewable bytes via the
 * Connect-provided attachment service (`useAttachmentService().get(ref)`).
 *
 * The object URL is revoked automatically on `close()`, when a new `view()`
 * supersedes it, and on unmount — so callers never leak blob URLs. A fetch
 * that finishes after `close()`, a newer `view()` or unmount is discarded.
 * A failed fetch shows `errorMessage` as an error toast.
 *
 * Usage:
 * ```tsx
 * const viewer = useAttachmentViewer({
 *   documentId: document.header.id,
 *   errorMessage: "Couldn't load the PDF.",
 * });
 * <button onClick={() => void viewer.view(baseInvoiceRef)}>View</button>
 * <AttachmentViewerModal open={viewer.url !== null} url={viewer.url}
 *   mimeType={viewer.mimeType} onClose={viewer.close} ... />
 * ```
 */
export function useAttachmentViewer({
  documentId,
  errorMessage = "Couldn't load the attachment.",
}: UseAttachmentViewerOptions): UseAttachmentViewerResult {
  // Reading an attachment needs the same service that uploading does, and
  // Connect supplies none for a local-only drive. Register it here too rather
  // than depend on a sibling `useFileUpload`; the call is idempotent.
  useEffect(() => {
    ensureAttachmentService();
  }, []);

  const service = useAttachmentService();
  const toast = usePHToast();
  const [url, setUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | undefined>(undefined);
  const urlRef = useRef<string | null>(null);
  // Bumped by every view(), close() and unmount; a fetch whose id is no longer
  // current has been superseded and must not touch state or create a URL.
  const requestRef = useRef(0);

  const setObjectUrl = useCallback((next: string | null) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = next;
    setUrl(next);
  }, []);

  const view = useCallback(
    async (ref: AttachmentRef) => {
      const request = ++requestRef.current;
      setIsLoading(true);
      setError(undefined);
      try {
        if (!service) {
          throw new Error("Attachment service is not available");
        }
        const response = await service.get(ref, { documentId });
        const buffer = await new Response(response.body).arrayBuffer();
        if (request !== requestRef.current) return;
        const type = response.header.mimeType || "application/octet-stream";
        const blob = new Blob([buffer], {
          type: isInlineViewable(type) ? type : "application/octet-stream",
        });
        setMimeType(type);
        setObjectUrl(URL.createObjectURL(blob));
      } catch (e) {
        if (request !== requestRef.current) return;
        console.error("Failed to load attachment:", e);
        setObjectUrl(null);
        setMimeType(null);
        setError(e instanceof Error ? e : new Error(String(e)));
        toast?.(errorMessage, { type: "error" });
      } finally {
        if (request === requestRef.current) setIsLoading(false);
      }
    },
    [service, documentId, setObjectUrl, toast, errorMessage],
  );

  const close = useCallback(() => {
    requestRef.current++;
    setIsLoading(false);
    setObjectUrl(null);
    setMimeType(null);
    setError(undefined);
  }, [setObjectUrl]);

  // Discard a fetch still in flight and release the object URL on unmount.
  useEffect(() => {
    const requests = requestRef;
    return () => {
      requests.current++;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    };
  }, []);

  return { url, mimeType, isLoading, error, view, close };
}
