// Neon Object Storage (S3-compatible). Holds public files only, never user documents.
import { S3Client } from '@aws-sdk/client-s3';

export const BUCKET = 'uploads';

// Served path → object key. Anything not listed here is never read from the bucket.
export const STORED_FILES = {
  '/forms/101.pdf': { key: 'public/forms/101.pdf', local: 'forms/101.pdf', type: 'application/pdf' },
};

// Credentials, endpoint and region come from the AWS_* variables. Neon needs path-style addressing.
export const s3 = new S3Client({ forcePathStyle: true });
