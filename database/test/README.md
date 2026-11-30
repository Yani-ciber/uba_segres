# Base de demostración de SEGRES

Este entorno usa registros **inventados desde cero**. No lee, anonimiza, restaura ni copia `UBA_SEGRES`, `UBA_SEGRES_V2` ni archivos Excel de la empresa. La base destino es `SEGRES_DEMO_ANONIMIZADA`.

## Crear la base

Requisitos: SQL Server local y `sqlcmd`. Ejecuta en PowerShell desde la carpeta `Modern`:

```powershell
sqlcmd -S localhost -E -b -i database/test/create_synthetic_test_database.sql
```

Si tu instancia tiene nombre, usa por ejemplo `-S localhost\SQLEXPRESS`. El script solo crea una base nueva. Si ya existe `SEGRES_DEMO_ANONIMIZADA`, se detiene sin borrarla ni modificarla. Para reiniciar una demo, elimina esa base manualmente solo después de confirmar que no contiene nada que quieras conservar.

El script SQL incluye esquema, permisos, feriados y pocos registros ficticios para mostrar máquinas, mantenimientos, STAND BY, inventario, piezas y facturación. Puede tardar un poco. No ejecutes `database/migration` para esta demo.

## Ejecutar la aplicación contra la demo

Abre una PowerShell en `Modern` y define una cadena local para el API. La aplicación y la herramienta de contraseña deben apuntar a la base demo explícitamente:

```powershell
$env:ConnectionStrings__SegresV2 = "Server=localhost;Database=SEGRES_DEMO_ANONIMIZADA;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true"
$env:SEGRES_CONNECTION_STRING = $env:ConnectionStrings__SegresV2
```

En otra consola, desde `Modern`:

```powershell
dotnet run --project src/Segres.Api
```

Para crear una contraseña inicial local para `admin.demo`, ejecuta en una tercera consola:

```powershell
$env:SEGRES_CONNECTION_STRING = "Server=localhost;Database=SEGRES_DEMO_ANONIMIZADA;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true"
dotnet run --project tools/Segres.PasswordTool -- admin.demo
```

La herramienta solicita la contraseña sin mostrarla y obliga a cambiarla al iniciar sesión. Cuenta de consulta: `usuario.demo`; un administrador debe asignarle una contraseña local con la misma herramienta. Las cuentas y correos terminados en `.test` son ficticios. No uses SMTP con destinatarios reales en la demo.

Para el frontend, desde `Modern/web/segres-web` ejecuta `npm ci` y `npm run dev`. Las cadenas de conexión y los secretos SMTP solo deben configurarse en variables de entorno locales.
