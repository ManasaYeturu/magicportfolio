import path from "node:path";
import { ImportSource } from "@prisma/client";
import { AppError } from "../utils/errors.js";

export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_DOCX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_DOCX_ENTRIES = 1000;
const MAX_COMPRESSION_RATIO = 100;

const PDF_MAGIC = Buffer.from("%PDF-");
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

const ALLOWED_PDF_MIMES = new Set(["application/pdf"]);
const ALLOWED_DOCX_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/octet-stream", // Some browsers/clients send generic binary for .docx
]);

export interface ValidatedResumeFile {
  source: ImportSource;
  extension: "pdf" | "docx";
  safeOriginalName: string;
  mimeType: string;
  sizeBytes: number;
  buffer: Buffer;
}

function sanitizeOriginalName(name: string): string {
  const base = path.basename(name || "resume").replace(/[^\w.\- ]+/g, "_");
  return base.slice(0, 200) || "resume";
}

function inspectDocxZipSafety(buffer: Buffer): void {
  // Locate End of Central Directory (0x06054b50) near end of buffer
  const minEocdOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minEocdOffset; i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new AppError(
      400,
      "MALFORMED_DOCUMENT",
      "The uploaded DOCX file is malformed or corrupted."
    );
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_DOCX_ENTRIES) {
    throw new AppError(
      400,
      "UNSAFE_ARCHIVE",
      "The uploaded DOCX archive exceeds allowed entry limits."
    );
  }

  if (centralDirOffset >= buffer.length) {
    throw new AppError(
      400,
      "MALFORMED_DOCUMENT",
      "The uploaded DOCX file has an invalid archive directory."
    );
  }

  let cursor = centralDirOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > eocdOffset) {
      throw new AppError(
        400,
        "MALFORMED_DOCUMENT",
        "The uploaded DOCX central directory is truncated."
      );
    }

    const sig = buffer.readUInt32LE(cursor);
    if (sig !== 0x02014b50) {
      throw new AppError(
        400,
        "MALFORMED_DOCUMENT",
        "The uploaded DOCX central directory is invalid."
      );
    }

    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);

    if (
      uncompressedSize > MAX_DOCX_UNCOMPRESSED_BYTES ||
      totalUncompressed + uncompressedSize > MAX_DOCX_UNCOMPRESSED_BYTES
    ) {
      throw new AppError(
        400,
        "UNSAFE_ARCHIVE",
        "The uploaded DOCX archive exceeds the maximum uncompressed size."
      );
    }

    if (
      compressedSize > 0 &&
      uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO
    ) {
      throw new AppError(
        400,
        "UNSAFE_ARCHIVE",
        "The uploaded DOCX archive has an unsafe compression ratio."
      );
    }

    totalUncompressed += uncompressedSize;
    cursor += 46 + nameLen + extraLen + commentLen;
  }
}

export function validateResumeUpload(file: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}): ValidatedResumeFile {
  if (!file || !file.buffer || file.size === 0) {
    throw new AppError(400, "EMPTY_FILE", "Uploaded file is empty.");
  }

  if (file.size > MAX_RESUME_SIZE_BYTES) {
    throw new AppError(
      400,
      "FILE_TOO_LARGE",
      "Resume file must be 5 MB or smaller."
    );
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const safeOriginalName = sanitizeOriginalName(file.originalname);

  if (ext === ".pdf") {
    if (!ALLOWED_PDF_MIMES.has(file.mimetype)) {
      throw new AppError(
        400,
        "INVALID_FILE_TYPE",
        "Invalid MIME type for a PDF resume."
      );
    }
    if (
      file.buffer.length < PDF_MAGIC.length ||
      !file.buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)
    ) {
      throw new AppError(
        400,
        "INVALID_FILE_SIGNATURE",
        "File contents do not match a valid PDF document."
      );
    }

    return {
      source: ImportSource.RESUME_PDF,
      extension: "pdf",
      safeOriginalName,
      mimeType: "application/pdf",
      sizeBytes: file.size,
      buffer: file.buffer,
    };
  }

  if (ext === ".docx") {
    if (!ALLOWED_DOCX_MIMES.has(file.mimetype)) {
      throw new AppError(
        400,
        "INVALID_FILE_TYPE",
        "Invalid MIME type for a DOCX resume."
      );
    }
    if (
      file.buffer.length < ZIP_MAGIC.length ||
      !file.buffer.subarray(0, ZIP_MAGIC.length).equals(ZIP_MAGIC)
    ) {
      throw new AppError(
        400,
        "INVALID_FILE_SIGNATURE",
        "File contents do not match a valid DOCX document."
      );
    }

    inspectDocxZipSafety(file.buffer);

    return {
      source: ImportSource.RESUME_DOCX,
      extension: "docx",
      safeOriginalName,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: file.size,
      buffer: file.buffer,
    };
  }

  throw new AppError(
    400,
    "UNSUPPORTED_FILE_TYPE",
    "Only PDF (.pdf) and DOCX (.docx) resume files are supported."
  );
}
