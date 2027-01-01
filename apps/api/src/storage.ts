import { AwsClient } from 'aws4fetch';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import type { IntegrationStatus } from '@search-it/contracts';

export interface ObjectStorage { put(key: string, body: Buffer, mime: string): Promise<void>; get(key: string): Promise<Readable | null>; remove(key: string): Promise<void> }
class LocalStorage implements ObjectStorage {
  private root = resolve(process.env.INIT_CWD ?? process.cwd(), process.env.STORAGE_LOCAL_DIR || '.local/media');
  private path(key: string) { const p = resolve(this.root, key); if (!p.startsWith(this.root + sep)) throw new Error('Invalid storage key.'); return p; }
  async put(key: string, body: Buffer) { const p = this.path(key); await mkdir(dirname(p), { recursive: true }); await writeFile(p, body, { flag: 'w' }); }
  async get(key: string) { const p = this.path(key); return (await stat(p).catch(() => null)) ? createReadStream(p) : null; }
  async remove(key: string) { await rm(this.path(key), { force: true }); }
}
class S3Storage implements ObjectStorage {
  private e = process.env; private aws = new AwsClient({ accessKeyId: this.e.S3_ACCESS_KEY_ID!, secretAccessKey: this.e.S3_SECRET_ACCESS_KEY!, region: this.e.S3_REGION!, service: 's3' });
  private url(key: string) { return `${this.e.S3_ENDPOINT!.replace(/\/$/, '')}/${this.e.S3_BUCKET}/${key}`; }
  async put(key: string, body: Buffer, mime: string) { const r = await this.aws.fetch(this.url(key), { method: 'PUT', body: new Uint8Array(body), headers: { 'content-type': mime, 'x-amz-server-side-encryption': 'AES256' } }); if (!r.ok) throw new Error(`Object storage refused the upload (${r.status}).`); }
  async get(key: string) { const r = await this.aws.fetch(this.url(key)); if (r.status === 404) return null; if (!r.ok || !r.body) throw new Error(`Object storage failed (${r.status}).`); return Readable.fromWeb(r.body as never); }
  async remove(key: string) { await this.aws.fetch(this.url(key), { method: 'DELETE' }); }
}
const s3Ready = () => ['S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'].every((k) => process.env[k]);
let instance: ObjectStorage | undefined;
export const storage = (): ObjectStorage => (instance ??= process.env.STORAGE_DRIVER === 's3' ? new S3Storage() : new LocalStorage());
export const storageStatus = (): IntegrationStatus => process.env.STORAGE_DRIVER === 's3'
  ? { id: 'storage.s3', name: 'Object storage (S3 compatible)', category: 'Storage', state: s3Ready() ? 'READY_PRODUCTION' : 'NOT_CONFIGURED', detail: s3Ready() ? 'Media is stored in the configured bucket.' : 'Some S3 settings are missing.', requiredEnv: ['S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] }
  : { id: 'storage.local', name: 'Local disk storage', category: 'Storage', state: 'READY_SANDBOX', detail: 'Works on one server. Use S3-compatible storage in production.', requiredEnv: [] };
