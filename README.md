# Hostal Deluxe Miraflores · Sistema de gestión

```
backend/    Spring Boot 3 (Java 21) · API REST · JPA · Flyway · JWT · PDF (OpenPDF)
frontend/   Next.js (React, Tailwind) · responsive, pensado primero para celular
render.yaml Configuración del servidor en Render
```

## Funciones

- **Habitaciones**: disponibles (matrimoniales y triples/dobles/personales), ocupadas y otros. Tipos con varias tarifas (por horas o por noche con hora fija de salida) y tarifa personalizada (marcada como *Especial* para el administrador).
- **Ingreso**: DNI (consulta automática del nombre), tarifa, promoción, forma de pago (efectivo con vuelto en efectivo o Yape, Yape o tarjeta). La hora se toma del dispositivo.
- **Habitación ocupada**: productos y horas extra que se pagan en el momento, cada uno con su forma de pago; quitar cargos; cambiar de habitación (10 min, cobra o devuelve la diferencia); cancelar con motivo y devolución.
- **Salida**: exceso de tiempo automático (S/10 la hora, S/5 la media hora, editable), con opción de editarlo o quitarlo.
- **Ventas sueltas**, **lista negra**, **registro** con filtros y detalle por habitación, horas extra y productos, con el nombre de quien hizo cada acción.
- **Caja**: movimientos por forma de pago, vueltos, devoluciones, **recoger caja** (solo administrador), caja inicial y final por turno, efectivo de otros turnos si se cruzan horarios e informe **PDF**.
- **Métricas** (solo administrador): ingresos por día, mes y año (día de operación desde el inicio del primer turno), habitaciones y productos más usados.
- **Turnos**: el trabajador abre su turno al iniciar sesión (desde 1 h antes de su horario) y vence 1 h después si no lo cierra. El administrador puede iniciarlo antes, extenderlo hasta una hora o cerrarlo.

## Acceso del trabajador

El backend lo controla (no depende del frontend). El trabajador solo ve sus propios registros desde que abrió su turno y las habitaciones en curso que faltan cobrar. No ve métricas ni descarga el PDF. Su acceso dura mientras su turno esté abierto.

## Desarrollo local

Requisitos: Java 21, Maven, Node 20+, Docker (o un PostgreSQL local).

```bash
docker compose up -d                # PostgreSQL en el puerto 5432
cd backend
cp .env.example .env                # completar valores
mvn spring-boot:run                 # o: .\start-backend.ps1 con el jar construido
cd ../frontend
cp .env.example .env.local
npm run dev                         # http://localhost:3000
```

Para probar sin Google: `DEV_LOGIN=true` en el backend y `NEXT_PUBLIC_DEV_LOGIN=true` en el frontend. **Nunca en producción.**

## Despliegue en internet

| Pieza | Servicio | Qué se configura |
|---|---|---|
| Base de datos | **Neon** (PostgreSQL) | Crear proyecto en la región más cercana (São Paulo o US East). |
| Servidor | **Render** | *New → Blueprint* con este repositorio (usa `render.yaml`). |
| Página | **Vercel** | *Import project*, carpeta raíz `frontend`. |

### 1. Neon
Crear el proyecto y copiar la conexión. El backend usa formato JDBC con usuario y contraseña aparte:

```
DATABASE_URL      = jdbc:postgresql://<host>/<base>?sslmode=require
DATABASE_USER     = <usuario>
DATABASE_PASSWORD = <contraseña>
```

### 2. Render (servidor)
Variables: las de Neon, `GOOGLE_CLIENT_ID`, `ADMIN_EMAIL` (Gmail del administrador), `CORS_ORIGINS` (dirección de Vercel, p. ej. `https://hostal-deluxe.vercel.app`) y opcional `DNI_API_TOKEN`. `JWT_SECRET` se genera solo y `DEV_LOGIN` queda en `false`. Las tablas se crean solas al iniciar (Flyway).

El plan gratis de Render se duerme tras 15 min sin uso y tarda ~1 min en despertar. Para uso diario del hotel conviene el plan *Starter*.

### 3. Vercel (página)
Variables:

```
NEXT_PUBLIC_API_URL          = https://<servicio>.onrender.com
NEXT_PUBLIC_GOOGLE_CLIENT_ID = <el mismo ID de Google>
NEXT_PUBLIC_DEV_LOGIN        = false
```

### 4. Google Cloud
En el ID de cliente OAuth, agregar la dirección de Vercel en **Orígenes autorizados de JavaScript**.

## Aspectos legales (Perú)

- Datos personales (DNI, nombre): Ley N.° 29733. Informa al cliente la finalidad, guarda solo lo necesario y limita el acceso al personal autorizado.
- La lista negra debe basarse en hechos objetivos y documentados. Evita motivos subjetivos o discriminatorios.
- La consulta de DNI usa un proveedor externo (no RENIEC). Revisa sus términos de uso.
