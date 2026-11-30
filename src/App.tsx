import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import {
  CakeIcon, CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, LogOutIcon, PalmtreeIcon,
  PencilIcon, PlusIcon, StarIcon, Trash2Icon, UserXIcon, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import logo from "@/assets/patagonia-logo.jpg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useConfirm } from "@/hooks/use-confirm";
import { cn } from "@/lib/utils";
import { ApiError, MESES, api, fromIso, fullName, pad, toIso, type HrEvent, type MuralData, type Person, type Role } from "@/lib/api";

// ---------------------------------------------------------------- tipos de novedad
type Kind = "cumple" | "vacaciones" | "ausencia" | "evento";
const KINDS: Record<Kind, { label: string; icon: LucideIcon; chip: string; dot: string }> = {
  cumple: { label: "Cumpleaños", icon: CakeIcon, chip: "bg-orange-700 text-white", dot: "bg-orange-700" },
  vacaciones: { label: "Vacaciones", icon: PalmtreeIcon, chip: "bg-sky-700 text-white", dot: "bg-sky-700" },
  ausencia: { label: "Ausencias", icon: UserXIcon, chip: "bg-rose-700 text-white", dot: "bg-rose-700" },
  evento: { label: "Eventos", icon: StarIcon, chip: "bg-violet-700 text-white", dot: "bg-violet-700" },
};
const KIND_ORDER: Kind[] = ["evento", "cumple", "vacaciones", "ausencia"];

interface Entry {
  key: string;
  kind: Kind;
  title: string;
  detail?: string;
}

type View = "mural" | "perfil" | "vacaciones" | "eventos" | "usuarios";

function fmtIso(iso: string, pattern = "d MMM yyyy") {
  return format(fromIso(iso), pattern, { locale: es });
}
function fmtRange(a: string, b: string) {
  return a === b ? fmtIso(a) : `${fmtIso(a, "d MMM")} – ${fmtIso(b)}`;
}
function fmtCumple(md: string) {
  if (!md) return "Sin cargar";
  const [m, d] = md.split("-").map(Number);
  return `${d} de ${MESES[m - 1]}`;
}

function Stripes({ className }: { className?: string }) {
  return (
    <div className={cn("flex h-1.5 w-full", className)} aria-hidden="true">
      <span className="flex-1 bg-violet-800" />
      <span className="flex-1 bg-sky-600" />
      <span className="flex-1 bg-orange-600" />
      <span className="flex-1 bg-sky-600" />
      <span className="flex-1 bg-violet-800" />
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- selectores de fecha
function DatePick({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} variant="outline" className="justify-start font-normal">
          <CalendarDaysIcon aria-hidden="true" />
          {value ? fmtIso(value, "d 'de' MMMM yyyy") : "Elegir fecha"}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          locale={es}
          weekStartsOn={1}
          selected={value ? fromIso(value) : undefined}
          defaultMonth={value ? fromIso(value) : undefined}
          onSelect={(d) => {
            if (d) onChange(toIso(d));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function RangePick({ id, value, onChange }: { id: string; value: DateRange | undefined; onChange: (v: DateRange | undefined) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button id={id} variant="outline" className="justify-start font-normal">
          <CalendarDaysIcon aria-hidden="true" />
          {value?.from
            ? fmtRange(toIso(value.from), toIso(value.to ?? value.from))
            : "Elegir desde – hasta"}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar mode="range" locale={es} weekStartsOn={1} numberOfMonths={2} selected={value} onSelect={onChange} />
      </PopoverContent>
    </Popover>
  );
}

function CumplePick({ idPrefix, value, onChange }: { idPrefix: string; value: string; onChange: (v: string) => void }) {
  const [m, d] = value ? value.split("-") : ["", ""];
  const set = (mm: string, dd: string) => onChange(mm && dd ? `${mm}-${dd}` : mm ? `${mm}-01` : "");
  return (
    <div className="flex gap-2">
      <NativeSelect id={`${idPrefix}-dia`} aria-label="Día de cumpleaños" value={d} onChange={(e) => set(m || "01", e.target.value)}>
        <NativeSelectOption value="">Día</NativeSelectOption>
        {Array.from({ length: 31 }, (_, i) => (
          <NativeSelectOption key={i} value={pad(i + 1)}>{i + 1}</NativeSelectOption>
        ))}
      </NativeSelect>
      <NativeSelect id={`${idPrefix}-mes`} aria-label="Mes de cumpleaños" value={m} onChange={(e) => set(e.target.value, d || "01")}>
        <NativeSelectOption value="">Mes</NativeSelectOption>
        {MESES.map((mes, i) => (
          <NativeSelectOption key={mes} value={pad(i + 1)}>{mes}</NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

// ---------------------------------------------------------------- acceso
// ---------------------------------------------------------------- acceso
function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid h-full min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between bg-neutral-950 p-10 text-white lg:flex">
        <img src={logo} alt="Patagonia — There every step of the way." className="w-full max-w-xl rounded-md" />
        <div className="space-y-3">
          <p className="font-serif text-3xl leading-tight">Mural de Novedades</p>
          <ul className="flex flex-wrap gap-2 text-sm">
            {KIND_ORDER.map((k) => {
              const Icon = KINDS[k].icon;
              return (
                <li key={k} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1", KINDS[k].chip)}>
                  <Icon className="size-3.5" aria-hidden="true" /> {KINDS[k].label}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="flex flex-col">
        <div className="bg-neutral-950 p-4 lg:hidden">
          <img src={logo} alt="Patagonia — There every step of the way." className="mx-auto h-28 w-auto rounded" />
        </div>
        <Stripes />
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-sm space-y-6">
            <h1 className="text-2xl font-semibold">{title}</h1>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

function useSubmit() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<void>) {
    setError(""); setBusy(true);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Ocurrió un error."); }
    finally { setBusy(false); }
  }
  return { error, setError, busy, run };
}

function SetupAdmin({ onDone }: { onDone: (me: Person) => void }) {
  const [f, setF] = useState({ username: "", nombre: "", apellido: "", email: "", clave: "", clave2: "" });
  const { error, setError, busy, run } = useSubmit();
  const up = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (f.clave !== f.clave2) return setError("Las contraseñas no coinciden.");
    run(async () => {
      const r = await api<{ me: Person }>("POST", "setup", { username: f.username, nombre: f.nombre, apellido: f.apellido, email: f.email, clave: f.clave });
      onDone(r.me);
    });
  }
  return (
    <AuthFrame title="Crear cuenta de administración">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <Field id="s-user" label="Usuario"><Input id="s-user" autoComplete="username" value={f.username} onChange={up("username")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="s-nom" label="Nombre"><Input id="s-nom" value={f.nombre} onChange={up("nombre")} /></Field>
          <Field id="s-ape" label="Apellido"><Input id="s-ape" value={f.apellido} onChange={up("apellido")} /></Field>
        </div>
        <Field id="s-mail" label="Mail de la empresa"><Input id="s-mail" type="email" value={f.email} onChange={up("email")} /></Field>
        <Field id="s-c1" label="Contraseña (mínimo 8 caracteres)"><Input id="s-c1" type="password" autoComplete="new-password" value={f.clave} onChange={up("clave")} /></Field>
        <Field id="s-c2" label="Repetir contraseña"><Input id="s-c2" type="password" autoComplete="new-password" value={f.clave2} onChange={up("clave2")} /></Field>
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        <Button type="submit" disabled={busy}>Crear y entrar</Button>
      </form>
    </AuthFrame>
  );
}

function Login({ onDone }: { onDone: (me: Person) => void }) {
  const [user, setUser] = useState("");
  const [clave, setClave] = useState("");
  const { error, busy, run } = useSubmit();
  function submit(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      const r = await api<{ me: Person }>("POST", "login", { username: user, clave });
      onDone(r.me);
    });
  }
  return (
    <AuthFrame title="Ingresar">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <Field id="l-user" label="Usuario"><Input id="l-user" autoComplete="username" value={user} onChange={(e) => setUser(e.target.value)} /></Field>
        <Field id="l-pass" label="Contraseña"><Input id="l-pass" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        <Button type="submit" disabled={busy}>Entrar</Button>
      </form>
    </AuthFrame>
  );
}

// ---------------------------------------------------------------- mural (calendario)
function entriesFor(data: MuralData, iso: string, isAdmin: boolean): Entry[] {
  const md = iso.slice(5);
  const byId = new Map(data.people.map((p) => [p.id, p]));
  const out: Entry[] = [];
  for (const e of data.events) if (e.fecha === iso) out.push({ key: e.id, kind: "evento", title: e.titulo, detail: [e.lugar, e.detalle].filter(Boolean).join(" · ") });
  for (const p of data.people) if (p.cumple === md) out.push({ key: `c-${p.id}`, kind: "cumple", title: fullName(p) });
  for (const v of data.vacations) if (v.desde <= iso && iso <= v.hasta) out.push({ key: v.id, kind: "vacaciones", title: fullName(byId.get(v.personId)), detail: `${fmtRange(v.desde, v.hasta)}${v.nota ? ` · ${v.nota}` : ""}` });
  for (const a of data.absences) if (a.desde <= iso && iso <= a.hasta) out.push({ key: a.id, kind: "ausencia", title: fullName(byId.get(a.personId)), detail: isAdmin && a.motivo ? `${fmtRange(a.desde, a.hasta)} · ${a.motivo}` : fmtRange(a.desde, a.hasta) });
  return out;
}

function MuralView({ data, isAdmin }: { data: MuralData; isAdmin: boolean }) {
  const today = toIso(new Date());
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selected, setSelected] = useState(today);
  const [hidden, setHidden] = useState<Set<Kind>>(new Set());

  const cells = useMemo(() => {
    const first = new Date(month);
    const lead = (first.getDay() + 6) % 7; // lunes primero
    const start = new Date(first); start.setDate(1 - lead);
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    const total = Math.ceil((lead + last.getDate()) / 7) * 7;
    return Array.from({ length: total }, (_, i) => {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const iso = toIso(d);
      return { iso, day: d.getDate(), inMonth: d.getMonth() === month.getMonth(), entries: entriesFor(data, iso, isAdmin).filter((e) => !hidden.has(e.kind)) };
    });
  }, [month, data, isAdmin, hidden]);

  const selEntries = entriesFor(data, selected, isAdmin).filter((e) => !hidden.has(e.kind));
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const toggle = (k: Kind) => { const s = new Set(hidden); if (s.has(k)) s.delete(k); else s.add(k); setHidden(s); };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section aria-labelledby="mes-titulo" className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 id="mes-titulo" className="mr-auto text-xl font-semibold capitalize">{format(month, "MMMM yyyy", { locale: es })}</h2>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Mostrar tipos de novedad">
            {KIND_ORDER.map((k) => {
              const Icon = KINDS[k].icon; const on = !hidden.has(k);
              return (
                <Button key={k} size="sm" variant="outline" aria-pressed={on} onClick={() => toggle(k)} className={cn(!on && "line-through")}>
                  <span className={cn("size-2.5 rounded-full", on ? KINDS[k].dot : "bg-transparent ring-1 ring-foreground")} aria-hidden="true" />
                  <Icon aria-hidden="true" /> {KINDS[k].label}
                </Button>
              );
            })}
          </div>
          <div className="flex items-center gap-1">
            <Button size="icon-sm" variant="outline" aria-label="Mes anterior" onClick={() => shift(-1)}><ChevronLeftIcon aria-hidden="true" /></Button>
            <Button size="sm" variant="outline" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(today); }}>Hoy</Button>
            <Button size="icon-sm" variant="outline" aria-label="Mes siguiente" onClick={() => shift(1)}><ChevronRightIcon aria-hidden="true" /></Button>
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border">
          <div className="grid grid-cols-7 border-b bg-muted text-xs font-medium" aria-hidden="true">
            {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => <div key={d} className="px-2 py-1.5">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((c) => {
              const isSel = c.iso === selected; const isToday = c.iso === today;
              return (
                <button
                  key={c.iso}
                  type="button"
                  onClick={() => setSelected(c.iso)}
                  aria-pressed={isSel}
                  aria-label={`${fmtIso(c.iso, "EEEE d 'de' MMMM")}${isToday ? ", hoy" : ""}: ${c.entries.length ? c.entries.map((e) => `${KINDS[e.kind].label} ${e.title}`).join(", ") : "sin novedades"}`}
                  className={cn(
                    "flex min-h-24 flex-col gap-1 border-r border-b p-1.5 text-left align-top transition-colors last:border-r-0 hover:bg-muted/60 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring sm:min-h-28",
                    !c.inMonth && "bg-muted/40",
                    isSel && "ring-2 ring-inset ring-primary",
                  )}
                >
                  <span className={cn("inline-flex size-6 items-center justify-center rounded-full text-xs font-medium", isToday && "bg-primary text-primary-foreground", !c.inMonth && !isToday && "text-muted-foreground")}>{c.day}</span>
                  {c.entries.slice(0, 3).map((e) => {
                    const Icon = KINDS[e.kind].icon;
                    return (
                      <span key={e.key} className={cn("flex items-center gap-1 truncate rounded px-1.5 py-0.5 text-[11px] leading-tight", KINDS[e.kind].chip)}>
                        <Icon className="size-3 shrink-0" aria-hidden="true" /><span className="truncate">{e.title}</span>
                      </span>
                    );
                  })}
                  {c.entries.length > 3 && <span className="text-[11px] font-medium">+{c.entries.length - 3} más</span>}
                </button>
              );
            })}
          </div>
        </div>
      </section>
      <aside aria-labelledby="dia-titulo" className="space-y-3">
        <h2 id="dia-titulo" className="text-lg font-semibold first-letter:uppercase">{fmtIso(selected, "EEEE d 'de' MMMM")}</h2>
        <div aria-live="polite">
          {selEntries.length === 0 ? (
            <p className="text-sm">Sin novedades para este día.</p>
          ) : (
            <ul className="space-y-2">
              {selEntries.map((e) => {
                const Icon = KINDS[e.kind].icon;
                return (
                  <li key={e.key} className="flex gap-3 rounded-lg border bg-card p-3">
                    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", KINDS[e.kind].chip)}><Icon className="size-4" aria-hidden="true" /></span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide">{KINDS[e.kind].label}</p>
                      <p className="font-medium">{e.title}</p>
                      {e.detail && <p className="text-sm">{e.detail}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- perfil
interface ProfileValues { id: string; username: string; role: Role; nombre: string; apellido: string; cumple: string; telefono: string; email: string }
const toValues = (p: Person): ProfileValues => ({
  id: p.id, username: p.username ?? "", role: p.role ?? "representante", nombre: p.nombre, apellido: p.apellido,
  cumple: p.cumple, telefono: p.telefono ?? "", email: p.email ?? "",
});

function ProfileForm({ person, onSave, showAdminFields }: {
  person: Person;
  onSave: (p: ProfileValues, nuevaClave: string) => Promise<void>;
  showAdminFields: boolean;
}) {
  const [f, setF] = useState(() => toValues(person));
  const [clave, setClave] = useState("");
  const { error, busy, run } = useSubmit();
  useEffect(() => setF(toValues(person)), [person]);
  const up = (k: keyof ProfileValues) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  function submit(e: FormEvent) {
    e.preventDefault();
    run(async () => { await onSave(f, clave); setClave(""); });
  }
  const p = f.id || "nuevo";
  return (
    <form onSubmit={submit} className="grid max-w-xl gap-4" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <Field id={`${p}-nom`} label="Nombre"><Input id={`${p}-nom`} value={f.nombre} onChange={up("nombre")} /></Field>
        <Field id={`${p}-ape`} label="Apellido"><Input id={`${p}-ape`} value={f.apellido} onChange={up("apellido")} /></Field>
      </div>
      <Field id={`${p}-cumple-dia`} label="Fecha de cumpleaños"><CumplePick idPrefix={`${p}-cumple`} value={f.cumple} onChange={(v) => setF({ ...f, cumple: v })} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${p}-tel`} label="Teléfono"><Input id={`${p}-tel`} type="tel" value={f.telefono} onChange={up("telefono")} /></Field>
        <Field id={`${p}-mail`} label="Mail de la empresa"><Input id={`${p}-mail`} type="email" value={f.email} onChange={up("email")} /></Field>
      </div>
      {showAdminFields && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id={`${p}-user`} label="Usuario"><Input id={`${p}-user`} autoComplete="off" value={f.username} onChange={up("username")} /></Field>
          <Field id={`${p}-rol`} label="Perfil">
            <NativeSelect id={`${p}-rol`} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} className="w-full">
              <NativeSelectOption value="representante">Representante</NativeSelectOption>
              <NativeSelectOption value="admin">Administración</NativeSelectOption>
            </NativeSelect>
          </Field>
        </div>
      )}
      <Field id={`${p}-clave`} label={showAdminFields ? "Nueva contraseña (mínimo 8; dejar vacío para no cambiarla)" : "Cambiar mi contraseña (opcional, mínimo 8)"}>
        <Input id={`${p}-clave`} type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} />
      </Field>
      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      <div><Button type="submit" disabled={busy}>Guardar datos</Button></div>
    </form>
  );
}

// ---------------------------------------------------------------- vacaciones y ausencias
function RangeList({ kind, title, rows, people, canDelete, onDelete }: {
  kind: Kind; title: string;
  rows: { id: string; personId: string; desde: string; hasta: string; texto: string }[];
  people: Person[]; canDelete: (personId: string) => boolean; onDelete: (id: string) => void;
}) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const sorted = [...rows].sort((a, b) => a.desde.localeCompare(b.desde));
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <caption className="sr-only">{title}</caption>
        <TableHeader>
          <TableRow><TableHead scope="col">Persona</TableHead><TableHead scope="col">Fechas</TableHead><TableHead scope="col">{kind === "ausencia" ? "Motivo" : "Nota"}</TableHead><TableHead scope="col"><span className="sr-only">Acciones</span></TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {sorted.length === 0 && <TableRow><TableCell colSpan={4}>Sin registros.</TableCell></TableRow>}
          {sorted.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">{fullName(byId.get(r.personId))}</TableCell>
              <TableCell>{fmtRange(r.desde, r.hasta)}</TableCell>
              <TableCell>{r.texto}</TableCell>
              <TableCell className="text-right">
                {canDelete(r.personId) && (
                  <Button size="icon-sm" variant="ghost" aria-label={`Eliminar registro de ${fullName(byId.get(r.personId))}, ${fmtRange(r.desde, r.hasta)}`} onClick={() => onDelete(r.id)}><Trash2Icon aria-hidden="true" /></Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function RangeForm({ idPrefix, label, textLabel, people, fixedPersonId, onAdd }: {
  idPrefix: string; label: string; textLabel: string; people: Person[]; fixedPersonId?: string;
  onAdd: (personId: string, desde: string, hasta: string, texto: string) => void;
}) {
  const [personId, setPersonId] = useState(fixedPersonId ?? "");
  const [range, setRange] = useState<DateRange | undefined>();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    const who = fixedPersonId ?? personId;
    if (!who) return setError("Elegí la persona.");
    if (!range?.from) return setError("Elegí las fechas.");
    onAdd(who, toIso(range.from), toIso(range.to ?? range.from), texto.trim());
    setRange(undefined); setTexto(""); setError("");
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4" noValidate>
      {!fixedPersonId && (
        <Field id={`${idPrefix}-p`} label="Persona">
          <NativeSelect id={`${idPrefix}-p`} value={personId} onChange={(e) => setPersonId(e.target.value)}>
            <NativeSelectOption value="">Elegir…</NativeSelectOption>
            {people.map((p) => <NativeSelectOption key={p.id} value={p.id}>{fullName(p)}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
      )}
      <Field id={`${idPrefix}-r`} label="Desde – hasta"><RangePick id={`${idPrefix}-r`} value={range} onChange={setRange} /></Field>
      <Field id={`${idPrefix}-t`} label={textLabel}><Input id={`${idPrefix}-t`} className="w-56" value={texto} onChange={(e) => setTexto(e.target.value)} /></Field>
      <Button type="submit"><PlusIcon aria-hidden="true" /> {label}</Button>
      {error && <p role="alert" className="w-full text-sm font-medium text-destructive">{error}</p>}
    </form>
  );
}

// ---------------------------------------------------------------- eventos
function EventDialog({ open, onOpenChange, initial, onSave }: {
  open: boolean; onOpenChange: (o: boolean) => void;
  initial: { id: string; titulo: string; fecha: string; lugar: string; detalle: string } | null;
  onSave: (e: { id: string; titulo: string; fecha: string; lugar: string; detalle: string }) => void;
}) {
  const [f, setF] = useState(initial ?? { id: "", titulo: "", fecha: "", lugar: "", detalle: "" });
  const [error, setError] = useState("");
  useEffect(() => { setF(initial ?? { id: "", titulo: "", fecha: "", lugar: "", detalle: "" }); setError(""); }, [initial, open]);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.titulo.trim() || !f.fecha) return setError("Completá título y fecha.");
    onSave({ ...f, titulo: f.titulo.trim() });
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{initial ? "Editar evento" : "Nuevo evento"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <Field id="ev-t" label="Título"><Input id="ev-t" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="ev-f" label="Fecha"><DatePick id="ev-f" value={f.fecha} onChange={(v) => setF({ ...f, fecha: v })} /></Field>
            <Field id="ev-l" label="Lugar"><Input id="ev-l" value={f.lugar} onChange={(e) => setF({ ...f, lugar: e.target.value })} /></Field>
          </div>
          <Field id="ev-d" label="Detalle"><Textarea id="ev-d" value={f.detalle} onChange={(e) => setF({ ...f, detalle: e.target.value })} /></Field>
          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
          <DialogFooter><Button type="submit">Guardar evento</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- aplicación
const EMPTY: MuralData = { people: [], vacations: [], absences: [], events: [] };

export function App() {
  const [session, setSession] = useState<{ loading: boolean; setupNeeded: boolean; me: Person | null; error: string }>({ loading: true, setupNeeded: false, me: null, error: "" });
  const [data, setData] = useState<MuralData>(EMPTY);
  const [view, setView] = useState<View>("mural");
  const [editing, setEditing] = useState<Person | null>(null);
  const [eventDlg, setEventDlg] = useState<{ open: boolean; initial: HrEvent | null }>({ open: false, initial: null });
  const [loadError, setLoadError] = useState("");
  const confirm = useConfirm();

  const loadSession = useCallback(async () => {
    try {
      const r = await api<{ setupNeeded: boolean; me: Person | null }>("GET", "session");
      setSession({ loading: false, error: "", ...r });
    } catch (e) {
      setSession({ loading: false, setupNeeded: false, me: null, error: e instanceof Error ? e.message : "Error" });
    }
  }, []);

  const reload = useCallback(async () => {
    try {
      setData(await api<MuralData>("GET", "data"));
      setLoadError("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return setSession((s) => ({ ...s, me: null }));
      setLoadError(e instanceof Error ? e.message : "No se pudieron cargar los datos.");
    }
  }, []);

  useEffect(() => { loadSession(); }, [loadSession]);
  const me = session.me;
  useEffect(() => {
    if (!me) return;
    reload();
    const t = window.setInterval(reload, 60_000);
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [me?.id, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Ejecuta una escritura en el servidor, avisa el resultado y recarga. */
  async function act(fn: () => Promise<unknown>, okMsg: string): Promise<void> {
    try {
      await fn();
      toast.success(okMsg);
      await reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setSession((s) => ({ ...s, me: null }));
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
      throw e;
    }
  }
  const quiet = (p: Promise<void>) => { p.catch(() => undefined); };

  if (session.loading) return <p className="p-6">Cargando…</p>;
  if (session.error)
    return (
      <div className="p-6">
        <Alert variant="destructive"><AlertDescription>{session.error}</AlertDescription></Alert>
        <Button className="mt-4" onClick={loadSession}>Reintentar</Button>
      </div>
    );
  if (session.setupNeeded && !me) return <SetupAdmin onDone={(m) => setSession({ loading: false, setupNeeded: false, me: m, error: "" })} />;
  if (!me) return <Login onDone={(m) => { setSession({ loading: false, setupNeeded: false, me: m, error: "" }); setView("mural"); }} />;

  const isAdmin = me.role === "admin";

  async function logout() {
    try { await api("POST", "logout", {}); } catch { /* igual se cierra localmente */ }
    setData(EMPTY);
    setSession({ loading: false, setupNeeded: false, me: null, error: "" });
  }

  async function saveMe(v: { nombre: string; apellido: string; cumple: string; telefono: string; email: string }, clave: string) {
    await act(async () => {
      const r = await api<{ me: Person }>("PUT", "me", { ...v, clave: clave || undefined });
      setSession((s) => ({ ...s, me: r.me }));
    }, "Datos guardados");
  }

  async function savePerson(v: { id: string } & Record<string, unknown>, clave: string) {
    const body = { ...v, clave: clave || undefined };
    await act(() => (v.id ? api("PUT", `people/${v.id}`, body) : api("POST", "people", body)), v.id ? "Datos guardados" : "Usuario creado");
    setEditing(null);
  }

  async function deletePerson(p: Person) {
    if (p.id === me!.id) return void toast.error("No podés eliminar tu propia cuenta.");
    const ok = await confirm({ title: `¿Eliminar a ${fullName(p)}?`, description: "También se borran sus vacaciones y ausencias.", confirmLabel: "Eliminar", destructive: true });
    if (ok) quiet(act(() => api("DELETE", `people/${p.id}`), "Usuario eliminado"));
  }

  const nav: { id: View; label: string }[] = [
    { id: "mural", label: "Mural" },
    { id: "perfil", label: "Mis datos" },
    { id: "vacaciones", label: isAdmin ? "Vacaciones y ausencias" : "Mis vacaciones" },
    ...(isAdmin ? [{ id: "eventos" as View, label: "Eventos" }, { id: "usuarios" as View, label: "Usuarios" }] : []),
  ];
  const blankPerson: Person = { id: "", username: "", role: "representante", nombre: "", apellido: "", cumple: "", telefono: "", email: "" };

  return (
    <div className="flex h-full flex-col">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded focus:bg-background focus:p-2">Ir al contenido</a>
      <header className="bg-neutral-950 text-white">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 sm:px-6">
          <img src={logo} alt="Patagonia" className="h-12 w-auto rounded-sm" />
          <p className="font-serif text-xl">Mural de Novedades</p>
          <nav aria-label="Secciones" className="order-last flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
            {nav.map((n) => (
              <button key={n.id} type="button" aria-current={view === n.id ? "page" : undefined} onClick={() => setView(n.id)}
                className={cn("whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-white", view === n.id ? "bg-white text-neutral-950" : "text-white hover:bg-white/15")}>
                {n.label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span>{fullName(me)} · {isAdmin ? "Administración" : "Representante"}</span>
            <Button size="sm" variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/15 hover:text-white" onClick={logout}>
              <LogOutIcon aria-hidden="true" /> Salir
            </Button>
          </div>
        </div>
        <Stripes />
      </header>

      <div id="contenido" tabIndex={-1} className="flex-1 space-y-6 p-4 outline-none sm:p-6">
        {loadError && <Alert variant="destructive"><AlertDescription>{loadError}</AlertDescription></Alert>}

        {view === "mural" && <MuralView data={data} isAdmin={isAdmin} />}

        {view === "perfil" && (
          <section aria-labelledby="perfil-t" className="space-y-4">
            <h2 id="perfil-t" className="text-xl font-semibold">Mis datos</h2>
            <ProfileForm person={me} showAdminFields={false} onSave={(v, c) => saveMe(v, c)} />
          </section>
        )}

        {view === "vacaciones" && (
          <section aria-labelledby="vac-t" className="space-y-4">
            <h2 id="vac-t" className="text-xl font-semibold">{isAdmin ? "Vacaciones" : "Mis vacaciones"}</h2>
            <RangeForm idPrefix="vac" label="Cargar vacaciones" textLabel="Nota" people={data.people} fixedPersonId={isAdmin ? undefined : me.id}
              onAdd={(personId, desde, hasta, nota) => quiet(act(() => api("POST", "vacations", { personId, desde, hasta, nota }), "Vacaciones cargadas"))} />
            <RangeList kind="vacaciones" title="Vacaciones cargadas" people={data.people}
              rows={data.vacations.filter((v) => isAdmin || v.personId === me.id).map((v) => ({ ...v, texto: v.nota }))}
              canDelete={(pid) => isAdmin || pid === me.id}
              onDelete={(id) => quiet(act(() => api("DELETE", `vacations/${id}`), "Vacaciones eliminadas"))} />
            {isAdmin && (
              <>
                <h2 className="pt-4 text-xl font-semibold">Ausencias</h2>
                <RangeForm idPrefix="aus" label="Cargar ausencia" textLabel="Motivo" people={data.people}
                  onAdd={(personId, desde, hasta, motivo) => quiet(act(() => api("POST", "absences", { personId, desde, hasta, motivo }), "Ausencia cargada"))} />
                <RangeList kind="ausencia" title="Ausencias cargadas" people={data.people}
                  rows={data.absences.map((a) => ({ ...a, texto: a.motivo ?? "" }))} canDelete={() => true}
                  onDelete={(id) => quiet(act(() => api("DELETE", `absences/${id}`), "Ausencia eliminada"))} />
              </>
            )}
          </section>
        )}

        {view === "eventos" && isAdmin && (
          <section aria-labelledby="ev-tt" className="space-y-4">
            <div className="flex items-center gap-3">
              <h2 id="ev-tt" className="mr-auto text-xl font-semibold">Eventos importantes</h2>
              <Button onClick={() => setEventDlg({ open: true, initial: null })}><PlusIcon aria-hidden="true" /> Nuevo evento</Button>
            </div>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data.events.length === 0 && <li>Sin eventos cargados.</li>}
              {[...data.events].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((e) => (
                <li key={e.id} className="flex gap-3 rounded-lg border bg-card p-4">
                  <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-md bg-violet-700 py-1 text-white">
                    <span className="text-xl font-semibold leading-none">{fmtIso(e.fecha, "d")}</span>
                    <span className="text-xs uppercase">{fmtIso(e.fecha, "MMM")}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{e.titulo}</p>
                    {e.lugar && <p className="text-sm">{e.lugar}</p>}
                    {e.detalle && <p className="text-sm">{e.detalle}</p>}
                  </div>
                  <div className="flex flex-col">
                    <Button size="icon-sm" variant="ghost" aria-label={`Editar ${e.titulo}`} onClick={() => setEventDlg({ open: true, initial: e })}><PencilIcon aria-hidden="true" /></Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Eliminar ${e.titulo}`} onClick={async () => {
                      if (await confirm({ title: `¿Eliminar "${e.titulo}"?`, confirmLabel: "Eliminar", destructive: true }))
                        quiet(act(() => api("DELETE", `events/${e.id}`), "Evento eliminado"));
                    }}><Trash2Icon aria-hidden="true" /></Button>
                  </div>
                </li>
              ))}
            </ul>
            <EventDialog open={eventDlg.open} initial={eventDlg.initial} onOpenChange={(o) => setEventDlg({ ...eventDlg, open: o })}
              onSave={(ev) => quiet(act(() => (ev.id ? api("PUT", `events/${ev.id}`, ev) : api("POST", "events", ev)), "Evento guardado").then(() => setEventDlg({ open: false, initial: null })))} />
          </section>
        )}

        {view === "usuarios" && isAdmin && (
          <section aria-labelledby="us-t" className="space-y-4">
            <div className="flex items-center gap-3">
              <h2 id="us-t" className="mr-auto text-xl font-semibold">Usuarios <span className="text-base font-normal">({data.people.length})</span></h2>
              <Button onClick={() => setEditing(blankPerson)}><PlusIcon aria-hidden="true" /> Nuevo usuario</Button>
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <caption className="sr-only">Usuarios del mural</caption>
                <TableHeader>
                  <TableRow>
                    {["Nombre y apellido", "Usuario", "Perfil", "Cumpleaños", "Teléfono", "Mail", "Acceso"].map((h) => <TableHead key={h} scope="col">{h}</TableHead>)}
                    <TableHead scope="col"><span className="sr-only">Acciones</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.people.length === 0 && <TableRow><TableCell colSpan={8}>Sin usuarios.</TableCell></TableRow>}
                  {[...data.people].sort((a, b) => fullName(a).localeCompare(fullName(b))).map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-medium">{fullName(p)}</TableCell>
                      <TableCell>{p.username}</TableCell>
                      <TableCell>{p.role === "admin" ? "Administración" : "Representante"}</TableCell>
                      <TableCell>{fmtCumple(p.cumple)}</TableCell>
                      <TableCell className="whitespace-nowrap">{p.telefono || "—"}</TableCell>
                      <TableCell>{p.email || "—"}</TableCell>
                      <TableCell>
                        {p.tieneClave
                          ? <Badge className="bg-green-700 text-white">Habilitado</Badge>
                          : <Badge variant="outline" className="border-amber-700 text-foreground"><span className="mr-1 size-2 rounded-full bg-amber-600" aria-hidden="true" />Sin contraseña</Badge>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <Button size="icon-sm" variant="ghost" aria-label={`Editar ${fullName(p)}`} onClick={() => setEditing(p)}><PencilIcon aria-hidden="true" /></Button>
                        <Button size="icon-sm" variant="ghost" aria-label={`Eliminar ${fullName(p)}`} onClick={() => deletePerson(p)}><Trash2Icon aria-hidden="true" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
              <DialogContent className="sm:max-w-2xl">
                <DialogHeader><DialogTitle>{editing?.id ? `Editar ${fullName(editing)}` : "Nuevo usuario"}</DialogTitle></DialogHeader>
                {editing && <ProfileForm person={editing} showAdminFields onSave={(v, c) => savePerson({ ...v }, c)} />}
              </DialogContent>
            </Dialog>
          </section>
        )}
      </div>
    </div>
  );
}
