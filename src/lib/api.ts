// Tipos compartidos, utilidades de fecha y cliente de la API del servidor.

export type Role = "admin" | "representante";

export interface Person {
  id: string;
  nombre: string;
  apellido: string;
  /** "MM-DD" o vacío */
  cumple: string;
  // Solo visibles para administración o para la propia persona:
  username?: string;
  role?: Role;
  telefono?: string;
  email?: string;
  tieneClave?: boolean;
}
export interface Vacation { id: string; personId: string; desde: string; hasta: string; nota: string }
export interface Absence { id: string; personId: string; desde: string; hasta: string; motivo?: string }
export interface HrEvent { id: string; titulo: string; fecha: string; lugar: string; detalle: string }
export interface MuralData { people: Person[]; vacations: Vacation[]; absences: Absence[]; events: HrEvent[] }

export const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
export const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
export const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function fromIso(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function fullName(p: Person | undefined): string {
  if (!p) return "Persona eliminada";
  return `${p.nombre} ${p.apellido}`.trim() || p.username || "Sin nombre";
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${url}`, {
      method,
      credentials: "same-origin",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "No hay conexión con el servidor.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (json as { error?: string }).error || "Ocurrió un error.");
  return json as T;
}
