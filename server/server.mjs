// Mural de Novedades RRHH — servidor sin dependencias externas (Node 22+).
// Sirve la app compilada (dist/) y una API JSON con sesiones y contraseñas cifradas.
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || "/data";
const DATA_FILE = path.join(DATA_DIR, "mural.json");
const DIST = process.env.DIST_DIR || path.join(__dirname, "..", "dist");
const COOKIE_SECURE = process.env.COOKIE_SECURE === "true";
const SESSION_HOURS = Number(process.env.SESSION_HOURS || 12);
const COOKIE = "mural_sid";

// ---------------------------------------------------------------- datos
const empty = () => ({ version: 1, people: [], vacations: [], absences: [], events: [] });
let db = empty();

function loadDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) return;
  const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  if (parsed && parsed.version === 1 && Array.isArray(parsed.people)) db = { ...empty(), ...parsed };
  else throw new Error(`Archivo de datos inválido: ${DATA_FILE}`);
}

let writing = Promise.resolve();
function saveDb() {
  const snapshot = JSON.stringify(db, null, 2);
  writing = writing.then(async () => {
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, snapshot, "utf8");
    await fsp.rename(tmp, DATA_FILE);
  });
  return writing;
}

// ---------------------------------------------------------------- contraseñas y sesiones
function hashClave(clave, sal = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(clave, sal, 64).toString("hex");
  return { claveHash: hash, claveSal: sal };
}
function checkClave(person, clave) {
  if (!person?.claveHash || !person?.claveSal) return false;
  const a = Buffer.from(hashClave(clave, person.claveSal).claveHash, "hex");
  const b = Buffer.from(person.claveHash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const sessions = new Map(); // token -> { userId, exp }
function newSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, { userId, exp: Date.now() + SESSION_HOURS * 3600_000 });
  return token;
}
function cookieHeader(token, maxAge) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${COOKIE_SECURE ? "; Secure" : ""}`;
}
function currentUser(req) {
  const m = (req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]+)`));
  if (!m) return null;
  const s = sessions.get(m[1]);
  if (!s || s.exp < Date.now()) { sessions.delete(m[1]); return null; }
  return db.people.find((p) => p.id === s.userId) || null;
}

// Límite simple de intentos de ingreso por IP.
const fails = new Map();
function tooManyFails(ip) {
  const f = fails.get(ip);
  return f && f.count >= 8 && Date.now() - f.first < 10 * 60_000;
}
function noteFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.first > 10 * 60_000) fails.set(ip, { count: 1, first: Date.now() });
  else f.count++;
}

// ---------------------------------------------------------------- validación
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => new HttpError(400, msg);
const str = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const USER = /^[a-z0-9._-]{3,40}$/;

function personFields(body, { requireUser }) {
  const out = {
    nombre: str(body.nombre, 80),
    apellido: str(body.apellido, 80),
    cumple: str(body.cumple, 5),
    telefono: str(body.telefono, 40),
    email: str(body.email, 120).toLowerCase(),
  };
  if (!out.nombre || !out.apellido) throw bad("Completá nombre y apellido.");
  if (out.cumple && !MD.test(out.cumple)) throw bad("Fecha de cumpleaños inválida.");
  if (out.email && !EMAIL.test(out.email)) throw bad("Revisá el mail.");
  if (requireUser) {
    out.username = str(body.username, 40).toLowerCase();
    if (!USER.test(out.username)) throw bad("El usuario debe tener 3 a 40 caracteres: letras minúsculas, números, punto, guion o guion bajo.");
    out.role = body.role === "admin" ? "admin" : "representante";
  }
  return out;
}
function validClave(c, required) {
  if (!c && !required) return null;
  if (typeof c !== "string" || c.length < 8) throw bad("La contraseña debe tener al menos 8 caracteres.");
  return c;
}
function range(body) {
  const desde = str(body.desde, 10), hasta = str(body.hasta, 10);
  if (!ISO.test(desde) || !ISO.test(hasta)) throw bad("Fechas inválidas.");
  if (hasta < desde) throw bad("La fecha hasta no puede ser anterior a desde.");
  return { desde, hasta };
}
const usernameTaken = (u, exceptId) => db.people.some((p) => p.username === u && p.id !== exceptId);
const adminCount = () => db.people.filter((p) => p.role === "admin" && p.claveHash).length;

// ---------------------------------------------------------------- vistas públicas
function publicPerson(p, full) {
  const base = { id: p.id, nombre: p.nombre, apellido: p.apellido, cumple: p.cumple };
  if (!full) return base;
  return { ...base, username: p.username, role: p.role, telefono: p.telefono, email: p.email, tieneClave: !!p.claveHash };
}
function dataFor(user) {
  const admin = user.role === "admin";
  return {
    people: db.people.map((p) => publicPerson(p, admin || p.id === user.id)),
    vacations: db.vacations,
    absences: admin ? db.absences : db.absences.map(({ motivo, ...rest }) => rest),
    events: db.events,
  };
}

// ---------------------------------------------------------------- http
async function readJson(req) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > 100_000) throw new HttpError(413, "Solicitud demasiado grande."); chunks.push(c); }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw bad("JSON inválido."); }
}
function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}

async function api(req, res, url) {
  const method = req.method;
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const [resource, id] = parts;

  // Protección CSRF básica: las escrituras deben venir como JSON desde la misma app.
  if ((method === "POST" || method === "PUT") && !(req.headers["content-type"] || "").includes("application/json"))
    throw new HttpError(415, "Se esperaba JSON.");

  if (resource === "session" && method === "GET") {
    const u = currentUser(req);
    return send(res, 200, { setupNeeded: adminCount() === 0, me: u ? publicPerson(u, true) : null });
  }

  if (resource === "setup" && method === "POST") {
    if (adminCount() > 0) throw new HttpError(409, "La cuenta de administración ya existe.");
    const body = await readJson(req);
    const f = personFields({ ...body, role: "admin" }, { requireUser: true });
    const clave = validClave(body.clave, true);
    const p = { id: crypto.randomUUID(), ...f, role: "admin", ...hashClave(clave) };
    db.people = db.people.filter((x) => x.username !== p.username).concat(p);
    await saveDb();
    return send(res, 201, { me: publicPerson(p, true) }, { "Set-Cookie": cookieHeader(newSession(p.id), SESSION_HOURS * 3600) });
  }

  if (resource === "login" && method === "POST") {
    const ip = req.socket.remoteAddress || "";
    if (tooManyFails(ip)) throw new HttpError(429, "Demasiados intentos. Probá de nuevo en unos minutos.");
    const body = await readJson(req);
    const p = db.people.find((x) => x.username === str(body.username, 40).toLowerCase());
    if (!p || typeof body.clave !== "string" || !checkClave(p, body.clave)) {
      noteFail(ip);
      throw new HttpError(401, "Usuario o contraseña incorrectos.");
    }
    fails.delete(ip);
    return send(res, 200, { me: publicPerson(p, true) }, { "Set-Cookie": cookieHeader(newSession(p.id), SESSION_HOURS * 3600) });
  }

  if (resource === "logout" && method === "POST") {
    const m = (req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]+)`));
    if (m) sessions.delete(m[1]);
    return send(res, 200, { ok: true }, { "Set-Cookie": cookieHeader("", 0) });
  }

  const user = currentUser(req);
  if (!user) throw new HttpError(401, "Tu sesión terminó. Volvé a ingresar.");
  const isAdmin = user.role === "admin";
  const requireAdmin = () => { if (!isAdmin) throw new HttpError(403, "Solo administración puede hacer esto."); };

  if (resource === "data" && method === "GET") return send(res, 200, dataFor(user));

  if (resource === "me" && method === "PUT") {
    const body = await readJson(req);
    const f = personFields(body, { requireUser: false });
    const clave = validClave(body.clave, false);
    Object.assign(user, f, clave ? hashClave(clave) : {});
    await saveDb();
    return send(res, 200, { me: publicPerson(user, true) });
  }

  if (resource === "vacations") {
    if (method === "POST") {
      const body = await readJson(req);
      const personId = isAdmin ? str(body.personId, 60) : user.id;
      if (!db.people.some((p) => p.id === personId)) throw bad("Elegí la persona.");
      const v = { id: crypto.randomUUID(), personId, ...range(body), nota: str(body.nota, 200) };
      db.vacations.push(v); await saveDb();
      return send(res, 201, v);
    }
    if (method === "DELETE" && id) {
      const v = db.vacations.find((x) => x.id === id);
      if (!v) throw new HttpError(404, "No encontrado.");
      if (!isAdmin && v.personId !== user.id) throw new HttpError(403, "Solo podés borrar tus vacaciones.");
      db.vacations = db.vacations.filter((x) => x.id !== id); await saveDb();
      return send(res, 200, { ok: true });
    }
  }

  if (resource === "absences") {
    requireAdmin();
    if (method === "POST") {
      const body = await readJson(req);
      const personId = str(body.personId, 60);
      if (!db.people.some((p) => p.id === personId)) throw bad("Elegí la persona.");
      const a = { id: crypto.randomUUID(), personId, ...range(body), motivo: str(body.motivo, 200) };
      db.absences.push(a); await saveDb();
      return send(res, 201, a);
    }
    if (method === "DELETE" && id) {
      db.absences = db.absences.filter((x) => x.id !== id); await saveDb();
      return send(res, 200, { ok: true });
    }
  }

  if (resource === "events") {
    requireAdmin();
    if (method === "POST" || (method === "PUT" && id)) {
      const body = await readJson(req);
      const fecha = str(body.fecha, 10), titulo = str(body.titulo, 120);
      if (!titulo || !ISO.test(fecha)) throw bad("Completá título y fecha.");
      const e = { id: id || crypto.randomUUID(), titulo, fecha, lugar: str(body.lugar, 120), detalle: str(body.detalle, 1000) };
      if (id) { if (!db.events.some((x) => x.id === id)) throw new HttpError(404, "No encontrado."); db.events = db.events.map((x) => (x.id === id ? e : x)); }
      else db.events.push(e);
      await saveDb();
      return send(res, id ? 200 : 201, e);
    }
    if (method === "DELETE" && id) {
      db.events = db.events.filter((x) => x.id !== id); await saveDb();
      return send(res, 200, { ok: true });
    }
  }

  if (resource === "people") {
    requireAdmin();
    if (method === "POST") {
      const body = await readJson(req);
      const f = personFields(body, { requireUser: true });
      if (usernameTaken(f.username)) throw bad("Ese usuario ya existe.");
      const clave = validClave(body.clave, false);
      const p = { id: crypto.randomUUID(), ...f, claveHash: "", claveSal: "", ...(clave ? hashClave(clave) : {}) };
      db.people.push(p); await saveDb();
      return send(res, 201, publicPerson(p, true));
    }
    const target = db.people.find((p) => p.id === id);
    if (!target) throw new HttpError(404, "No encontrado.");
    if (method === "PUT") {
      const body = await readJson(req);
      const f = personFields(body, { requireUser: true });
      if (usernameTaken(f.username, target.id)) throw bad("Ese usuario ya existe.");
      if (target.role === "admin" && f.role !== "admin" && adminCount() <= 1) throw bad("Tiene que quedar al menos una cuenta de administración.");
      const clave = validClave(body.clave, false);
      Object.assign(target, f, clave ? hashClave(clave) : {});
      await saveDb();
      return send(res, 200, publicPerson(target, true));
    }
    if (method === "DELETE") {
      if (target.id === user.id) throw bad("No podés eliminar tu propia cuenta.");
      db.people = db.people.filter((p) => p.id !== id);
      db.vacations = db.vacations.filter((v) => v.personId !== id);
      db.absences = db.absences.filter((a) => a.personId !== id);
      for (const [t, s] of sessions) if (s.userId === id) sessions.delete(t);
      await saveDb();
      return send(res, 200, { ok: true });
    }
  }

  throw new HttpError(404, "Ruta no encontrada.");
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2", ".ico": "image/x-icon", ".json": "application/json" };
async function serveStatic(req, res, url) {
  let file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  let stat = await fsp.stat(file).catch(() => null);
  if (!stat || stat.isDirectory()) { file = path.join(DIST, "index.html"); stat = await fsp.stat(file).catch(() => null); }
  if (!stat) { res.writeHead(404); return res.end("No se encontró la app compilada."); }
  const immutable = file.includes(`${path.sep}assets${path.sep}`);
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache" });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'");
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname === "/healthz") return send(res, 200, { ok: true });
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
    return await serveStatic(req, res, url);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    if (!res.headersSent) send(res, status, { error: status === 500 ? "Error interno del servidor." : err.message });
  }
});

loadDb();
server.listen(PORT, () => console.log(`Mural RRHH escuchando en el puerto ${PORT} (datos en ${DATA_FILE})`));
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { server.close(); writing.finally(() => process.exit(0)); });
