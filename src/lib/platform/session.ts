import type { PlatformSession } from "./types";

const PLATFORM_SESSION_STORAGE_KEY = "qmdj.platform.session.v1";

type StoredPlatformSession = Omit<PlatformSession, "access_token" | "refresh_token">;

const getStorage = (): Storage | null => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
};

const safeRemove = (storage: Storage | null) => {
  if (!storage) return;
  try {
    storage.removeItem(PLATFORM_SESSION_STORAGE_KEY);
  } catch {
    /* ignore restricted storage */
  }
};

export const loadPlatformSession = (): PlatformSession | null => {
  const storage = getStorage();
  if (!storage) return null;

  let raw: string | null = null;
  try {
    raw = storage.getItem(PLATFORM_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<PlatformSession> & StoredPlatformSession;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      typeof parsed.user_id !== "string" ||
      !parsed.user_id ||
      typeof parsed.expires_at_iso !== "string" ||
      !parsed.expires_at_iso
    ) {
      safeRemove(storage);
      return null;
    }
    const safeSession: PlatformSession = {
      access_token: "",
      refresh_token: "",
      csrf_token: typeof parsed.csrf_token === "string" ? parsed.csrf_token : "",
      expires_at_iso: parsed.expires_at_iso,
      refresh_expires_at_iso:
        typeof parsed.refresh_expires_at_iso === "string" ? parsed.refresh_expires_at_iso : "",
      user_id: parsed.user_id,
      phone_number: typeof parsed.phone_number === "string" ? parsed.phone_number : "",
      current_subject_type:
        parsed.current_subject_type === "organization" || parsed.current_subject_type === "user"
          ? parsed.current_subject_type
          : "user",
      current_subject_id:
        typeof parsed.current_subject_id === "string" && parsed.current_subject_id
          ? parsed.current_subject_id
          : parsed.user_id,
    };
    try {
      storage.setItem(PLATFORM_SESSION_STORAGE_KEY, JSON.stringify({
        csrf_token: safeSession.csrf_token,
        expires_at_iso: safeSession.expires_at_iso,
        refresh_expires_at_iso: safeSession.refresh_expires_at_iso,
        user_id: safeSession.user_id,
        phone_number: safeSession.phone_number,
        current_subject_type: safeSession.current_subject_type,
        current_subject_id: safeSession.current_subject_id,
      }));
    } catch {
      /* ignore write quota errors */
    }
    return safeSession;
  } catch {
    safeRemove(storage);
    return null;
  }
};

export const savePlatformSession = (session: PlatformSession) => {
  const storage = getStorage();
  if (!storage) return;

  try {
    storage.setItem(PLATFORM_SESSION_STORAGE_KEY, JSON.stringify({
      csrf_token: session.csrf_token,
      expires_at_iso: session.expires_at_iso,
      refresh_expires_at_iso: session.refresh_expires_at_iso,
      user_id: session.user_id,
      phone_number: session.phone_number,
      current_subject_type: session.current_subject_type,
      current_subject_id: session.current_subject_id,
    }));
  } catch {
    /* ignore restricted storage or quota */
  }
};

export const clearPlatformSession = () => {
  safeRemove(getStorage());
};

export const isPlatformSessionExpired = (session: PlatformSession) => {
  const expiresAt = Date.parse(session.expires_at_iso);
  return Number.isFinite(expiresAt) ? expiresAt <= Date.now() : true;
};

export const isPlatformRefreshExpired = (session: PlatformSession) => {
  // OAuth does not publish the refresh credential expiry; the server validates it.
  if (!session.refresh_expires_at_iso) return false;
  const expiresAt = Date.parse(session.refresh_expires_at_iso);
  return Number.isFinite(expiresAt) ? expiresAt <= Date.now() : true;
};
