const MAX_CHUNKS = 1000;
const MAX_CHUNK_CHARACTERS = 600_000;
const MAX_SESSION_CHARACTERS = 30_000_000;
const MAX_SESSIONS = 20;
const SESSION_TTL_MS = 10 * 60 * 1000;

export interface UploadInvoicePdfChunkArgs {
  chunk: string;
  chunkIndex: number;
  totalChunks: number;
  fileName: string;
  sessionId: string;
}

interface UploadSession {
  chunks: string[];
  received: Set<number>;
  fileName: string;
  totalChunks: number;
  characters: number;
  lastTouched: number;
}

type ChunkResult =
  | { status: "rejected"; error: string }
  | { status: "incomplete"; progress: number }
  | { status: "complete"; file: string };

export function createPdfChunkSessions(now: () => number = Date.now) {
  const sessions = new Map<string, UploadSession>();

  return function addChunk({
    chunk,
    chunkIndex,
    totalChunks,
    fileName,
    sessionId,
  }: UploadInvoicePdfChunkArgs): ChunkResult {
    const timestamp = now();
    for (const [id, session] of sessions) {
      if (timestamp - session.lastTouched >= SESSION_TTL_MS) {
        sessions.delete(id);
      }
    }

    if (
      !Number.isInteger(totalChunks) ||
      totalChunks < 1 ||
      totalChunks > MAX_CHUNKS
    ) {
      return {
        status: "rejected",
        error: "totalChunks must be an integer from 1 to 1000",
      };
    }
    if (
      !Number.isInteger(chunkIndex) ||
      chunkIndex < 0 ||
      chunkIndex >= totalChunks
    ) {
      return {
        status: "rejected",
        error: "chunkIndex is outside the upload range",
      };
    }
    // Chunks are slices of one base64 string, so only the last slice can have padding.
    if (
      chunk.length === 0 ||
      chunk.length > MAX_CHUNK_CHARACTERS ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(chunk) ||
      (chunkIndex !== totalChunks - 1 && chunk.endsWith("="))
    ) {
      return {
        status: "rejected",
        error: "Chunk must contain 1 to 600000 base64 characters",
      };
    }

    let session = sessions.get(sessionId);
    if (session) {
      if (
        session.fileName !== fileName ||
        session.totalChunks !== totalChunks
      ) {
        return {
          status: "rejected",
          error: "Chunk does not match the upload session",
        };
      }
    } else {
      if (sessions.size >= MAX_SESSIONS) {
        return {
          status: "rejected",
          error: "Too many active PDF upload sessions",
        };
      }
      session = {
        chunks: [],
        received: new Set(),
        fileName,
        totalChunks,
        characters: 0,
        lastTouched: timestamp,
      };
    }

    const characters =
      session.characters -
      (session.chunks[chunkIndex]?.length ?? 0) +
      chunk.length;
    if (characters > MAX_SESSION_CHARACTERS) {
      return {
        status: "rejected",
        error: "PDF upload exceeds 30000000 base64 characters",
      };
    }

    const completesUpload =
      session.received.size + Number(!session.received.has(chunkIndex)) ===
      totalChunks;
    if (completesUpload) {
      const lastChunk =
        chunkIndex === totalChunks - 1
          ? chunk
          : session.chunks[totalChunks - 1];
      if (
        lastChunk.endsWith("=") ? characters % 4 !== 0 : characters % 4 === 1
      ) {
        return {
          status: "rejected",
          error: "Assembled PDF has invalid base64 length",
        };
      }
    }

    session.chunks[chunkIndex] = chunk;
    session.received.add(chunkIndex);
    session.characters = characters;
    session.lastTouched = timestamp;

    if (completesUpload) {
      sessions.delete(sessionId);
      return { status: "complete", file: session.chunks.join("") };
    }
    sessions.set(sessionId, session);
    return {
      status: "incomplete",
      progress: (session.received.size / totalChunks) * 100,
    };
  };
}
