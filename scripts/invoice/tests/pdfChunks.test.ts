import { describe, expect, it } from "vitest";
import {
  createPdfChunkSessions,
  type UploadInvoicePdfChunkArgs,
} from "../../../subgraphs/invoice-addon/pdfChunks.js";

const firstChunk: UploadInvoicePdfChunkArgs = {
  chunk: "YWJj",
  chunkIndex: 0,
  totalChunks: 2,
  fileName: "invoice.pdf",
  sessionId: "upload",
};
const nextChunk = { ...firstChunk, chunk: "ZA==", chunkIndex: 1 };

describe("PDF upload sessions", () => {
  it.each([0, -1, 1.5, 1001, Number.MAX_SAFE_INTEGER])(
    "rejects totalChunks %s",
    (totalChunks) => {
      const addChunk = createPdfChunkSessions();
      expect(addChunk({ ...firstChunk, totalChunks }).status).toBe("rejected");
    },
  );

  it.each([-1, 0.5, 2])("rejects chunkIndex %s", (chunkIndex) => {
    const addChunk = createPdfChunkSessions();
    expect(addChunk({ ...firstChunk, chunkIndex }).status).toBe("rejected");
  });

  it.each(["", "bad*", "YWJj\n", "a".repeat(600_001)])(
    "rejects an invalid chunk %#",
    (chunk) => {
      const addChunk = createPdfChunkSessions();
      expect(addChunk({ ...firstChunk, chunk }).status).toBe("rejected");
    },
  );

  it("accepts the upper chunk count and size bounds", () => {
    const addChunk = createPdfChunkSessions();
    expect(
      addChunk({
        ...firstChunk,
        chunkIndex: 999,
        totalChunks: 1000,
        chunk: "a".repeat(600_000),
      }),
    ).toEqual({ status: "incomplete", progress: 0.1 });
  });

  it("replaces a duplicate without counting it and assembles out of order", () => {
    const addChunk = createPdfChunkSessions();
    expect(addChunk(nextChunk)).toEqual({ status: "incomplete", progress: 50 });
    expect(addChunk({ ...nextChunk, chunk: "ZQ==" })).toEqual({
      status: "incomplete",
      progress: 50,
    });
    expect(addChunk(firstChunk)).toEqual({
      status: "complete",
      file: "YWJjZQ==",
    });
  });

  it("rejects inconsistent session metadata without discarding the upload", () => {
    const addChunk = createPdfChunkSessions();
    addChunk(firstChunk);
    expect(addChunk({ ...nextChunk, fileName: "other.pdf" }).status).toBe(
      "rejected",
    );
    expect(
      addChunk({ ...nextChunk, totalChunks: 3, chunk: "YWJj" }).status,
    ).toBe("rejected");
    expect(addChunk(nextChunk)).toEqual({
      status: "complete",
      file: "YWJjZA==",
    });
  });

  it("caps active sessions and frees a slot after completion", () => {
    const addChunk = createPdfChunkSessions();
    for (let index = 0; index < 20; index++) {
      expect(addChunk({ ...firstChunk, sessionId: String(index) }).status).toBe(
        "incomplete",
      );
    }
    expect(addChunk(firstChunk).status).toBe("rejected");
    expect(addChunk({ ...nextChunk, sessionId: "0" }).status).toBe("complete");
    expect(addChunk(firstChunk).status).toBe("incomplete");
  });

  it("accounts for replacement size and caps the total at 30 million characters", () => {
    const addChunk = createPdfChunkSessions();
    const chunk = "a".repeat(600_000);
    const input = { ...firstChunk, chunk, totalChunks: 51 };
    for (let chunkIndex = 0; chunkIndex < 50; chunkIndex++) {
      expect(addChunk({ ...input, chunkIndex }).status).toBe("incomplete");
    }
    expect(addChunk(input).status).toBe("incomplete");
    expect(addChunk({ ...input, chunkIndex: 50, chunk: "YWJj" }).status).toBe(
      "rejected",
    );
    expect(addChunk({ ...input, chunk: "YWJj" }).status).toBe("incomplete");
    const result = addChunk({
      ...input,
      chunkIndex: 50,
      chunk: chunk.slice(0, -4),
    });
    expect(result.status).toBe("complete");
    if (result.status === "complete")
      expect(result.file.length).toBe(30_000_000);
  });

  it("expires ten minutes after the last accepted chunk", () => {
    let time = 0;
    const addChunk = createPdfChunkSessions(() => time);
    addChunk(firstChunk);
    time = 9 * 60_000;
    expect(addChunk(firstChunk)).toEqual({
      status: "incomplete",
      progress: 50,
    });
    time += 9 * 60_000;
    expect(addChunk({ ...nextChunk, fileName: "other.pdf" }).status).toBe(
      "rejected",
    );
    time += 60_000;
    expect(addChunk(nextChunk)).toEqual({ status: "incomplete", progress: 50 });
    expect(addChunk(firstChunk)).toEqual({
      status: "complete",
      file: "YWJjZA==",
    });
  });
});
