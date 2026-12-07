"use client";

import { GoogleLogin } from "@react-oauth/google";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ErrorBox, inputCls } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { user, login } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const devLogin = process.env.NEXT_PUBLIC_DEV_LOGIN === "true";

  useEffect(() => {
    if (user) router.replace("/rooms");
  }, [user, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-blue-900 to-blue-700 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-6 text-center">
          <div className="text-2xl font-extrabold text-blue-900">Hostal Deluxe</div>
          <div className="text-blue-700">Miraflores</div>
          <p className="mt-3 text-sm text-slate-500">Inicia sesión con tu cuenta de Google autorizada.</p>
        </div>

        <div className="flex flex-col items-center gap-4">
          <GoogleLogin
            onSuccess={(cred) =>
              login("/api/auth/google", { idToken: cred.credential }).catch((e) => setError(errorMessage(e)))
            }
            onError={() => setError("No se pudo iniciar sesión con Google")}
          />
          <ErrorBox message={error} />

          {devLogin && (
            <form
              className="w-full space-y-2 border-t border-dashed border-slate-300 pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                login("/api/auth/dev", { email }).catch((err) => setError(errorMessage(err)));
              }}
            >
              <p className="text-xs font-semibold text-amber-700">Modo desarrollo</p>
              <input className={inputCls} type="email" placeholder="correo@ejemplo.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <Button className="w-full" type="submit">
                Entrar (dev)
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
