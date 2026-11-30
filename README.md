# Mural de Novedades · RRHH Patagonia

Mural interno para RRHH: **cumpleaños, ausencias, vacaciones y eventos importantes** en un calendario mensual, con ingreso por usuario y contraseña y dos perfiles:

| Perfil | Puede |
|---|---|
| **Administración** | Ver y cargar todo: usuarios (perfil y contraseña), datos personales de cualquiera, eventos, ausencias (con motivo) y vacaciones de todos. |
| **Representante** | Cargar y editar sus datos personales (nombre y apellido, cumpleaños, teléfono, mail de la empresa), cargar o borrar sus vacaciones y cambiar su contraseña. Ve el mural (las ausencias sin el motivo). |

Los datos se guardan **en el servidor** (un archivo `mural.json` dentro de un volumen de Docker), así que todo el equipo ve la misma información. Las contraseñas se guardan cifradas (scrypt) y nunca se envían al navegador.

---

## 1. Subirlo a GitHub

**Opción web (sin instalar nada)**
1. En GitHub: **New repository** → nombre `mural-rrhh` → **Private** → *Create repository*.
2. En el repositorio vacío: **uploading an existing file** → arrastrá **todo el contenido** de esta carpeta (incluida la carpeta oculta `.github`) → *Commit changes*.
   > Si tu sistema no muestra la carpeta `.github`, igual podés usar la opción A de Portainer (no la necesita).

**Opción con git**
```bash
cd mural-rrhh
git init -b main
git add .
git commit -m "Mural de Novedades RRHH"
git remote add origin https://github.com/TU_USUARIO_GITHUB/mural-rrhh.git
git push -u origin main
```

## 2. Ponerlo en Portainer

### Opción A — Portainer construye la imagen desde GitHub (recomendada)
1. Portainer → tu entorno → **Stacks** → **+ Add stack**.
2. Nombre: `mural-rrhh` · Build method: **Repository**.
3. Repository URL: `https://github.com/TU_USUARIO_GITHUB/mural-rrhh`
   Repository reference: `refs/heads/main` · Compose path: `docker-compose.yml`
4. Si el repositorio es privado: activá **Authentication** y usá tu usuario de GitHub más un *Personal Access Token* (Settings → Developer settings → Fine-grained token con permiso de lectura de *Contents* sobre ese repositorio).
5. (Opcional) Activá **GitOps updates** para que se actualice solo cuando cambies el repositorio.
6. **Deploy the stack**. La primera vez tarda unos minutos porque compila la app.

### Opción B — Usar la imagen que construye GitHub
Al subir el repositorio, la acción `.github/workflows/docker.yml` publica la imagen en `ghcr.io/TU_USUARIO_GITHUB/mural-rrhh:latest`.
1. En Portainer → **Registries** → agregá `ghcr.io` con tu usuario de GitHub y un token con permiso `read:packages` (si el paquete es privado).
2. **Stacks → Add stack → Web editor** y pegá el contenido de `docker-compose.ghcr.yml` (reemplazando `TU_USUARIO_GITHUB`).

## 3. Primer ingreso
1. Abrí `http://IP_DE_TU_SERVIDOR:8080`.
2. La primera vez pide **crear la cuenta de administración**.
3. En **Usuarios → Nuevo usuario** dá de alta a cada representante con una contraseña inicial (mínimo 8 caracteres) y pasales usuario y contraseña. Cada uno después completa **Mis datos** y puede cambiar su contraseña.

## Configuración

| Variable | Valor por defecto | Para qué |
|---|---|---|
| `PORT` | `3000` | Puerto interno del contenedor. |
| `DATA_DIR` | `/data` | Carpeta donde se guarda `mural.json`. |
| `COOKIE_SECURE` | `false` | Ponelo en `true` cuando lo sirvas con **HTTPS**. |
| `SESSION_HOURS` | `12` | Duración de la sesión. |
| `TZ` | `America/Argentina/Buenos_Aires` | Zona horaria del contenedor. |

## Recomendaciones
- **HTTPS:** si el mural se va a usar fuera de la red interna, publicalo detrás de un proxy con certificado (Nginx Proxy Manager, Traefik o Caddy) y poné `COOKIE_SECURE=true`.
- **Copias de seguridad:** todo está en el volumen `mural-data` (archivo `mural.json`). Hacé copia de ese volumen periódicamente.
- **Reinicios:** al reiniciar el contenedor se cierran las sesiones abiertas (hay que volver a ingresar); los datos no se pierden.
- **Olvido de contraseña:** un administrador la cambia desde **Usuarios → Editar**. Si se pierde la única cuenta de administración, deteniendo el contenedor y borrando `mural.json` el mural vuelve a pedir crearla (se pierden los datos cargados).

## Desarrollo local
```bash
npm install
npm run build
DATA_DIR=./data npm start        # http://localhost:3000
```
