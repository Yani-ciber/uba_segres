/*
   Registra el catalogo confirmado de DC1 y verifica su sede Miraflores.
   Ejecutar una vez despues de reset_machine_modules_preserve_history.sql.
   Valida la maquina, modelo, serie y sede antes de insertar.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51110, 'Base de datos incorrecta. Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @Machines TABLE (MaquinaId int PRIMARY KEY, Serie nvarchar(60), Modelo nvarchar(60), SedeId int);
INSERT @Machines(MaquinaId, Serie, Modelo, SedeId)
SELECT MaquinaId, Serie, Modelo, SedeId
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'DC1'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'DC1'
   OR UPPER(LTRIM(RTRIM(COALESCE(Serie, N'')))) = N'MX60420';

IF (SELECT COUNT(*) FROM @Machines) <> 1
    THROW 51111, 'No se encontro una maquina unica para DC1 / serie MX60420.', 1;

DECLARE @MachineId int, @SiteId int, @SiteCount int;
SELECT @MachineId = MaquinaId FROM @Machines;
SELECT @SiteCount = COUNT(*), @SiteId = MAX(SedeId)
FROM core.Sede
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MIRAFLORES' AND Activa = 1;

IF @SiteCount <> 1
    THROW 51112, 'No se encontro una sede activa unica llamada MIRAFLORES.', 1;

IF EXISTS (SELECT 1 FROM @Machines WHERE NULLIF(LTRIM(RTRIM(Serie)), N'') IS NOT NULL AND UPPER(LTRIM(RTRIM(Serie))) <> N'MX60420')
    THROW 51113, 'La serie de DC1 no coincide con MX60420; revisa la maquina antes de modificarla.', 1;

IF EXISTS (SELECT 1 FROM @Machines WHERE NULLIF(LTRIM(RTRIM(Modelo)), N'') IS NOT NULL AND UPPER(LTRIM(RTRIM(Modelo))) <> N'MX6100')
    THROW 51114, 'El modelo de DC1 no coincide con MX6100; revisa la maquina antes de modificarla.', 1;

IF EXISTS (SELECT 1 FROM maintenance.Modulo WHERE MaquinaId = @MachineId)
    THROW 51115, 'DC1 aun tiene filas en maintenance.Modulo. Ejecuta primero el script de reinicio y vuelve a intentar.', 1;

DECLARE @Modules TABLE (Nombre nvarchar(120) PRIMARY KEY);
INSERT @Modules(Nombre) VALUES
    (N'MX - Input'),
    (N'MX - Cleaning'),
    (N'MX - MagStripe'),
    (N'MX - SmartCard'),
    (N'MX - Laser Gen350'),
    (N'MX - Grafix'),
    (N'MX - CardGard'),
    (N'MX - Emboser (1)'),
    (N'MX - Emboser (2)'),
    (N'MX - Topper'),
    (N'MX - Output');

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE core.Maquina
    SET SedeId = @SiteId,
        Serie = COALESCE(NULLIF(LTRIM(RTRIM(Serie)), N''), N'MX60420'),
        Modelo = COALESCE(NULLIF(LTRIM(RTRIM(Modelo)), N''), N'MX6100')
    WHERE MaquinaId = @MachineId;

    INSERT maintenance.Modulo(MaquinaId, Codigo, Nombre, Activo)
    SELECT @MachineId, NULL, Nombre, 1
    FROM @Modules;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT machine.Nombre AS Maquina, machine.Serie, machine.Modelo, site.Nombre AS Sede,
       module.ModuloId, module.Nombre AS Modulo, module.Activo
FROM maintenance.Modulo AS module
JOIN core.Maquina AS machine ON machine.MaquinaId = module.MaquinaId
JOIN core.Sede AS site ON site.SedeId = machine.SedeId
WHERE machine.MaquinaId = @MachineId
ORDER BY module.Nombre;
