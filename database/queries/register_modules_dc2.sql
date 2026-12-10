/*
   Registra el catalogo confirmado de DC2 y verifica su sede Independencia.
   Ejecutar en UBA_SEGRES_V2 despues del reinicio del catalogo.
   Valida la maquina, modelo, serie y sede antes de insertar.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51130, 'Base de datos incorrecta. Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

DECLARE @Machines TABLE (MaquinaId int PRIMARY KEY, Serie nvarchar(60), Modelo nvarchar(60), SedeId int);
INSERT @Machines(MaquinaId, Serie, Modelo, SedeId)
SELECT MaquinaId, Serie, Modelo, SedeId
FROM core.Maquina
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'DC2'
   OR UPPER(LTRIM(RTRIM(Codigo))) = N'DC2'
   OR UPPER(LTRIM(RTRIM(COALESCE(Serie, N'')))) = N'MX60651';

IF (SELECT COUNT(*) FROM @Machines) <> 1
    THROW 51131, 'No se encontro una maquina unica para DC2 / serie MX60651.', 1;

DECLARE @MachineId int, @SiteId int, @SiteCount int;
SELECT @MachineId = MaquinaId FROM @Machines;
SELECT @SiteCount = COUNT(*), @SiteId = MAX(SedeId)
FROM core.Sede
WHERE UPPER(LTRIM(RTRIM(Nombre))) = N'INDEPENDENCIA' AND Activa = 1;

IF @SiteCount <> 1
    THROW 51132, 'No se encontro una sede activa unica llamada INDEPENDENCIA.', 1;

IF EXISTS (SELECT 1 FROM @Machines WHERE NULLIF(LTRIM(RTRIM(Serie)), N'') IS NOT NULL AND UPPER(LTRIM(RTRIM(Serie))) <> N'MX60651')
    THROW 51133, 'La serie de DC2 no coincide con MX60651; revisa la maquina antes de modificarla.', 1;

IF EXISTS (SELECT 1 FROM @Machines WHERE NULLIF(LTRIM(RTRIM(Modelo)), N'') IS NOT NULL AND UPPER(LTRIM(RTRIM(Modelo))) <> N'MX6000')
    THROW 51134, 'El modelo de DC2 no coincide con MX6000; revisa la maquina antes de modificarla.', 1;

IF EXISTS (SELECT 1 FROM maintenance.Modulo WHERE MaquinaId = @MachineId)
    THROW 51135, 'DC2 ya tiene filas en maintenance.Modulo. No se insertaron modulos para evitar duplicados.', 1;

DECLARE @Modules TABLE (Nombre nvarchar(120) PRIMARY KEY);
INSERT @Modules(Nombre) VALUES
    (N'MX - Input'),
    (N'MX - Cleaning'),
    (N'MX - MagStripe'),
    (N'MX - Smart Card'),
    (N'MX - Laser Gen2'),
    (N'MX - Grafix'),
    (N'MX - CardGad'),
    (N'MX - Emboser (1)'),
    (N'MX - Emboser (2)'),
    (N'MX - Topper'),
    (N'MX - Output');

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE core.Maquina
    SET SedeId = @SiteId,
        Serie = COALESCE(NULLIF(LTRIM(RTRIM(Serie)), N''), N'MX60651'),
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
