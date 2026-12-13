// One-time, safe to repeat: creates the table and uploads the public files.
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { s3, BUCKET, STORED_FILES } from '../server/storage.js';

const root = new URL('..', import.meta.url);

// Schema changes go over the direct connection, not the pooler.
const client = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED.replace('sslmode=require', 'sslmode=verify-full') });
await client.connect();
await client.query(await readFile(new URL('db/schema.sql', root), 'utf8'));
await client.end();
console.log('Postgres: table "waitlist" is ready');

for (const file of Object.values(STORED_FILES)) {
  const body = await readFile(new URL(`website/${file.local}`, root));
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: file.key, Body: body, ContentType: file.type }));
  console.log(`Object storage: uploaded ${BUCKET}/${file.key} (${body.length} bytes)`);
}
