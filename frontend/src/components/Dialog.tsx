"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

/** Ventana flotante centrada (confirmaciones). Se dibuja encima de cualquier otra ventana. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    // En fase de captura para que Escape cierre solo esta ventana y no la que está detrás.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 p-4" onClick={onClose}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl ${wide ? "max-w-md" : "max-w-sm"}`}
      >
        <h2 className="mb-3 text-lg font-bold text-blue-900">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
