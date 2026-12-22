import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import { AppError } from "../utils/errors.js";

export interface StorageProvider {
  putObject(storageKey: string, data: Buffer): Promise<void>;
  getObject(storageKey: string): Promise<Buffer>;
  deleteObject(storageKey: string): Promise<void>;
}

const SAFE_KEY_PATTERN = /^[a-zA-Z0-9/_-]+(\.[a-zA-Z0-9]+)?$/;

function getStorageRoot(): string {
  if (env.nodeEnv === "test") {
    return path.join(os.tmpdir(), "magicportfolio-test-storage");
  }
  return fileURLToPath(new URL("../../../../storage", import.meta.url));
}

export function resolveSafeStoragePath(
  rootDir: string,
  storageKey: string
): string {
  if (
    !storageKey ||
    storageKey.includes("..") ||
    storageKey.includes("\\") ||
    storageKey.includes("\0") ||
    !SAFE_KEY_PATTERN.test(storageKey)
  ) {
    throw new AppError(400, "INVALID_STORAGE_KEY", "Invalid storage key.");
  }

  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, storageKey);
  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    throw new AppError(400, "INVALID_STORAGE_KEY", "Invalid storage key.");
  }
  return resolvedTarget;
}

class LocalDiskStorageProvider implements StorageProvider {
  async putObject(storageKey: string, data: Buffer): Promise<void> {
    const filePath = resolveSafeStoragePath(getStorageRoot(), storageKey);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, data);
  }

  async getObject(storageKey: string): Promise<Buffer> {
    const filePath = resolveSafeStoragePath(getStorageRoot(), storageKey);
    return readFile(filePath);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const filePath = resolveSafeStoragePath(getStorageRoot(), storageKey);
    await rm(filePath, { force: true });
  }
}

export const storage: StorageProvider = new LocalDiskStorageProvider();
