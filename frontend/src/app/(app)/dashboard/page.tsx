"use client";

import { Select } from "@/components/Select";
import { useEffect, useState } from "react";
import { BarChart, RankChart, type BarDatum, PieChart } from "@/components/Charts";
import { Card, ErrorBox, Field, PageTitle, Spinner, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useBusinessDay } from "@/lib/businessDay";
import { money } from "@/lib/format";
import { PAYMENT_LABEL, isAdminLike, type Dashboard, type Granularity, type PaymentMethod, type Point } from "@/lib/types";

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const MONTHS_LONG = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const TABS: { id: Granularity; label: string }[] = [
  { id: "DAY", label: "Por día" },
  { id: "MONTH", label: "Por mes" },
  { id: "YEAR", label: "Por año" },
];

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="!p-3">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-extrabold text-blue-900 sm:text-2xl">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </Card>
  );
}

function Bars({ title, data, format = money }: { title: string; data: Point[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.amount));
  return (
    <Card>
      <h3 className="mb-3 font-bold text-blue-900">{title}</h3>
      <div className="space-y-2">
        {data.map((d) => (
          <div key={d.label}>
            <div className="flex justify-between text-sm">
              <span>{d.label}</span>
              <span className="font-semibold">{format(d.amount)}</span>
            </div>
            <div className="h-2 rounded-full bg-blue-100">
              <div className="h-2 rounded-full bg-blue-600" style={{ width: `${(d.amount / max) * 100}%` }} />
            </div>
          </div>
        ))}
        {data.length === 0 && <p className="text-sm text-slate-500">Sin datos.</p>}
      </div>
    </Card>
  );
}

function seriesToBars(series: Point[], gran: Granularity): BarDatum[] {
  return series.map((p) => {
    if (gran === "DAY") {
      const [y, m, d] = p.label.split("-").map(Number);
      return { label: String(d), value: p.amount, title: `${d} de ${MONTHS_LONG[m - 1]} de ${y}: ${money(p.amount)}` };
    }
    if (gran === "MONTH") {
      const [y, m] = p.label.split("-").map(Number);
      return { label: MONTHS[m - 1], value: p.amount, title: `${MONTHS_LONG[m - 1]} de ${y}: ${money(p.amount)}` };
    }
    return { label: p.label, value: p.amount, title: `${p.label}: ${money(p.amount)}` };
  });
}

export default function DashboardPage() {
  const { user } = useAuth();
  const isAdmin = isAdminLike(user?.role);
  const now = new Date();
  const [gran, setGran] = useState<Granularity>("DAY");
  const businessDay = useBusinessDay();
  // Mes y año elegidos; si no se eligió, los del día de operación actual (a las 02:00 del día 1 todavía es el mes anterior).
  const [monthSel, setMonth] = useState<string | null>(null);
  const [yearSel, setYear] = useState<number | null>(null);
  const month = monthSel ?? businessDay?.date.slice(0, 7) ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const year = yearSel ?? (businessDay ? Number(businessDay.date.slice(0, 4)) : now.getFullYear());
  // El resultado guarda la vista (gran) con la que se pidió, para no mezclar datos de una pestaña con el formato de otra.
  const [result, setResult] = useState<{ gran: Granularity | null; data: Dashboard } | null>(null);
  const data = result?.data ?? null;
  const dataGran = result?.gran ?? gran;
  const [error, setError] = useState<string | null>(null);


  useEffect(() => {
    if (!user) return;
    let q = "";
    if (isAdmin) {
      const [y, m] = month.split("-");
      q = gran === "DAY" ? `?granularity=DAY&year=${y}&month=${Number(m)}` : gran === "MONTH" ? `?granularity=MONTH&year=${year}` : "?granularity=YEAR";
    }
    let cancelled = false; // ignora respuestas viejas si el usuario ya cambió de vista
    api<Dashboard>(`/api/dashboard${q}`)
      .then((d) => {
        if (cancelled) return;
        setError(null);
        setResult({ gran: isAdmin ? gran : null, data: d });
      })
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin, gran, month, year]);

  const payments = (data?.byPayment ?? []).map((p) => ({ ...p, label: PAYMENT_LABEL[p.label as PaymentMethod] ?? p.label }));
  const years = Array.from({ length: 6 }, (_, i) => now.getFullYear() - i);

  const periodTitle =
    gran === "DAY"
      ? `${MONTHS_LONG[Number(month.split("-")[1]) - 1]} de ${month.split("-")[0]}`
      : gran === "MONTH"
        ? String(year)
        : `${now.getFullYear() - 4} – ${now.getFullYear()}`;
  const stale = isAdmin && result?.gran !== gran; // mostrando la vista anterior mientras llega la nueva
  const unit = gran === "DAY" ? "día" : gran === "MONTH" ? "mes" : "año";

  return (
    <>
      <PageTitle title={isAdmin ? "Métricas" : "Resumen de mi turno"} />

      {isAdmin && (
        <div className="mb-4 space-y-3">
          <div role="tablist" className="grid max-w-md grid-cols-3 gap-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={gran === t.id}
                onClick={() => setGran(t.id)}
                className={`min-h-11 rounded-lg px-2 text-sm font-semibold ${gran === t.id ? "bg-blue-700 text-white" : "border border-blue-200 bg-white text-blue-800"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            {gran === "DAY" && (
              <Field label="Mes">
                <input className={inputCls} type="month" value={month} max={`${now.getFullYear()}-12`} onChange={(e) => {
                    if (!e.target.value) return;
                    setMonth(e.target.value);
                  }} />
              </Field>
            )}
            {gran === "MONTH" && (
              <Field label="Año">
                <Select value={year} onChange={(e) => {
                  setYear(Number(e.target.value));
                }}>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <p className="pb-2 text-sm font-semibold capitalize text-blue-900">{periodTitle}</p>
          </div>
          {data && (
            <p className="text-xs text-slate-500">
              Cada día va de las {data.dayStart.slice(0, 5)} hasta las {data.dayStart.slice(0, 5)} del día siguiente (inicio del primer turno). Los ingresos se
              cuentan en el momento del cobro.
            </p>
          )}
        </div>
      )}

      <ErrorBox message={error} />
      {!data ? (
        <Spinner />
      ) : (
        <div className={`space-y-4 transition-opacity ${stale ? "opacity-50" : ""}`} aria-busy={stale}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Ingresos totales" value={money(data.totalRevenue)} />
            <Stat label="Habitaciones" value={money(data.roomRevenue)} />
            <Stat label="Tiempo extra" value={money(data.extraRevenue)} />
            <Stat label="Productos" value={money(data.productRevenue)} />
            <Stat label="Estadías registradas" value={String(data.staysCount)} />
            <Stat label="Horas vendidas" value={`${data.hoursSold} h`} />
            <Stat
              label="Ocupación ahora"
              value={`${data.occupiedRooms}/${data.totalRooms}`}
              sub={data.totalRooms ? `${Math.round((data.occupiedRooms / data.totalRooms) * 100)}%` : undefined}
            />
            {data.staysCount > 0 && <Stat label="Ingreso promedio por estadía" value={money((data.roomRevenue + data.extraRevenue) / data.staysCount)} sub="habitación + tiempo extra" />}
          </div>

          {isAdmin && (
            <Card>
              <h3 className="mb-3 font-bold text-blue-900">
                Ingresos por {unit} · <span className="font-normal capitalize text-slate-600">{periodTitle}</span>
              </h3>
              <BarChart data={seriesToBars(data.series, dataGran)} />
            </Card>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <h3 className="mb-1 font-bold text-blue-900">Ingresos por forma de pago</h3>
              <p className="mb-2 text-xs text-slate-500">
                Lo cobrado, sin contar vueltos{data.yapeChange > 0 ? ` (vueltos enviados por Yape: ${money(data.yapeChange)})` : ""}.
              </p>
              <BarChart
                height={120}
                data={(data.revenueByMethod ?? []).map((p) => ({
                  label: PAYMENT_LABEL[p.label as PaymentMethod] ?? p.label,
                  value: p.amount,
                  title: `${PAYMENT_LABEL[p.label as PaymentMethod] ?? p.label}: ${money(p.amount)}`,
                }))}
              />
            </Card>
            <Card>
              <h3 className="mb-3 font-bold text-blue-900">Estadías por horas y por noche</h3>
              <PieChart
                unit="estadías"
                data={(data.byMode ?? []).map((p) => ({
                  label: p.label === "NIGHT" ? "Por noche" : "Por horas",
                  value: p.amount,
                  color: p.label === "NIGHT" ? "#1e3a8a" : "#60a5fa",
                }))}
              />
            </Card>
            <Card>
              <h3 className="mb-3 font-bold text-blue-900">Habitaciones más usadas</h3>
              <RankChart
                items={data.topRooms.map((r) => ({
                  label: `Hab. ${r.number}`,
                  sub: `${r.type} · ${r.hours} h ocupada · ${money(r.revenue)}`,
                  value: r.uses,
                  valueLabel: `${r.uses} ${r.uses === 1 ? "uso" : "usos"}`,
                }))}
              />
            </Card>
            <Card>
              <h3 className="mb-3 font-bold text-blue-900">Productos más vendidos</h3>
              <RankChart
                items={data.topProducts.map((p) => ({
                  label: p.name,
                  sub: money(p.amount),
                  value: p.quantity,
                  valueLabel: `${p.quantity} u.`,
                }))}
              />
            </Card>
            <Card>
              <h3 className="mb-3 font-bold text-blue-900">Incidentes más comunes</h3>
              <RankChart
                empty="Sin incidentes en este período."
                items={data.topIncidents.map((i) => ({
                  label: i.name,
                  sub: money(i.amount),
                  value: i.count,
                  valueLabel: `${i.count} ${i.count === 1 ? "vez" : "veces"}`,
                }))}
              />
            </Card>
            <Bars title="Por forma de pago" data={payments} />
            <Bars title="Por turno" data={data.byShift} />
          </div>
        </div>
      )}
    </>
  );
}
