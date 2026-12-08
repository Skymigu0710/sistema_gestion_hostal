"use client";

import { Dialog } from "@/components/Dialog";
import { Select } from "@/components/Select";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, ErrorBox, Field, Modal, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export interface FieldDef {
  key: string;
  label: string;
  type: "text" | "email" | "number" | "select" | "checkbox" | "time" | "date";
  options?: { value: string | number; label: string }[];
  /** En selects: enviar el valor como número (vacío = null). */
  numeric?: boolean;
  required?: boolean;
  step?: string;
  hint?: string;
}

export interface Column<T> {
  label: string;
  render: (row: T) => React.ReactNode;
}

type Form = Record<string, string | boolean>;

interface Props<T extends { id: number }> {
  title: string;
  endpoint: string;
  fields: FieldDef[];
  columns: Column<T>[];
  /** Valores iniciales de un registro nuevo. */
  defaults: Form;
  /** Convierte un registro existente en valores de formulario. */
  toForm: (row: T) => Form;
  /** Se invoca tras guardar (por ejemplo para refrescar catálogos). */
  onSaved?: () => void;
  /** Adapta la respuesta de la API cuando no es una lista de T. */
  select?: (raw: any) => T[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Si se indica, el formulario de edición muestra "Eliminar" con este mensaje de confirmación. */
  deleteConfirm?: (row: T) => string;
}

function toPayload(fields: FieldDef[], form: Form) {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = form[f.key];
    if (f.type === "checkbox") out[f.key] = Boolean(v);
    else if (f.type === "number") out[f.key] = v === "" ? null : Number(v);
    else if (f.type === "select" && f.numeric) out[f.key] = v === "" ? null : Number(v);
    else if (f.type === "date" || f.type === "time") out[f.key] = v === "" ? null : v;
    else out[f.key] = v;
  }
  return out;
}

export function CrudTable<T extends { id: number }>({ title, endpoint, fields, columns, defaults, toForm, onSaved, select, deleteConfirm }: Props<T>) {
  const ro = useAuth().user?.role === "VIEWER"; // visualizador: solo lectura
  const [rows, setRows] = useState<T[]>([]);
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const [form, setForm] = useState<Form>(defaults);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function remove() {
    if (editing === "new" || !editing) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${endpoint}/${editing.id}`, { method: "DELETE" });
      setConfirmDelete(false);
      setEditing(null);
      await load();
      onSaved?.();
    } catch (err) {
      setConfirmDelete(false);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const selectRef = useRef(select);
  const load = useCallback(
    () =>
      api<unknown>(endpoint)
        .then((raw) => setRows(selectRef.current ? selectRef.current(raw) : (raw as T[])))
        .catch((e) => setError(errorMessage(e))),
    [endpoint],
  );
  useEffect(() => {
    load();
  }, [load]);

  function open(row: T | "new") {
    setError(null);
    setForm(row === "new" ? defaults : toForm(row));
    setEditing(row);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const isNew = editing === "new";
      await api(isNew ? endpoint : `${endpoint}/${(editing as T).id}`, {
        method: isNew ? "POST" : "PUT",
        body: toPayload(fields, form),
      });
      setEditing(null);
      await load();
      onSaved?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-blue-900">{title}</h2>
        {!ro && (
        <Button onClick={() => open("new")}>+ Nuevo</Button>
        )}
      </div>
      <ErrorBox message={editing ? null : error} />
      <div className="space-y-2">
        {rows.map((r) => (
          <Card key={r.id} className="flex items-center justify-between gap-3 !p-3 text-sm">
            <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
              {columns.map((c) => (
                <div key={c.label} className="min-w-0 truncate">
                  <span className="text-slate-500">{c.label}: </span>
                  {c.render(r)}
                </div>
              ))}
            </div>
            {!ro && (
            <Button variant="secondary" onClick={() => open(r)}>
              Editar
            </Button>
            )}
          </Card>
        ))}
        {rows.length === 0 && <p className="text-sm text-slate-500">Sin registros todavía.</p>}
      </div>

      {editing && (
        <Modal title={editing === "new" ? `Nuevo: ${title}` : `Editar: ${title}`} onClose={() => setEditing(null)}>
          <form onSubmit={save} className="space-y-3">
            {fields.map((f) =>
              f.type === "checkbox" ? (
                <label key={f.key} className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
                  <input type="checkbox" className="h-5 w-5" checked={Boolean(form[f.key])} onChange={(e) => setForm({ ...form, [f.key]: e.target.checked })} />
                  {f.label}
                </label>
              ) : (
                <Field key={f.key} label={f.label} hint={f.hint}>
                  {f.type === "select" ? (
                    <Select required={f.required} value={String(form[f.key] ?? "")} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
                      {!f.required && <option value="">—</option>}
                      {f.required && <option value="" disabled>Selecciona…</option>}
                      {f.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <input
                      className={inputCls}
                      type={f.type}
                      step={f.step}
                      min={f.type === "number" ? "0" : undefined}
                      required={f.required}
                      value={String(form[f.key] ?? "")}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    />
                  )}
                </Field>
              ),
            )}
            <ErrorBox message={error} />
            <Button type="submit" className="w-full" disabled={busy}>
              Guardar
            </Button>
            {deleteConfirm && editing !== "new" && (
              <Button type="button" variant="ghost" className="w-full !text-red-600" disabled={busy} onClick={() => setConfirmDelete(true)}>
                Eliminar
              </Button>
            )}
          </form>
        </Modal>
      )}

      {confirmDelete && editing && editing !== "new" && deleteConfirm && (
        <Dialog title="¿Eliminar?" onClose={() => setConfirmDelete(false)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-700">{deleteConfirm(editing)}</p>
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => setConfirmDelete(false)}>
                Volver
              </Button>
              <Button variant="danger" className="flex-1" disabled={busy} onClick={remove}>
                Sí, eliminar
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
