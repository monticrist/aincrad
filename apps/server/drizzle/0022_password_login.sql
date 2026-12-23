-- Accounts with a name and a password of their own, beside those of an outside provider: the salted hash (auth/password.ts).
ALTER TABLE "auth_identities" ADD COLUMN "secret_hash" text;
