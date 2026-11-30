using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Segres.Domain.Entities;

var connectionString = Environment.GetEnvironmentVariable("SEGRES_CONNECTION_STRING");
var login = args.FirstOrDefault()?.Trim();

if (string.IsNullOrWhiteSpace(connectionString))
    return Fail("Define SEGRES_CONNECTION_STRING explícitamente; la herramienta no selecciona una base de datos por defecto.");

Console.WriteLine("Recuperación local de contraseña SEGRES");
Console.WriteLine("La contraseña se captura localmente y no se muestra en pantalla.\n");
if (string.IsNullOrWhiteSpace(login))
{
    Console.Write("Usuario existente: ");
    login = Console.ReadLine()?.Trim();
}
if (string.IsNullOrWhiteSpace(login)) return Fail("Debes ingresar un usuario.");

await using var connection = new SqlConnection(connectionString);
try { await connection.OpenAsync(); }
catch (Exception ex) { return Fail($"No se pudo abrir la base configurada: {ex.Message}"); }

if (connection.Database is not ("UBA_SEGRES_V2" or "SEGRES_DEMO_ANONIMIZADA"))
    return Fail("Por seguridad, esta herramienta solo admite UBA_SEGRES_V2 o SEGRES_DEMO_ANONIMIZADA.");

int userId;
string username;
bool active;
await using (var find = new SqlCommand("SELECT TOP (1) UsuarioId, NombreUsuario, Activo FROM security.Usuario WHERE NombreUsuario=@login OR Correo=@login", connection))
{
    find.Parameters.AddWithValue("@login", login);
    await using var reader = await find.ExecuteReaderAsync();
    if (!await reader.ReadAsync()) return Fail("No existe una cuenta con ese usuario o correo en la base configurada.");
    userId = reader.GetInt32(0);
    username = reader.GetString(1);
    active = reader.GetBoolean(2);
}
if (!active) return Fail("La cuenta está inactiva. Solicita a la administración que la habilite.");

Console.WriteLine($"Cuenta encontrada: {username}");
Console.WriteLine("Nueva contraseña: mínimo 12 caracteres.");
var first = ReadSecret("Contraseña: ");
var second = ReadSecret("Repite la contraseña: ");
if (first.Length < 12) { Array.Clear(first); Array.Clear(second); return Fail("La contraseña debe tener al menos 12 caracteres."); }
if (!first.AsSpan().SequenceEqual(second)) { Array.Clear(first); Array.Clear(second); return Fail("Las contraseñas no coinciden."); }

var user = new Usuario { UsuarioId = userId, NombreUsuario = username };
var password = new string(first);
Array.Clear(first);
Array.Clear(second);
var hash = new PasswordHasher<Usuario>().HashPassword(user, password);
password = string.Empty;

await using var transaction = await connection.BeginTransactionAsync();
try
{
    await using (var update = new SqlCommand("UPDATE security.Usuario SET HashContrasena=@hash, DebeCambiarContrasena=1 WHERE UsuarioId=@id AND Activo=1", connection, (SqlTransaction)transaction))
    {
        update.Parameters.AddWithValue("@hash", hash);
        update.Parameters.AddWithValue("@id", userId);
        if (await update.ExecuteNonQueryAsync() != 1) throw new InvalidOperationException("La cuenta cambió o se desactivó durante la operación.");
    }
    await using (var audit = new SqlCommand("INSERT security.EventoAuditoria(UsuarioId,Accion,Entidad,ClaveEntidad,CorrelationId,Detalle) VALUES(@id,N'RecuperacionContrasena',N'Usuario',CONVERT(nvarchar(150),@id),@correlation,N'Restablecimiento local de contraseña para recuperar acceso a SEGRES V2.')", connection, (SqlTransaction)transaction))
    {
        audit.Parameters.AddWithValue("@id", userId);
        audit.Parameters.AddWithValue("@correlation", Guid.NewGuid().ToString("N"));
        await audit.ExecuteNonQueryAsync();
    }
    await transaction.CommitAsync();
}
catch (Exception ex)
{
    await transaction.RollbackAsync();
    return Fail($"No se pudo guardar el cambio; no se aplicó parcialmente. {ex.Message}");
}

Console.WriteLine("Contraseña temporal actualizada. Al ingresar, el usuario deberá cambiarla por una nueva.");
return 0;

static int Fail(string message)
{
    Console.Error.WriteLine(message);
    return 1;
}

static char[] ReadSecret(string prompt)
{
    Console.Write(prompt);
    var chars = new List<char>();
    while (true)
    {
        var key = Console.ReadKey(intercept: true);
        if (key.Key == ConsoleKey.Enter) { Console.WriteLine(); break; }
        if (key.Key == ConsoleKey.Backspace)
        {
            if (chars.Count > 0) chars.RemoveAt(chars.Count - 1);
            continue;
        }
        if (!char.IsControl(key.KeyChar)) chars.Add(key.KeyChar);
    }
    return chars.ToArray();
}
