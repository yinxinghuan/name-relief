import { apiOrigin, getTelegramId, isInAigramNow } from './bridge';

const GUEST_TELEGRAM_ID = '__alteru_guest__';
export const IDENTITY_SYNC_RELEASE = 'alteru-identity-sync-20260822';

export async function waitForAigramIdentity(): Promise<string | null> {
  document.documentElement.dataset.identitySync = IDENTITY_SYNC_RELEASE;
  const read = () => {
    const id = getTelegramId();
    return isInAigramNow() && id && id !== GUEST_TELEGRAM_ID ? id : null;
  };
  const immediate = read();
  if (immediate) return immediate;
  if (!apiOrigin) return null;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 250));
    const id = read();
    if (id) return id;
  }
  return null;
}
