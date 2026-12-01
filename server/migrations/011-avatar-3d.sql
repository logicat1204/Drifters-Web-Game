ALTER TABLE profiles ADD COLUMN avatar_portrait BLOB;
ALTER TABLE profiles ADD COLUMN avatar_portrait_key TEXT;
PRAGMA user_version=11;
