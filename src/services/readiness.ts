import "server-only";

/** Remembers whether the database has a feature. Every page has a menu that asks,
    so a "yes" is kept. After a "no" it asks again in a minute, so that applying
    the migration needs no restart. */
export function readiness() {
  let ready = false;
  let askAgainAt = 0;
  /** `ask` answers null when it could not find out. */
  return async (ask: () => Promise<boolean | null>) => {
    if (!ready && Date.now() >= askAgainAt) {
      const answer = await ask().catch(() => null);
      ready = answer === true;
      if (answer === false) askAgainAt = Date.now() + 60_000;
    }
    return ready;
  };
}
