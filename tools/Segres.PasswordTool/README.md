# Recuperar acceso a SEGRES V2

La base migrada contiene las siete cuentas históricas activas. Algunas contraseñas tenían formatos demasiado antiguos para aceptarlos con seguridad en la aplicación nueva. Esta herramienta restablece la contraseña de una cuenta existente y la guarda usando el hasher de ASP.NET Core Identity. No crea cuentas ni cambia roles.

Desde PowerShell:

```powershell
cd D:\WebApplicationSegres\WebApplicationSegres\Modern
dotnet run --project tools\Segres.PasswordTool -- Yhuaroto
```

La contraseña se escribe dos veces en la consola sin mostrarse. Debe tener al menos 12 caracteres. El programa actualiza solo `UBA_SEGRES_V2`, registra el cambio en `security.EventoAuditoria` y no imprime ni guarda la contraseña en texto plano. Después, inicia sesión en la aplicación con el usuario `Yhuaroto` y la contraseña que acabas de establecer.

Define `SEGRES_CONNECTION_STRING` explícitamente antes de ejecutar la herramienta. No hay una base predeterminada para evitar restablecer por accidente una contraseña en una base incorrecta. Solo se permiten `UBA_SEGRES_V2` y `SEGRES_DEMO_ANONIMIZADA`; no ejecutes la herramienta contra la base histórica `UBA_SEGRES`.
