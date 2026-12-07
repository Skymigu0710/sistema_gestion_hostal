"use client";

import { Children, isValidElement, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface Opt {
  value: string;
  label: React.ReactNode;
  disabled: boolean;
}

interface Props {
  value: string | number;
  /** Misma forma que un <select> nativo: recibe un objeto con target.value. */
  onChange: (e: { target: { value: string } }) => void;
  /** Se declaran con <option>, igual que en un <select>. */
  children: React.ReactNode;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

interface Place {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/** Desplegable propio con lista estilizada (la lista nativa del navegador no se puede personalizar). */
export function Select({ value, onChange, children, required, disabled, className = "", ...rest }: Props) {
  const options: Opt[] = Children.toArray(children)
    .filter(isValidElement)
    .map((el) => {
      const p = el.props as { value?: string | number; disabled?: boolean; children?: React.ReactNode };
      return { value: String(p.value ?? ""), label: p.children, disabled: Boolean(p.disabled) };
    });

  const current = String(value ?? "");
  const selected = options.find((o) => o.value === current);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<Place | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();

  const choose = useCallback(
    (o: Opt) => {
      if (o.disabled) return;
      onChange({ target: { value: o.value } });
      setOpen(false);
      trigger.current?.focus();
    },
    [onChange],
  );

  const openList = () => {
    if (disabled) return;
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const wanted = Math.min(288, options.length * 44 + 8);
    const goUp = below < wanted && above > below;
    setPlace(
      goUp
        ? { left: r.left, width: r.width, bottom: window.innerHeight - r.top + 6, maxHeight: Math.min(288, above) }
        : { left: r.left, width: r.width, top: r.bottom + 6, maxHeight: Math.min(288, below) },
    );
    setActive(Math.max(0, options.findIndex((o) => o.value === current)));
    setOpen(true);
  };

  // Cierra al tocar fuera, al desplazar o al cambiar el tamaño de la pantalla.
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!trigger.current?.contains(t) && !list.current?.contains(t)) setOpen(false);
    };
    const close = (e: Event) => {
      if (e.target instanceof Node && list.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  // Mantiene visible la opción resaltada con el teclado.
  useEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    const step = (dir: 1 | -1) => {
      let i = active;
      for (let n = 0; n < options.length; n++) {
        i = (i + dir + options.length) % options.length;
        if (!options[i].disabled) return i;
      }
      return active;
    };
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(step(1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(step(-1));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (options[active]) choose(options[active]);
    } else if (e.key === "Escape") {
      e.stopPropagation(); // cierra solo la lista, no la ventana que la contiene
      setOpen(false);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  const isPlaceholder = !selected || (selected.value === "" && selected.disabled);

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={rest["aria-label"]}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={`flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-xl border bg-white px-3 py-2 text-left shadow-sm outline-none transition focus-visible:border-blue-600 focus-visible:ring-2 focus-visible:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-60 ${open ? "border-blue-600 ring-2 ring-blue-200" : "border-blue-200 hover:border-blue-400"}`}
      >
        <span className={`min-w-0 flex-1 truncate ${isPlaceholder ? "text-slate-400" : "text-slate-900"}`}>{selected ? selected.label : "Selecciona…"}</span>
        <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-blue-700 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 8l5 5 5-5" />
        </svg>
      </button>

      {/* Para que el formulario siga validando los campos obligatorios */}
      {required && <input tabIndex={-1} aria-hidden required value={current} onChange={() => {}} className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0" />}

      {open &&
        place &&
        createPortal(
          <ul
            ref={list}
            id={listId}
            role="listbox"
            style={{ position: "fixed", left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight }}
            className="z-[100] overflow-y-auto overscroll-contain rounded-xl border border-blue-200 bg-white p-1 shadow-xl shadow-blue-900/15"
          >
            {options.map((o, i) => {
              const isSel = o.value === current;
              return (
                <li
                  key={`${i}-${o.value}`}
                  role="option"
                  aria-selected={isSel}
                  aria-disabled={o.disabled}
                  onMouseEnter={() => !o.disabled && setActive(i)}
                  onClick={() => choose(o)}
                  className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${
                    o.disabled ? "cursor-not-allowed text-slate-300" : i === active ? "bg-blue-50 text-blue-900" : "text-slate-800"
                  } ${isSel ? "font-semibold text-blue-800" : ""}`}
                >
                  <span className="min-w-0 flex-1 whitespace-normal break-words">{o.label}</span>
                  {isSel && (
                    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-blue-700" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M4 10.5l4 4 8-9" />
                    </svg>
                  )}
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </div>
  );
}
