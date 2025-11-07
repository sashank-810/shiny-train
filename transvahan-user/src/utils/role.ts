// src/utils/role.ts
/**
 * Utility to detect current authenticated role
 * (used by ws.ts to connect with correct ?role= parameter)
 */

declare global {
  interface GlobalThis {
    __AUTH_CONTEXT__?: {
      isDriver?: boolean;
      isAdmin?: boolean;
    } | null;
  }
}

export function getCurrentAuthRole(): "user" | "driver" | "admin" | null {
    try {
      // This assumes your AuthContext saves user role globally.
      const ctx = (globalThis as any).__AUTH_CONTEXT__ ?? null;
  
      if (ctx?.isDriver) return "driver";
      if (ctx?.isAdmin) return "admin";
      return "user";
    } catch (err) {
      console.warn("⚠️ Failed to determine current auth role:", err);
      return null;
    }
  }
  