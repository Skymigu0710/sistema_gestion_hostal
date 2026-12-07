"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

export interface BusinessDay {
  /** Día de operación actual (YYYY-MM-DD). Antes de la hora de inicio cuenta como el día anterior. */
  date: string;
  /** Hora en que empieza el día de operación (HH:mm:ss), p. ej. 07:30. */
  dayStart: string;
}

let cache: Promise<BusinessDay> | null = null;

/** Día de operación según el servidor (inicio del primer turno, p. ej. 07:30 a 07:30 del día siguiente). */
export function useBusinessDay() {
  const [day, setDay] = useState<BusinessDay | null>(null);
  useEffect(() => {
    cache ??= api<BusinessDay>("/api/business-day").catch((e) => {
      cache = null;
      throw e;
    });
    cache.then(setDay).catch(() => setDay(null));
  }, []);
  return day;
}