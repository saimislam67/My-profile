'use strict';

function storageFailure(operation, error) {
  const failure = new Error(`Supabase Storage ${operation} failed (${error.statusCode || error.status || 'unknown'}).`);
  failure.code = 'SUPABASE_STORAGE_ERROR';
  failure.statusCode = Number(error.statusCode || error.status) || undefined;
  return failure;
}

function createStorageAdapter(client, bucketName) {
  if (!client || !bucketName) throw new Error('A Supabase client and bucket name are required.');

  async function assertPrivateBucket() {
    const { data, error } = await client.storage.listBuckets();
    if (error) throw storageFailure('configuration check', error);
    if (!Array.isArray(data)) throw new Error('Supabase Storage buckets could not be verified.');
    const bucket = data.find((item) => item.name === bucketName);
    if (!bucket) throw new Error('Configured Supabase Storage bucket was not found.');
    if (bucket.public) throw new Error('Configured Supabase Storage bucket must be private.');
  }

  async function uploadObject(filename, buffer, contentType, upsert) {
    const { error } = await client.storage.from(bucketName).upload(filename, buffer, {
      contentType,
      upsert: Boolean(upsert),
      cacheControl: '3600'
    });
    if (error) throw storageFailure('upload', error);
  }

  async function downloadObject(filename) {
    const { data, error } = await client.storage.from(bucketName).download(filename);
    if (error) throw storageFailure('download', error);
    return Buffer.from(await data.arrayBuffer());
  }

  async function removeObject(filename) {
    const { error } = await client.storage.from(bucketName).remove([filename]);
    if (error) throw storageFailure('delete', error);
  }

  return { assertPrivateBucket, downloadObject, removeObject, uploadObject };
}

module.exports = { createStorageAdapter };
