"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/**
 * Punto "hay nuevas" en Notificaciones: una sola llamada por montaje/cambio
 * de ruta, solo online, sin polling (§8.2: sin badges ansiosos; es un punto
 * discreto, no un contador).
 */
export function useUnreadNotifications(dep?: unknown): boolean {
  const [unread, setUnread] = useState(false);

  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    let vivo = true;
    api<{ unread_count: number }>("/notifications/unread-count")
      .then((r) => {
        if (vivo) setUnread(r.unread_count > 0);
      })
      .catch(() => {
        if (vivo) setUnread(false);
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dep]);

  return unread;
}
