"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, ErrorBox, Field, PageTitle, Spinner, inputCls } from "@/components/ui";
import { CrudTable } from "@/components/admin/CrudTable";
import { RoomTypesAdmin } from "@/components/admin/RoomTypesAdmin";
import { ShiftSessionsAdmin } from "@/components/admin/ShiftSessionsAdmin";
import { ParkingAdmin, ScheduleAdmin } from "@/components/admin/OperationsAdmin";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { hhmm, money } from "@/lib/format";
import { EXTRA_CATEGORY_LABEL, ROLE_LABEL, STATUS_LABEL, isAdminLike, type ExtraItem, type Product, type Promotion, type Room, type RoomType, type Shift, type User } from "@/lib/types";

const TABS = ["Habitaciones", "Tipos de habitación", "Productos", "Promociones", "Personal", "Turnos", "Turnos abiertos", "Calendario", "Extras", "Tarifas extra", "Cochera"] as const;
type Tab = (typeof TABS)[number];

const active = (a: boolean) => <Badge tone={a ? "green" : "slate"}>{a ? "Activo" : "Inactivo"}</Badge>;

export default function AdminPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("Habitaciones");
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);

  const loadRefs = useCallback(() => {
    api<RoomType[]>("/api/room-types").then(setRoomTypes);
    api<Shift[]>("/api/shifts").then(setShifts);
  }, []);

  useEffect(() => {
    if (user && !isAdminLike(user.role)) router.replace("/rooms");
    else if (user) loadRefs();
  }, [user, router, loadRefs]);

  if (!user || !isAdminLike(user.role)) return <Spinner />;

  return (
    <>
      <PageTitle title="Administración" />
      {user.role === "VIEWER" && <p className="mb-3 text-sm text-slate-600">Modo visualizador: puedes ver todo, pero no modificar.</p>}
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${tab === t ? "bg-blue-700 text-white" : "bg-white text-blue-800 border border-blue-200"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Habitaciones" && (
        <CrudTable<Room>
          key="rooms"
          title="Habitación"
          endpoint="/api/rooms"
          select={(views: { room: Room }[]) => views.map((v) => v.room)}
          defaults={{ number: "", roomTypeId: "", active: true }}
          toForm={(r) => ({ number: r.number, roomTypeId: String(r.roomType.id), active: r.active })}
          fields={[
            { key: "number", label: "Número o nombre", type: "text", required: true },
            { key: "roomTypeId", label: "Tipo de habitación", type: "select", numeric: true, required: true, options: roomTypes.map((t) => ({ value: t.id, label: t.name })) },
            { key: "active", label: "Activa", type: "checkbox" },
          ]}
          columns={[
            { label: "Número", render: (r) => <strong>{r.number}</strong> },
            { label: "Tipo", render: (r) => r.roomType.name },
            { label: "Estado", render: (r) => STATUS_LABEL[r.status] },
            { label: "", render: (r) => active(r.active) },
          ]}
        />
      )}

      {tab === "Tipos de habitación" && <RoomTypesAdmin onChanged={loadRefs} />}

      {tab === "Productos" && (
        <CrudTable<Product>
          key="products"
          title="Producto"
          endpoint="/api/products"
          defaults={{ name: "", price: "", active: true }}
          toForm={(p) => ({ name: p.name, price: String(p.price), active: p.active })}
          fields={[
            { key: "name", label: "Nombre", type: "text", required: true },
            { key: "price", label: "Precio (S/)", type: "number", step: "0.01", required: true },
            { key: "active", label: "Activo", type: "checkbox" },
          ]}
          columns={[
            { label: "Nombre", render: (p) => <strong>{p.name}</strong> },
            { label: "Precio", render: (p) => money(p.price) },
            { label: "", render: (p) => active(p.active) },
          ]}
        />
      )}

      {tab === "Promociones" && (
        <CrudTable<Promotion>
          key="promos"
          title="Promoción"
          endpoint="/api/promotions"
          defaults={{ name: "", description: "", discountType: "PERCENT", discountValue: "", roomTypeId: "", validFrom: "", validTo: "", active: true }}
          toForm={(p) => ({
            name: p.name,
            description: p.description ?? "",
            discountType: p.discountType,
            discountValue: String(p.discountValue),
            roomTypeId: p.roomTypeId ? String(p.roomTypeId) : "",
            validFrom: p.validFrom ?? "",
            validTo: p.validTo ?? "",
            active: p.active,
          })}
          fields={[
            { key: "name", label: "Nombre", type: "text", required: true },
            { key: "description", label: "Descripción", type: "text" },
            { key: "discountType", label: "Tipo de descuento", type: "select", required: true, options: [{ value: "PERCENT", label: "Porcentaje (%)" }, { value: "AMOUNT", label: "Monto fijo (S/)" }] },
            { key: "discountValue", label: "Valor del descuento", type: "number", step: "0.01", required: true },
            { key: "roomTypeId", label: "Aplica a", type: "select", numeric: true, options: roomTypes.map((t) => ({ value: t.id, label: t.name })), hint: "Vacío = todos los tipos." },
            { key: "validFrom", label: "Válida desde", type: "date" },
            { key: "validTo", label: "Válida hasta", type: "date" },
            { key: "active", label: "Activa", type: "checkbox" },
          ]}
          columns={[
            { label: "Nombre", render: (p) => <strong>{p.name}</strong> },
            { label: "Descuento", render: (p) => (p.discountType === "PERCENT" ? `${p.discountValue}%` : money(p.discountValue)) },
            { label: "Vigencia", render: (p) => `${p.validFrom ?? "—"} a ${p.validTo ?? "—"}` },
            { label: "", render: (p) => active(p.active) },
          ]}
        />
      )}

      {tab === "Personal" && (
        <CrudTable<User>
          key="users"
          title="Personal"
          endpoint="/api/users"
          deleteConfirm={(u) =>
            `Se eliminará a ${u.name}. Ya no podrá ingresar y se cerrará su turno si está abierto. Sus registros, cobros y cierres de caja se conservan con su nombre.`
          }
          defaults={{ email: "", name: "", role: "WORKER", shiftId: "", active: true }}
          toForm={(u) => ({ email: u.email, name: u.name, role: u.role, shiftId: u.shift ? String(u.shift.id) : "", active: u.active })}
          fields={[
            { key: "name", label: "Nombre", type: "text", required: true },
            { key: "email", label: "Correo de Google", type: "email", required: true },
            { key: "role", label: "Rol", type: "select", required: true, options: [{ value: "WORKER", label: "Trabajador" }, { value: "ADMIN", label: "Administrador" }, { value: "VIEWER", label: "Visualizador (solo ver)" }] },
            { key: "shiftId", label: "Turno", type: "select", numeric: true, options: shifts.filter((s) => s.active).map((s) => ({ value: s.id, label: `${s.name} (${hhmm(s.startTime)}–${hhmm(s.endTime)})` })), hint: "Trabajador sin turno = descansero (ingresa solo los días que cubre en Calendario)." },
            { key: "active", label: "Activo", type: "checkbox" },
          ]}
          columns={[
            { label: "Nombre", render: (u) => <strong>{u.name}</strong> },
            { label: "Correo", render: (u) => u.email },
            { label: "Rol", render: (u) => ROLE_LABEL[u.role] },
            { label: "Turno", render: (u) => u.shift?.name ?? (u.role === "WORKER" ? "Descansero" : "—") },
            { label: "", render: (u) => active(u.active) },
          ]}
        />
      )}

      {tab === "Turnos" && (
        <CrudTable<Shift>
          key="shifts"
          title="Turno"
          endpoint="/api/shifts"
          onSaved={loadRefs}
          defaults={{ name: "", startTime: "07:00", endTime: "15:00", active: true }}
          toForm={(s) => ({ name: s.name, startTime: hhmm(s.startTime), endTime: hhmm(s.endTime), active: s.active })}
          fields={[
            { key: "name", label: "Nombre", type: "text", required: true },
            { key: "startTime", label: "Hora de inicio", type: "time", required: true },
            { key: "endTime", label: "Hora de fin", type: "time", required: true, hint: "Si es menor al inicio, el turno cruza la medianoche." },
            { key: "active", label: "Activo", type: "checkbox" },
          ]}
          columns={[
            { label: "Nombre", render: (s) => <strong>{s.name}</strong> },
            { label: "Horario", render: (s) => `${hhmm(s.startTime)} – ${hhmm(s.endTime)}` },
            { label: "", render: (s) => active(s.active) },
          ]}
        />
      )}

      {tab === "Turnos abiertos" && <ShiftSessionsAdmin />}

      {tab === "Calendario" && <ScheduleAdmin />}

      {tab === "Extras" && (
        <CrudTable<ExtraItem>
          key="extras"
          title="Extra"
          endpoint="/api/extra-items"
          deleteConfirm={(x) => `Se quitará "${x.name}" de la lista. Los cobros ya registrados se conservan.`}
          defaults={{ category: "INCIDENT", name: "", price: "", minutes: "0", active: true }}
          toForm={(x) => ({ category: x.category, name: x.name, price: String(x.price), minutes: String(x.minutes), active: x.active })}
          fields={[
            {
              key: "category",
              label: "Categoría",
              type: "select",
              required: true,
              options: (Object.keys(EXTRA_CATEGORY_LABEL) as (keyof typeof EXTRA_CATEGORY_LABEL)[]).map((c) => ({ value: c, label: EXTRA_CATEGORY_LABEL[c] })),
            },
            { key: "name", label: "Nombre", type: "text", required: true },
            { key: "price", label: "Precio (S/)", type: "number", step: "0.01", required: true },
            { key: "minutes", label: "Minutos que suma a la salida", type: "number", hint: "Solo para la categoría Horas (ej. 30 o 60)." },
            { key: "active", label: "Activo", type: "checkbox" },
          ]}
          columns={[
            { label: "Nombre", render: (x) => <strong>{x.name}</strong> },
            { label: "Categoría", render: (x) => EXTRA_CATEGORY_LABEL[x.category] + (x.category === "HOURS" ? ` · +${x.minutes} min` : "") },
            { label: "Precio", render: (x) => money(x.price) },
            { label: "", render: (x) => active(x.active) },
          ]}
        />
      )}

      {tab === "Tarifas extra" && <ExtraRates readOnly={user.role === "VIEWER"} />}

      {tab === "Cochera" && <ParkingAdmin />}
    </>
  );
}

function ExtraRates({ readOnly }: { readOnly: boolean }) {
  const [hour, setHour] = useState("");
  const [half, setHalf] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Record<string, number>>("/api/settings").then((s) => {
      setHour(String(s.extra_hour_price));
      setHalf(String(s.extra_half_hour_price));
    });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setError(null);
    try {
      await api("/api/settings", { method: "PUT", body: { extra_hour_price: Number(hour), extra_half_hour_price: Number(half) } });
      setMsg("Tarifas guardadas");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Card className="max-w-md">
      <form onSubmit={save} className="space-y-3">
        <h2 className="font-bold text-blue-900">Tarifas de tiempo excedido</h2>
        <p className="text-sm text-slate-600">Se usan para el cobro automático del exceso al registrar la salida.</p>
        <Field label="1 hora extra (S/)">
          <input className={inputCls} type="number" min="0" step="0.5" required value={hour} onChange={(e) => setHour(e.target.value)} />
        </Field>
        <Field label="30 minutos extra (S/)" hint="Cada fracción de 30 minutos, o parte de ella, se cobra completa.">
          <input className={inputCls} type="number" min="0" step="0.5" required value={half} onChange={(e) => setHalf(e.target.value)} />
        </Field>
        <ErrorBox message={error} />
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        {!readOnly && <Button type="submit">Guardar</Button>}
      </form>
    </Card>
  );
}
