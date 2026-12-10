# SEGRES V2

Nueva aplicación paralela al sistema anterior. La base fuente `UBA_SEGRES` se conserva sin escrituras; el destino es `UBA_SEGRES_V2`.

## Arquitectura

- `src/Segres.Domain`: entidades y reglas del dominio.
- `src/Segres.Application`: casos de uso y contratos.
- `src/Segres.Infrastructure.SqlServer`: persistencia EF Core y SQL Server.
- `src/Segres.Api`: API REST, configuración y manejo HTTP.
- `web/segres-web`: interfaz React/TypeScript.
- `database/schema`: DDL versionado para el destino.
- `database/migration`: scripts de carga verificable desde la base anterior.

La base `UBA_SEGRES_V2` se creó en paralelo; no se copiaron filas en la instalación inicial. Para probar el sistema sin usar información empresarial, consulta [`database/test/README.md`](database/test/README.md), que crea una base aparte con datos ficticios.

## Desarrollo

Requisitos: .NET SDK 10, Node.js LTS y npm. Configurar `ConnectionStrings__SegresV2` por variable de entorno o secretos locales; nunca guardar credenciales en archivos versionados.

```powershell
dotnet run --project src/Segres.Api
cd web/segres-web
npm ci
npm run dev
```

El cliente de desarrollo usa `/api` en el mismo origen a través del proxy de Vite. Para producción, publicar el cliente y servirlo desde el mismo origen de la API, con cookies seguras y protección antifalsificación.

## Funciones de cuenta

Antes de iniciar la API, aplicar una vez `database/schema/014_account_features.sql` en `UBA_SEGRES_V2`. Es una ampliación aditiva: crea el almacenamiento de foto, solicitudes de registro pendientes y tokens de recuperación; no borra ni altera los registros existentes.

El registro crea solicitudes inactivas. Un usuario con rol llamado `Administrador` o `Admin` puede revisarlas desde **Mi perfil** y debe elegir explícitamente el rol antes de aprobar cada cuenta. Si los roles administrativos existentes tienen otro nombre, configurar `Auth__AdministratorRoleNames__0` con el nombre exacto.

El cambio de contraseña y la foto funcionan después de aplicar el script. La recuperación usa SMTP configurable, por lo que sirve con Gmail, Microsoft 365/Outlook o el servidor de correo de la empresa. Gmail puede requerir una contraseña de aplicación; Microsoft 365 puede requerir que el administrador habilite SMTP AUTH para el buzón. No uses la contraseña normal de tu correo ni la guardes en este repositorio.

Para Gmail usa `smtp.gmail.com`, puerto `587` y TLS; para Microsoft 365 usa `smtp.office365.com`, puerto `587` y TLS. En ambos casos, el remitente y el usuario deben corresponder a un buzón habilitado para enviar. El servidor empresarial puede tener otros valores.

Configura el buzón en PowerShell y ejecuta el API desde esa misma ventana. La contraseña se solicita de forma oculta y se mantiene solo en la sesión local:

```powershell
$env:Email__Host = "smtp.gmail.com" # Microsoft 365: smtp.office365.com; empresa: SMTP indicado por TI
$env:Email__Port = "587"
$env:Email__From = "tu-correo@gmail.com"
$env:Email__Username = "tu-correo@gmail.com"
$env:Email__EnableSsl = "true"
$env:PublicAppUrl = "http://localhost:5173"
$secure = Read-Host "Contraseña de aplicación SMTP" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $env:Email__Password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    dotnet run --project src/Segres.Api
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    Remove-Item Env:Email__Password -ErrorAction SilentlyContinue
}
```

En Outlook/Microsoft 365 o en el correo empresarial, cambia `Email__Host`, `Email__From` y `Email__Username` por los datos reales del buzón. En **¿Olvidaste tu contraseña?**, escribe el mismo correo registrado en tu cuenta. El enlace vence a los 30 minutos y solo puede usarse una vez. Sin SMTP válido, la API informa que no pudo enviar el correo y no deja activo el token fallido.
## Mantenimiento: hora de reinicio y tipo Stand By

Aplicar `database/schema/015_restart_time_and_standby_type.sql` en `UBA_SEGRES_V2` antes de iniciar la API actualizada. El script agrega HoraReinicio sin borrar columnas ni órdenes, recupera las horas del origen `UBA_SEGRES_MIGRATION_SOURCE` cuando está adjunto e inserta el tipo Stand By solo si no existe. La migración inicial también copia HoraReinicio desde el respaldo para instalaciones nuevas.

## Administración de catálogos y roles

La vista **Catálogos** permite administrar feriados, sedes y módulos. El catálogo de módulos es único y global: se muestran nombres sin repetir y no se asignan a una máquina desde esta vista. La tabla operativa `maintenance.Modulo`, que conserva los vínculos históricos entre máquina y módulo, se mantiene intacta. Las sedes y módulos se desactivan en vez de borrarse para preservar sus referencias. El sistema impide quitar un feriado si hay mantenimientos asociados a esa fecha porque afecta el cálculo de facturación. La vista **Roles y permisos** permite crear roles nuevos; comienzan sin permisos y el administrador los asigna en la matriz.

Antes de usar estas opciones en una base existente, aplica una vez `database/schema/022_catalog_management_permission.sql` y `database/schema/023_global_module_catalog.sql` en `UBA_SEGRES_V2`. Son ampliaciones aditivas: la primera crea el permiso `catalogos.manage` y lo asigna a los roles Administrador/Admin existentes; la segunda crea el catálogo global y lo inicializa con nombres únicos de los módulos actuales, sin borrar ni modificar el historial. Luego reinicia la API y vuelve a iniciar sesión para renovar los permisos de la interfaz. No modifica las contraseñas ni los registros operativos.

## KPI-II: plan preventivo del proveedor

Antes de iniciar la versión con el KPI-II, aplica `database/schema/024_preventive_provider_plan.sql`, `database/schema/025_preventive_plan_time.sql` y `database/schema/026_preventive_plan_attendance_status.sql` en `UBA_SEGRES_V2`. Son ampliaciones aditivas: crean `maintenance.PlanPreventivoProveedor` y agregan la hora programada sin alterar los mantenimientos existentes. La opción **Plan proveedor** permite registrar proveedor, máquina, fecha y hora programadas y marcar cada fecha como Atendido o Pendiente sin asociar reportes. El KPI-II considera atendida una fecha si existe una orden de mantenimiento de tipo PREVENTIVO, en estado Completado, para la misma máquina y fecha programada. Excluye planes cancelados y fechas futuras; calcula atendidas entre programadas. La meta es 95 %. La vista de registro requiere el permiso `catalogos.manage`; el KPI está disponible a quienes tienen `graficas.view`.

## KPI-III: incidencias repetidas por equipo

El KPI-III usa el campo `maintenance.OrdenMantenimiento.Falla` (falla reportada), incluye solo tipos `CORRECTIVO` y `OTROS`, y excluye `PREVENTIVO`, registros sin falla y la máquina lógica `STAND BY`. Normaliza Unicode, mayúsculas y espacios; una incidencia es repetida cuando aparece nuevamente la misma falla en el mismo equipo dentro del período. Cada evento después del primero cuenta como repetido. La tasa es `eventos repetidos / fallas reportadas con descripción × 100`. Compara años con el mismo mes de corte y muestra el detalle por máquina. En el análisis enero–octubre de 2025 frente a 2026: 20/271 (7.38 %) frente a 25/330 (7.58 %), un aumento de 0.20 puntos porcentuales.
La importación de catálogos acepta Excel `.xlsx` con encabezados en la primera fila: feriados requiere `Fecha` y `Descripción` (fecha en formato `dd/mm/aaaa` si se guarda como texto); módulos requiere `Nombre` o `Módulo`, y permite `Código` opcional. Primero se genera una vista previa. Los feriados duplicados por fecha actualizan su descripción cuando cambia; los módulos repetidos se omiten. Las filas inválidas se muestran con su número y motivo.
