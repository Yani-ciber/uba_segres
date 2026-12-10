/*
   Registra el catalogo confirmado de MC2 y verifica su sede Miraflores.
   Ejecutar en UBA_SEGRES_V2 despues del reinicio del catalogo.
   Valida la maquina, modelo, serie y sede antes de insertar.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51120, 'Base de datos incorrecta. Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @Machines TABLE (MaquinaId int PRIMARY KEY, Serie nvarchar(60), Modelo nvarchar(60), SedeId int);
INSERT @Machines(MaquinaId, Serie, Modelo, SedeId)
SELECT MaquinaId, Serie, Modelo, SedeId
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MC2'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'MC2'
   OR UPPER(LTRIM(RTRIM(COALESCE(Serie, N'')))) = N'MX61054';

IF (SELECT COUNT(*) FROM @Machines) <> 1
    THROW 51121, 'No se encontro una maquina unica para MC2 / serie MX61054.', 1;

DECLARE @MachineId int, @SiteId int, @SiteCount int;
SELECT @MachineId = MaquinaId FROM @Machines;
SELECT @SiteCount = COUNT(*), @SiteId = MAX(SedeId)
FROM core.Sede
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'MIRAFLORES' AND Activa = 1;

IF @SiteCount <> 1
    THROW 51122, 'No se encontro una sede activa unica llamada MIRAFLORES.', 1;

IF EXISTS (SELECT 1 FROM @Machines WHERE NULLIF(LTRIM(RTRIM(Serie)), N'') IS NOT NULL AND UPPER(LTRIM(RTRIM(Serie))) <> N'MX61054')
    THROW 51123, 'La serie de MC2 no coincide con MX61054; revisa la maquina antes de modificarla.', 1;

IF EXISTS (SELECT 1 FROM @Machines WHERE NULLIF(LTRIM(RTRIM(Modelo)), N'') IS NOT NULL AND UPPER(LTRIM(RTRIM(Modelo))) <> N'MX6000')
    THROW 51124, 'El modelo de MC2 no coincide con MX6000; revisa la maquina antes de modificarla.', 1;

IF EXISTS (SELECT 1 FROM maintenance.Modulo WHERE MaquinaId = @MachineId)
    THROW 51125, 'MC2 ya tiene modulos registrados. Para separar Feeder 1 y 2 en el catalogo existente, ejecuta split_mc2_feeder_modules.sql.', 1;

DECLARE @Modules TABLE (Nombre nvarchar(120) PRIMARY KEY);
INSERT @Modules(Nombre) VALUES
    (N'MX - Input'),
    (N'MX - MagStripe'),
    (N'MX - Label'),
    (N'MX - MulticardBuffer'),
    (N'MX - Output'),
    (N'MXD - HPM806'),
    (N'MXD - FormBuffer'),
    (N'MXD - Sticker'),
    (N'MXD - CardAffixer'),
    (N'MXD - Folder'),
    (N'MXI - DTI'),
    (N'MXI - Feeder 1'),
    (N'MXI - Feeder 2'),
    (N'MXI - Head'),
    (N'MXI - Stacker');

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE core.Maquina
    SET SedeId = @SiteId,
        Serie = COALESCE(NULLIF(LTRIM(RTRIM(Serie)), N''), N'MX61054'),
        Modelo = COALESCE(NULLIF(LTRIM(RTRIM(Modelo)), N''), N'MX6000')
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
