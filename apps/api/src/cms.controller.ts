import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import sharp from 'sharp';
import type { z } from 'zod';
import { CONTENT_STATUSES, CONTENT_TYPES, schemas } from '@search-it/contracts';
import type { Content, Prisma } from '@search-it/database';
import { AppError, Core, notFound, type Actor } from './core.js';
import { strip } from './domains.controller.js';
import { Does, Me, pageOf, Perm, Public, Rate, Who, Zod, type Auth } from './http.js';
import { storage } from './storage.js';

type S = typeof schemas; type In<K extends keyof S> = z.infer<S[K]>; type Q = Record<string, string | undefined>;
type Status = (typeof CONTENT_STATUSES)[number];
const NEXT: Record<Status, Status[]> = { DRAFT: ['IN_REVIEW', 'ARCHIVED'], IN_REVIEW: ['DRAFT', 'APPROVED'], APPROVED: ['DRAFT', 'SCHEDULED', 'PUBLISHED'], SCHEDULED: ['DRAFT', 'PUBLISHED'], PUBLISHED: ['DRAFT', 'ARCHIVED'], ARCHIVED: ['DRAFT'] };
const snapshot = (c: Content) => ({ type: c.type, title: c.title, slug: c.slug, excerpt: c.excerpt, body: c.body, seoTitle: c.seoTitle, seoDescription: c.seoDescription, categoryId: c.categoryId, tags: c.tags, coverId: c.coverId });
const live = { publishedVersion: { not: null } } satisfies Prisma.ContentWhereInput;

@ApiTags('CMS') @Controller('cms')
export class CmsController {
  constructor(private readonly core: Core) {}
  @Get('contents') @Perm('cms.read') @Does('List content')
  async list(@Query() q: Q) { const where: Prisma.ContentWhereInput = { ...(q.type && (CONTENT_TYPES as readonly string[]).includes(q.type) ? { type: q.type } : {}), ...(q.status ? { status: q.status } : {}), ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}) }; const [total, items] = await Promise.all([this.core.db.content.count({ where }), this.core.db.content.findMany({ where, orderBy: { updatedAt: 'desc' }, ...strip(pageOf(q)), select: { id: true, type: true, title: true, slug: true, status: true, version: true, publishedVersion: true, publishAt: true, publishedAt: true, updatedAt: true, category: { select: { name: true } } } })]); return { total, items }; }
  @Get('contents/:id') @Perm('cms.read') @Does('Content with revision history')
  async one(@Param('id') id: string) { const c = await this.core.db.content.findUnique({ where: { id }, include: { revisions: { orderBy: { version: 'desc' }, select: { version: true, note: true, actorId: true, createdAt: true } }, category: true, cover: true } }); if (!c) throw notFound('That content'); return { ...c, allowedTransitions: NEXT[c.status as Status] }; }
  @Post('contents') @Perm('cms.write') @Does('Create content', schemas.content)
  async create(@Body(new Zod(schemas.content)) b: In<'content'>, @Me() me: Auth, @Who() who: Actor) { const c = await this.core.db.content.create({ data: { ...clean(b), authorId: me.user.id } }); await this.revise(c, me.user.id, 'Created'); await this.core.audit(who, 'content.created', c.id); return c; }
  @Patch('contents/:id') @Perm('cms.write') @Does('Save a new revision. The published version stays live until this one is published.', schemas.content)
  async save(@Param('id') id: string, @Body(new Zod(schemas.content)) b: In<'content'>, @Me() me: Auth, @Who() who: Actor) {
    const old = await this.core.db.content.findUnique({ where: { id } }); if (!old) throw notFound('That content');
    if (old.publishedAt && b.slug !== old.slug) throw new AppError(409, 'SLUG_LOCKED', 'The address cannot change after publishing because existing links would break.');
    const c = await this.core.db.content.update({ where: { id }, data: { ...clean(b), version: { increment: 1 }, status: 'DRAFT', approvedBy: null, publishAt: null } }); await this.revise(c, me.user.id); await this.core.audit(who, 'content.saved', id, { version: c.version }); return c;
  }
  @Post('contents/:id/restore/:version') @Perm('cms.write') @Does('Bring back an earlier revision as a new draft')
  async restore(@Param('id') id: string, @Param('version') v: string, @Me() me: Auth, @Who() who: Actor) { const r = await this.core.db.contentRevision.findUnique({ where: { contentId_version: { contentId: id, version: Number(v) || 0 } } }); if (!r) throw notFound('That revision'); const { slug: _s, ...rest } = r.snapshot as ReturnType<typeof snapshot>; const c = await this.core.db.content.update({ where: { id }, data: { ...rest, version: { increment: 1 }, status: 'DRAFT', approvedBy: null, publishAt: null } }); await this.revise(c, me.user.id, `Restored version ${v}`); await this.core.audit(who, 'content.restored', id, { from: Number(v) }); return c; }
  @Post('contents/:id/transition') @Perm('cms.write') @Does('Move content through review, approval and publishing', schemas.contentTransition)
  async move(@Param('id') id: string, @Body(new Zod(schemas.contentTransition)) b: In<'contentTransition'>, @Me() me: Auth, @Who() who: Actor) {
    const c = await this.core.db.content.findUnique({ where: { id } }); if (!c) throw notFound('That content');
    if (!NEXT[c.status as Status].includes(b.to)) throw new AppError(409, 'INVALID_TRANSITION', `Content cannot move from ${c.status} to ${b.to}.`);
    if (['APPROVED', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'].includes(b.to) && !me.permissions.includes('cms.publish')) throw new AppError(403, 'FORBIDDEN', 'Only a publisher can approve, publish or archive content.');
    if (b.to === 'SCHEDULED' && !(b.publishAt && new Date(b.publishAt) > new Date())) throw new AppError(400, 'INVALID_INPUT', 'Choose a publishing time in the future.');
    const data: Prisma.ContentUpdateInput = { status: b.to };
    if (b.to === 'APPROVED') data.approvedBy = me.user.id; if (b.to === 'DRAFT') { data.approvedBy = null; data.publishAt = null; }
    if (b.to === 'SCHEDULED') data.publishAt = new Date(b.publishAt!); if (b.to === 'PUBLISHED') { data.publishedAt = new Date(); data.publishedVersion = c.version; } if (b.to === 'ARCHIVED') data.publishedVersion = null;
    const out = await this.core.db.content.update({ where: { id }, data }); await this.core.audit(who, `content.${b.to.toLowerCase()}`, id, { version: c.version, note: b.note }); return out;
  }
  private revise(c: Content, actorId: string, note?: string) { return this.core.db.contentRevision.create({ data: { contentId: c.id, version: c.version, snapshot: snapshot(c), actorId, note: note ?? null } }); }

  @Get('categories') @Perm('cms.read') @Does('Categories') categories() { return this.core.db.category.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { contents: true } } } }); }
  @Post('categories') @Perm('cms.write') @Does('Add a category', schemas.category) addCategory(@Body(new Zod(schemas.category)) b: In<'category'>) { return this.core.db.category.create({ data: b }); }
  @Delete('categories/:id') @Perm('cms.write') @Does('Delete a category') async dropCategory(@Param('id') id: string) { await this.core.db.category.delete({ where: { id } }); return { ok: true }; }

  @Get('media') @Perm('cms.read') @Does('Media library') async media(@Query() q: Q) { return { total: await this.core.db.media.count(), items: await this.core.db.media.findMany({ orderBy: { createdAt: 'desc' }, ...strip(pageOf(q)) }) }; }
  @Post('media') @Perm('cms.write') @Rate(100, 3600) @ApiConsumes('multipart/form-data') @Does('Upload an image. It is re-encoded, which removes metadata and any hidden content.')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  async upload(@UploadedFile() f: Express.Multer.File | undefined, @Body('alt') alt: unknown, @Me() me: Auth, @Who() who: Actor) {
    if (!f) throw new AppError(400, 'NO_FILE', 'Choose an image to upload.');
    let full, thumb;
    try {
      // The type is decided from the bytes, never from the file name or browser. SVG is refused because it can carry scripts.
      const meta = await sharp(f.buffer, { limitInputPixels: 40_000_000 }).metadata(); if (!['jpeg', 'png', 'webp', 'avif', 'heif', 'gif'].includes(meta.format ?? '')) throw new Error();
      full = await sharp(f.buffer, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true }); thumb = await sharp(full.data).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
    } catch { throw new AppError(400, 'INVALID_IMAGE', 'Upload a JPEG, PNG, WebP, AVIF or GIF image.'); }
    const id = randomUUID(), key = `${id}.webp`, thumbKey = `${id}-thumb.webp`; await storage().put(key, full.data, 'image/webp'); await storage().put(thumbKey, thumb, 'image/webp');
    const m = await this.core.db.media.create({ data: { key, thumbKey, mime: 'image/webp', width: full.info.width, height: full.info.height, bytes: full.data.length, originalBytes: f.size, sha256: createHash('sha256').update(full.data).digest('hex'), alt: typeof alt === 'string' ? alt.slice(0, 300) : '', uploadedBy: me.user.id } }); await this.core.audit(who, 'media.uploaded', m.id, { bytes: m.bytes }); return m;
  }
  @Patch('media/:id') @Perm('cms.write') @Does('Describe an image', schemas.mediaPatch) alt(@Param('id') id: string, @Body(new Zod(schemas.mediaPatch)) b: In<'mediaPatch'>) { return this.core.db.media.update({ where: { id }, data: b }); }
  @Delete('media/:id') @Perm('cms.write') @Does('Delete an image') async dropMedia(@Param('id') id: string, @Who() who: Actor) { const m = await this.core.db.media.delete({ where: { id } }); await storage().remove(m.key); await storage().remove(m.thumbKey); await this.core.audit(who, 'media.deleted', id); return { ok: true }; }
  @Get('analytics') @Perm('cms.read') @Does('Views per item in the last 30 days')
  async analytics() { const since = new Date(Date.now() - 30 * 86_400_000), g = await this.core.db.contentView.groupBy({ by: ['contentId'], where: { day: { gte: since } }, _sum: { count: true }, orderBy: { _sum: { count: 'desc' } }, take: 50 }); const t = new Map((await this.core.db.content.findMany({ where: { id: { in: g.map((x) => x.contentId) } }, select: { id: true, title: true, slug: true, type: true } })).map((c) => [c.id, c])); return g.map((x) => ({ ...t.get(x.contentId), views: x._sum.count })); }
}
const clean = (b: In<'content'>) => ({ ...b, seoTitle: b.seoTitle || null, seoDescription: b.seoDescription || null, categoryId: b.categoryId || null, coverId: b.coverId || null });

@ApiTags('Public content') @Controller('content')
export class PublicContentController {
  constructor(private readonly core: Core) {}
  private async resolve(c: Content) { const r = await this.core.db.contentRevision.findUnique({ where: { contentId_version: { contentId: c.id, version: c.publishedVersion! } } }), s = { ...snapshot(c), ...(r?.snapshot as object) } as ReturnType<typeof snapshot>; const [category, cover] = await Promise.all([s.categoryId ? this.core.db.category.findUnique({ where: { id: s.categoryId } }) : null, s.coverId ? this.core.db.media.findUnique({ where: { id: s.coverId } }) : null]); return { id: c.id, type: s.type, title: s.title, slug: c.slug, excerpt: s.excerpt, body: s.body, seoTitle: s.seoTitle, seoDescription: s.seoDescription, tags: s.tags, publishedAt: c.publishedAt, category: category && { name: category.name, slug: category.slug }, cover: cover && { key: cover.key, thumbKey: cover.thumbKey, alt: cover.alt, width: cover.width, height: cover.height } }; }
  @Get() @Public() @Does('Published articles')
  async list(@Query() q: Q) { const where: Prisma.ContentWhereInput = { type: 'POST', ...live, ...(q.category ? { category: { slug: q.category } } : {}), ...(q.tag ? { tags: { has: q.tag } } : {}) }; const [total, rows] = await Promise.all([this.core.db.content.count({ where }), this.core.db.content.findMany({ where, orderBy: { publishedAt: 'desc' }, ...strip(pageOf(q, 12)) })]); return { total, items: (await Promise.all(rows.map((r) => this.resolve(r)))).map(({ body: _b, ...r }) => r) }; }
  @Get(':slug') @Public() @Does('One published page or article')
  async one(@Param('slug') slug: string) { const c = await this.core.db.content.findFirst({ where: { slug, ...live } }); if (!c) throw notFound('That page'); const day = new Date(new Date().toISOString().slice(0, 10)); await this.core.db.contentView.upsert({ where: { contentId_day: { contentId: c.id, day } }, create: { contentId: c.id, day, count: 1 }, update: { count: { increment: 1 } } }); return this.resolve(c); }
}
@ApiTags('Public content') @Controller('media')
export class MediaController {
  constructor(private readonly core: Core) {}
  @Get(':key') @Public() @Does('Serve an uploaded image')
  async serve(@Param('key') key: string, @Res() res: Response) { if (!/^[0-9a-f-]{36}(-thumb)?\.webp$/.test(key)) throw notFound('That image'); const s = await storage().get(key); if (!s) throw notFound('That image'); res.set({ 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable', 'content-security-policy': "default-src 'none'" }); await pipeline(s, res).catch(() => undefined); }
}
