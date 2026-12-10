import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/*
 * Onde ficam os arquivos enviados (docs/adr/032). Hoje, uma pasta no disco do servidor (um volume do
 * Docker); depois, um bucket S3 com a mesma interface, sem mexer em quem usa.
 */
export interface FileStorage {
  put(key: string, data: Buffer): Promise<void>;
  /** null se não existe. */
  get(key: string): Promise<Buffer | null>;
  /** Apagar algo que não existe não é erro. */
  remove(key: string): Promise<void>;
}

const SAFE_KEY = /^[a-z0-9-]+\/[A-Za-z0-9_-]+\.[a-z]+$/;

function assertKey(key: string) {
  // A chave vira caminho no disco: nada de "..", barras extras ou caracteres estranhos.
  if (!SAFE_KEY.test(key)) throw new Error(`Chave de arquivo inválida: ${key}`);
}

export class DiskStorage implements FileStorage {
  constructor(private readonly root: string) {}

  private file(key: string) {
    assertKey(key);
    return path.join(this.root, key);
  }

  async put(key: string, data: Buffer) {
    const file = this.file(key);
    await mkdir(path.dirname(file), { recursive: true });
    // Grava num temporário e renomeia: quem lê nunca vê um arquivo pela metade.
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, data);
    await rename(tmp, file);
  }

  async get(key: string) {
    try {
      return await readFile(this.file(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async remove(key: string) {
    await rm(this.file(key), { force: true });
  }
}

let storage: FileStorage | null = null;

/** Armazenamento do app: a pasta de UPLOADS_DIR (padrão ./uploads). */
export function getStorage(): FileStorage {
  storage ??= new DiskStorage(path.resolve(/*turbopackIgnore: true*/ process.env.UPLOADS_DIR ?? "uploads"));
  return storage;
}
