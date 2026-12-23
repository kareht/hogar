# Nuestro hogar — guía de puesta en marcha (coste: 0 €)

Hacen falta unos **20 minutos, una sola vez, desde un ordenador** (los avisos diarios del paso 7 son opcionales y llevan otros 10).
Después, la app se abre desde el móvil de los dos como cualquier otra app.

**Qué se usa (todo gratis, sin tarjeta):**
- **Firebase (plan Spark)**: guarda los datos y los sincroniza al instante entre los dos móviles.
- **GitHub Pages + GitHub Actions**: alojan la app (repositorio público) y envían los avisos diarios.
- **Open Food Facts**: base de datos libre para reconocer productos al escanear su código de barras.

---

## Paso 1 · Crear el proyecto en Firebase
1. Entra en https://console.firebase.google.com con tu cuenta de Google. Necesitas **dos cuentas de Google**: la tuya y la de tu pareja.
2. **Crear un proyecto** → ponle un nombre (p. ej. `hogar`) → desactiva Google Analytics → Crear.
3. Si te ofrece cambiar de plan, **deja el plan Spark (gratuito)**. No añadas tarjeta.

## Paso 2 · Base de datos y reglas
1. Menú izquierdo → **Compilación / Build → Firestore Database → Crear base de datos**.
2. Ubicación: una de Europa (p. ej. `eur3`). Modo: **producción**. Crear.
3. Pestaña **Reglas** → borra lo que haya y pega el contenido del archivo `firestore.rules`.
4. **Antes de publicar**, cambia `TU-CORREO@gmail.com` y `CORREO-DE-TU-PAREJA@gmail.com` por vuestros dos correos de Google, **en minúsculas**. Solo esas dos cuentas podrán entrar.
5. **Publicar**. Para añadir o cambiar un correo más adelante, edita la lista y vuelve a publicar.

## Paso 3 · Activar el acceso con Google
Cada móvil entra con una cuenta de Google. Google solo confirma quién eres (nombre y correo); la app no ve tus contactos, correos ni archivos.
1. Menú izquierdo → **Seguridad → Authentication → Comenzar**.
2. Pestaña **Método de acceso** → **Google** → activa **Habilitar**.
3. **Nombre del proyecto de cara al público**: `Nuestro hogar`. **Correo de asistencia**: elige el tuyo.
4. **Guardar**. Debe verse *Google · Habilitado*. Si ofrece pasar a *Identity Platform*, no lo aceptes.

## Paso 4 · Copiar la configuración
1. Rueda ⚙️ → **Configuración del proyecto** → sección **Tus apps** → icono **Web `</>`**.
2. Apodo `hogar`, **sin** marcar Firebase Hosting → Registrar app.
3. Copia el bloque `firebaseConfig = { ... }` que aparece.
4. Abre `config.js` (con el Bloc de notas) y sustituye los valores de ejemplo por los tuyos. Guarda.

## Paso 5 · Publicar la app (GitHub Pages)
1. Crea una cuenta gratis en https://github.com.
2. **New repository** → nombre `hogar` → **Public** → Create.
3. **uploading an existing file** → arrastra **todo el contenido de la carpeta** descomprimida (incluidas las carpetas `icons`, `scripts` y `.github`) → Commit changes.
   - Si la carpeta oculta `.github` no se sube: **Add file → Create new file**, escribe como nombre `.github/workflows/avisos.yml` y pega el contenido del archivo del mismo nombre.
4. **Settings → Pages → Build and deployment → Deploy from a branch** → rama `main`, carpeta `/ (root)` → Save.
5. En 1–2 minutos tendrás la dirección: `https://TU-USUARIO.github.io/hogar/`.
6. **Obligatorio**: Firebase → Authentication → **Configuración → Dominios autorizados → Añadir dominio** → escribe `TU-USUARIO.github.io` (sin `https://`). Sin esto, el botón de Google da el error `auth/unauthorized-domain`.

## Paso 6 · Usarla los dos
1. Abre la dirección en tu móvil → **Entrar con Google** y elige tu cuenta (si el navegador bloquea la ventana, permite las ventanas emergentes y vuelve a pulsar) → revisa tu nombre → **Crear nuestro hogar**.
2. Ajustes (⚙️) → **Invitar a mi pareja** → envíale el enlace por WhatsApp.
3. Ella lo abre, pulsa **Entrar con Google** con **su** cuenta (su correo tiene que estar en las reglas del paso 2), pone su nombre y ya estáis dentro del mismo hogar.
4. **Instalar como app**
   - iPhone (Safari): Compartir → *Añadir a pantalla de inicio*. La app instalada guarda su sesión aparte de Safari: al abrirla, pulsa **Entrar con Google** otra vez (y, si lo pide, el enlace de invitación).
   - Android (Chrome): menú ⋮ → *Instalar aplicación*.
5. Ajustes → **Cerrar sesión de Google** sirve para cambiar de cuenta.

## Paso 7 (opcional) · Avisos diarios de tareas sin hacer
La app envía **un aviso al día** a cada móvil con las tareas que sigan pendientes (salvo las silenciadas con la campanita 🔔).
No hace falta ningún servidor de pago: un programa gratuito de GitHub lo comprueba cada hora.

1. **Claves**: abre `generar-claves.html` (doble clic) → *Generar claves*. Copia las dos.
2. **Clave pública en la app**: pega la *pública* en `config.js` (`vapidPublicKey`) y vuelve a subir ese archivo a GitHub (Add file → Upload files).
3. **Cuenta de servicio**: Firebase → ⚙️ Configuración del proyecto → **Cuentas de servicio** → *Generar nueva clave privada* → se descarga un archivo `.json`.
4. **Secretos en GitHub**: en tu repositorio → Settings → *Secrets and variables* → **Actions** → New repository secret. Crea cuatro:
   - `FIREBASE_SERVICE_ACCOUNT` → pega **todo el contenido** del `.json`.
   - `VAPID_PUBLIC_KEY` → la clave pública.
   - `VAPID_PRIVATE_KEY` → la clave privada.
   - `VAPID_SUBJECT` → `mailto:` + tu email (p. ej. `mailto:yo@correo.com`).
5. **Probar**: pestaña **Actions** → *Avisos diarios* → (si lo pide, *Enable workflow*) → **Run workflow**. Debe terminar en verde.
6. **En cada móvil**: Ajustes → *Aviso diario* → elige la hora → **Activar avisos**. Acepta el permiso. Con *Probar cómo se ve un aviso* compruebas que el móvil los muestra.
   - **iPhone**: solo funciona con la app **instalada en la pantalla de inicio** (iOS 16.4 o superior) y abierta desde su icono.

Cosas a tener en cuenta:
- GitHub ejecuta la tarea cada hora y a veces **se retrasa** unos minutos (o bastante más en horas punta). El aviso llega a la hora elegida o poco después.
- GitHub **pausa las tareas programadas** de repositorios públicos sin actividad en 60 días. El programa intenta reactivarse solo cada vez que corre; si algún día dejan de llegar avisos, entra en *Actions* y pulsa *Enable workflow*.
- Si no haces el paso 7, el resto de la app funciona igual.

---

## Notificaciones
Ajustes → **Notificaciones**: activa *Notificaciones push* en cada móvil, elige los recordatorios y su hora, y en *Tipos de notificación* qué novedades recibir. GitHub las envía revisando cada 5 minutos, con posibles retrasos. Cada persona debe abrir la app después de actualizar.

## Cómo funciona
- **Inicio**: una sola pantalla con un botón de color por cada función, y cada botón muestra su contador sin entrar: tareas pendientes, listas de compra activas, comidas planificadas (desde hoy), recetas, productos del estante y dinero gastado en total hasta hoy. El «+» de cada botón añade algo directamente. Dentro de cada función, la flecha ‹ de arriba (o el botón atrás del móvil) vuelve al inicio.
- **Barra inferior**: solo tres botones: **Inicio**, **Calendario** y **Ajustes**.
- **Calendario**: dos vistas. *Calendario*: semana deslizable; desliza hacia abajo para ver el mes. *Agenda*: la semana por horas. Con **+** creas eventos (fecha, hora, personas, color, descripción y zona horaria). Cada persona aparece para asignarle eventos cuando ha abierto la app al menos una vez.
- **Tareas**: por zona de la casa (editables) y con frecuencia diaria, semanal, quincenal, mensual, anual o puntual. Para cada tarea eliges cuándo vuelve a tocar:
  - *Siempre el mismo día*: diaria cada día, semanal cada lunes, quincenal los días 1 y 16, mensual el día 1, anual el 1 de enero.
  - *Desde que la hago*: la cuenta empieza al marcarla (si la haces un martes, la semanal vuelve a tocar el martes siguiente).
  En las hechas se ve cuándo vuelven (↻). La campanita silencia los avisos de esa tarea.
- **Compras**: dos listas (comida y hogar/bricolaje). Toca la burbuja de color para cambiar la urgencia. Lo que marque uno, lo ve el otro al momento.
- **Menú**: calendario con fechas reales (se mueve por semanas y el día actual avanza solo; al abrir la app o a medianoche se actualiza). 2, 3 o 5 comidas al día. Al guardar una comida, sus ingredientes se añaden solos a la compra de comida, sin duplicar los que ya estén pendientes.
- **Recetas**: guarda las que quieras (ingredientes, pasos, notas, enlace y foto). Al montar el menú, *Elegir de mis recetas* rellena la comida; también puedes guardar una comida nueva como receta. Cada receta tiene un botón para mandar sus ingredientes a la compra. La comida del menú es una copia: si luego editas la receta, los menús ya hechos no cambian.
- **Estante**: nevera, congelador y estante, más las zonas que añadas con **＋ Añadir zona**. Se añaden productos a mano o **escaneando su código de barras** con la cámara (el nombre se rellena solo; si no lo conoce, lo escribes una vez y se recuerda). Cantidad con − y +, caducidad opcional con avisos de color. Al gastar la última unidad puedes mandarla a la compra.
- **Gastos**: fijos (suscripciones; los anuales/trimestrales se reparten por meses) + ocasionales; total mensual con navegación por meses. El total «hasta hoy» suma los ocasionales y cada gasto fijo por cada mes desde su fecha «Cuenta desde» (por defecto, el día en que lo añades).
- **Sin conexión**: sigue funcionando y se sincroniza al recuperar la cobertura.

## Límites gratuitos
Firebase Spark permite 50.000 lecturas y 20.000 escrituras al día y 1 GiB de datos; para dos personas sobra de largo. Si se superara, el servicio se pausa hasta el siguiente periodo, nunca cobra.

## Seguridad
- Doble llave: hay que entrar con una de las **dos cuentas de Google** de las reglas **y** conocer el **código del hogar** (18 caracteres aleatorios). No publiques el enlace de invitación.
- Las claves de `config.js` no son secretas; la protección real son las reglas del paso 2. La clave privada VAPID y la cuenta de servicio van **solo** como secretos de GitHub, nunca en los archivos.

## Si algo falla
| Síntoma | Solución |
|---|---|
| Banner «Modo local» | `config.js` aún tiene los valores de ejemplo (paso 4). |
| «Firestore no deja guardar» | Reglas sin publicar, o tu correo no está en ellas (paso 2). |
| «Falta activar el acceso con Google» | Paso 3. |
| Error `auth/unauthorized-domain` | Falta autorizar `TU-USUARIO.github.io` (paso 5, punto 6). |
| «El navegador ha bloqueado la ventana de Google» | Permite las ventanas emergentes para tu dirección y vuelve a pulsar. |
| Permission denied tras entrar | Esa cuenta no está en las reglas (paso 2): entra con la correcta (Ajustes → Cerrar sesión de Google) o añade su correo y publica. |
| iPhone: la app instalada no termina de entrar | Ciérrala y reintenta; si sigue igual, úsala desde Safari. No se ha podido probar en un iPhone real. |
| La cámara no arranca | Permite la cámara para la web en el navegador; mientras, escribe el código a mano. |
| No llegan avisos | Revisa *Actions* (¿verde?), los 4 secretos, y que el móvil tenga los avisos activados en Ajustes (iPhone: app instalada). |
| La app no se actualiza tras cambiar archivos | Ciérrala del todo y ábrela dos veces. Las reglas (`firestore.rules`) no se actualizan al subir a GitHub: pégalas en Firebase → Firestore → Reglas. |
| Cambias de móvil | Abre el enlace de invitación: los datos están en la nube. |
