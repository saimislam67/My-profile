'use strict';

const { createClient } = require('@supabase/supabase-js');
const { createStorageAdapter } = require('./storage-adapter');

const supabaseUrl = process.env.SUPABASE_URL || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const bucketName = process.env.SUPABASE_STORAGE_BUCKET || '';

if (!supabaseUrl || !serviceRoleKey || !bucketName) {
  throw new Error('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET must be configured.');
}

let parsedUrl;
try {
  parsedUrl = new URL(supabaseUrl);
} catch (_error) {
  throw new Error('SUPABASE_URL must be a valid HTTPS URL.');
}
if (parsedUrl.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
  throw new Error('SUPABASE_URL must use HTTPS in production.');
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false
  }
});

module.exports = { ...createStorageAdapter(supabase, bucketName), createStorageAdapter };
