# Academia: asistente de WhatsApp para escuelas de pádel y tenis

Un asistente con IA (Claude) que atiende el WhatsApp de la escuela, más un panel para coordinación.

**Lo que hace el asistente:**
- Responde dudas: horarios, niveles, precios y normas del club.
- Gestiona recuperaciones: cuando el club cancela una clase (por ejemplo, por lluvia), ofrece huecos en otros grupos del mismo nivel y los reserva.
- Apunta a la lista de espera a las personas interesadas.
- Pasa a coordinación lo delicado: bajas, pagos, quejas, lesiones…

**Lo que hace el panel:**
- Cancela una clase con un clic. Se crean las recuperaciones y se avisa a cada alumno por WhatsApp.
- Muestra la ocupación de cada grupo y permite avisar a la lista de espera cuando hay plaza.
- Recoge las conversaciones que el asistente ha pasado a coordinación, para responderlas desde ahí.
- Incluye un **simulador de WhatsApp** para probarlo todo sin cuenta de Meta.

## Probarlo en 2 minutos (sin base de datos)

Requisitos: Node.js 20 o superior y una clave de API de Anthropic (console.anthropic.com).

```bash
npm install
```

```bash
cp .env.example .env.local
```

Pon tu `ANTHROPIC_API_KEY` en `.env.local` y arranca:

```bash
npm run dev
```

Abre http://localhost:3000. Sin Supabase se usan **datos de ejemplo en memoria** (un club inventado), que se borran al reiniciar.

Prueba esto:
1. En el panel, cancela la clase de «Pádel intermedio martes» por lluvia.
2. Ve al simulador, entra como **Ana García**: verás el aviso. Escribe «¿cuándo puedo recuperar?».
3. Entra como **Persona nueva** y escribe «Hola, quiero apuntar a mi hija de 8 años a pádel».
4. Escribe «quiero darme de baja»: la conversación aparece en el panel para que respondas tú.

## Usar tu base de datos (Supabase)

1. Crea un proyecto en supabase.com.
2. En el **SQL Editor**, ejecuta `supabase/migrations/0001_init.sql`.
3. Opcional: ejecuta también `supabase/seed.sql` (datos de ejemplo). Después cambia el club, los grupos y los alumnos por los reales desde el **Table Editor**.
4. En `.env.local`, pon `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API) y `CLUB_ID`.

Los teléfonos se guardan solo con dígitos y con el prefijo del país: `34600111222`.

## Conectar WhatsApp (Meta)

1. En developers.facebook.com, crea una app de tipo *Business* y añade el producto **WhatsApp**. Meta te da un número de prueba gratuito.
2. Copia el **Phone number ID** y guárdalo en la columna `whatsapp_phone_number_id` del club.
3. Rellena `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET` y un `WHATSAPP_VERIFY_TOKEN` inventado.
4. Despliega la app con una URL pública (por ejemplo en Vercel) y configura el webhook en Meta:
   - URL: `https://tu-dominio/api/whatsapp`
   - Token de verificación: el mismo `WHATSAPP_VERIFY_TOKEN`
   - Suscríbete al campo `messages`
5. **Avisos (cancelaciones, lista de espera):** WhatsApp solo deja escribir primero al cliente con una **plantilla aprobada**. Crea una plantilla de tipo *Utility* cuyo cuerpo sea solo `{{1}}` y pon su nombre en `WHATSAPP_NOTIFY_TEMPLATE`.
6. Para usar el número real del club, Meta pide **verificar el negocio**. Empieza ese trámite pronto, porque puede tardar.

## Cómo está hecho

```
app/                 Panel (page.tsx), simulador (chat/) y API (api/chat, api/whatsapp)
lib/agent/           El agente: instrucciones, herramientas y bucle con Claude
lib/domain.ts        Reglas de la escuela: plazas, cancelaciones, recuperaciones, lista de espera
lib/store/           Acceso a datos: en memoria (ejemplo) o Supabase
lib/whatsapp.ts      WhatsApp Cloud API (envío, webhook, verificación de firma)
supabase/            Esquema SQL y datos de ejemplo
tests/               Tests (npm test)
```

**El agente** usa la API de Claude con 6 herramientas: `ver_grupos`, `mi_ficha`, `huecos_recuperacion`, `reservar_recuperacion`, `apuntar_lista_espera` y `pasar_a_humano`. Las herramientas solo acceden a los alumnos del teléfono que escribe, y las reglas (nivel, hueco libre, plazo) las comprueba el código, no la IA. La conversación de cada teléfono se guarda y caduca a las 24 h sin mensajes.

**Seguridad y RGPD:**
- Todas las tablas tienen Row Level Security activado.
- La service role key solo se usa en el servidor.
- El panel va protegido con contraseña.
- El webhook verifica la firma de Meta.
- Antes de usarlo con alumnos reales, firma con el club un **contrato de encargado del tratamiento**, informa a las familias (hay menores) y revisa dónde se alojan los datos: Supabase permite elegir una región de la UE.

## Comandos

```bash
npm run dev        # desarrollo
npm test           # tests
npm run typecheck  # comprobar tipos
npm run build      # compilar para producción
```

## Limitaciones conocidas (siguientes pasos)

- El panel tiene una sola contraseña para todos. Siguiente paso: login por profesor con Supabase Auth (la tabla `staff` y las políticas RLS ya están preparadas).
- Altas, bajas y cambios de grupo se hacen desde el Table Editor de Supabase. Falta añadirlos al panel.
- Si dos personas reservan la última plaza a la vez, podrían entrar las dos. Con pocos alumnos es improbable; se puede blindar con una función SQL.
- El asistente solo lee texto: no entiende audios ni fotos.
- Los mensajes de un mismo teléfono se procesan en orden dentro de un servidor; con varios servidores a la vez haría falta una cola.
