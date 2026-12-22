const WEAK_SECRETS = new Set(['', 'change-me-in-production', 'dev-secret', 'secret', 'changeme']);

export function assertSecrets() {
  const secret = process.env.JWT_SECRET ?? '';
  const weak = WEAK_SECRETS.has(secret) || secret.length < 16;
  if (!weak) return;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'JWT_SECRET must be set to a strong random value (>=16 chars) when NODE_ENV=production'
    );
  }
  console.warn(
    '[oracle] JWT_SECRET is unset or weak — auth tokens are insecure. Set a strong JWT_SECRET before deploying.'
  );
}
