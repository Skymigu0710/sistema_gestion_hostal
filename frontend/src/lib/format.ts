const TZ = "America/Lima";

export const money = (n: number | null | undefined) =>
  `S/ ${(n ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const dateTime = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("es-PE", {
        timeZone: TZ,
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "—";

export const timeOnly = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleTimeString("es-PE", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false })
    : "—";

/** Valor para <input type="datetime-local"> en hora local del navegador. */
export const toLocalInput = (d: Date = new Date()) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const todayISO = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const hhmm = (t: string) => t.slice(0, 5);

export function minutesLabel(min: number) {
  if (min <= 0) return "0 min";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h ? `${h} h ` : ""}${m ? `${m} min` : ""}`.trim();
}
