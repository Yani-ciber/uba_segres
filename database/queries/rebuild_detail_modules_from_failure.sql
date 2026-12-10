/*
   Reconstruye DetalleModulo desde OrdenMantenimiento.FallaEncontrada.
   ReporteOrigen queda guardado como referencia del reporte y
   OrdenMantenimientoId conserva la relacion FK interna.
   Solo extrae fragmentos con encabezado MX/MXD/MXI y texto despues de ':'
   hasta el primer punto, el siguiente encabezado de modulo o texto de estado.
   Solo Correctivo/Otros; excluye STAND BY. No tiene limite de anio.

   Antes de reemplazar DetalleModulo crea una copia completa. Las ordenes
   originales no se modifican. Ejecutar una sola vez en UBA_SEGRES_V2.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51180, 'Base de datos incorrecta. Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

IF OBJECT_ID(N'maintenance.DetalleModulo_ExtractBackup_20261209', N'U') IS NOT NULL
    THROW 51181, 'Ya existe la copia de este proceso. No se sobrescribio; revisa DetalleModulo_ExtractBackup_20261209.', 1;

DECLARE @Sources TABLE
(
    SourceId int IDENTITY(1,1) PRIMARY KEY,
    OrdenMantenimientoId bigint NOT NULL,
    ReporteOrigen nvarchar(100) NOT NULL,
    MaquinaId int NOT NULL,
    FallaEncontrada nvarchar(2000) NOT NULL
);

INSERT @Sources(OrdenMantenimientoId, ReporteOrigen, MaquinaId, FallaEncontrada)
SELECT o.OrdenMantenimientoId, LTRIM(RTRIM(o.ReporteOrigen)), o.MaquinaId, o.FallaEncontrada
FROM maintenance.OrdenMantenimiento o
JOIN maintenance.TipoMantenimiento t ON t.TipoMantenimientoId = o.TipoMantenimientoId
JOIN core.Maquina m ON m.MaquinaId = o.MaquinaId
WHERE NULLIF(LTRIM(RTRIM(o.ReporteOrigen)), N'') IS NOT NULL
  AND NULLIF(LTRIM(RTRIM(o.FallaEncontrada)), N'') IS NOT NULL
  AND UPPER(LTRIM(RTRIM(t.Nombre))) IN (N'CORRECTIVO', N'OTROS')
  AND REPLACE(REPLACE(REPLACE(UPPER(LTRIM(RTRIM(m.Nombre))), N' ', N''), N'-', N''), N'_', N'') <> N'STANDBY';

DECLARE @Headers TABLE
(
    HeaderId int IDENTITY(1,1) PRIMARY KEY,
    SourceId int NOT NULL,
    HeadingPosition int NOT NULL,
    ColonPosition int NOT NULL,
    NombreModulo nvarchar(120) NOT NULL
);

DECLARE @SourceId int, @Text nvarchar(2000), @UpperText nvarchar(2000), @SearchFrom int,
        @MarkerPosition int, @NextMarker int, @ColonPosition int, @Header nvarchar(120), @AfterMx nchar(1);
DECLARE source_cursor CURSOR LOCAL FAST_FORWARD FOR
    SELECT SourceId, FallaEncontrada FROM @Sources;
OPEN source_cursor;
FETCH NEXT FROM source_cursor INTO @SourceId, @Text;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @UpperText = UPPER(@Text);
    SET @SearchFrom = 1;
    SET @MarkerPosition = CHARINDEX(N'MX', @UpperText, @SearchFrom);

    WHILE @MarkerPosition > 0
    BEGIN
        SET @NextMarker = CHARINDEX(N'MX', @UpperText, @MarkerPosition + 2);
        SET @ColonPosition = CHARINDEX(N':', @Text, @MarkerPosition + 2);
        SET @AfterMx = SUBSTRING(@UpperText, @MarkerPosition + 2, 1);

        IF (@MarkerPosition = 1 OR SUBSTRING(@UpperText, @MarkerPosition - 1, 1) NOT LIKE N'[A-Z0-9]')
           AND @AfterMx IN (N'D', N'I', N' ', N'-', NCHAR(8211), NCHAR(8212))
           AND @ColonPosition > @MarkerPosition
           AND @ColonPosition <= @MarkerPosition + 120
           AND (@NextMarker = 0 OR @ColonPosition < @NextMarker)
           AND (CHARINDEX(N'-', SUBSTRING(@Text, @MarkerPosition, @ColonPosition - @MarkerPosition)) > 0
             OR CHARINDEX(NCHAR(8211), SUBSTRING(@Text, @MarkerPosition, @ColonPosition - @MarkerPosition)) > 0
             OR CHARINDEX(NCHAR(8212), SUBSTRING(@Text, @MarkerPosition, @ColonPosition - @MarkerPosition)) > 0)
        BEGIN
            SET @Header = LTRIM(RTRIM(SUBSTRING(@Text, @MarkerPosition, @ColonPosition - @MarkerPosition)));
            IF LEN(@Header) > 120 SET @Header = LEFT(@Header, 120);
            INSERT @Headers(SourceId, HeadingPosition, ColonPosition, NombreModulo)
            VALUES(@SourceId, @MarkerPosition, @ColonPosition, @Header);
        END;

        SET @SearchFrom = @MarkerPosition + 2;
        SET @MarkerPosition = CHARINDEX(N'MX', @UpperText, @SearchFrom);
    END;

    FETCH NEXT FROM source_cursor INTO @SourceId, @Text;
END;
CLOSE source_cursor;
DEALLOCATE source_cursor;

DECLARE @Parsed TABLE
(
    ParsedId int IDENTITY(1,1) PRIMARY KEY,
    OrdenMantenimientoId bigint NOT NULL,
    ReporteOrigen nvarchar(100) NOT NULL,
    MaquinaId int NOT NULL,
    NombreModulo nvarchar(120) NOT NULL,
    Falla nvarchar(2000) NOT NULL
);

DECLARE @HeaderId int, @CurrentSourceId int, @Start int, @Period int, @FollowingHeader int,
        @StatusPosition int, @EndPosition int, @Reason nvarchar(2000), @OrderId bigint,
        @Report nvarchar(100), @MachineId int, @ModuleName nvarchar(120);
DECLARE header_cursor CURSOR LOCAL FAST_FORWARD FOR
    SELECT h.HeaderId, h.SourceId, h.ColonPosition + 1, h.NombreModulo,
           s.OrdenMantenimientoId, s.ReporteOrigen, s.MaquinaId, s.FallaEncontrada
    FROM @Headers h JOIN @Sources s ON s.SourceId = h.SourceId
    ORDER BY h.SourceId, h.HeadingPosition;
DECLARE @CurrentFailure nvarchar(2000);
OPEN header_cursor;
FETCH NEXT FROM header_cursor INTO @HeaderId, @CurrentSourceId, @Start, @ModuleName, @OrderId, @Report, @MachineId, @CurrentFailure;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @UpperText = UPPER(@CurrentFailure);
    SET @Period = CHARINDEX(N'.', @CurrentFailure, @Start);
    SELECT @FollowingHeader = MIN(HeadingPosition)
    FROM @Headers
    WHERE SourceId = @CurrentSourceId AND HeadingPosition > (SELECT HeadingPosition FROM @Headers WHERE HeaderId = @HeaderId);

    SELECT @StatusPosition = MIN(Position)
    FROM (VALUES
        (NULLIF(CHARINDEX(N'EQUIPO SE ENCONTRO', @UpperText, @Start), 0)),
        (NULLIF(CHARINDEX(N'EQUIPO SE ENCONTRÃ“', @UpperText, @Start), 0)),
        (NULLIF(CHARINDEX(N'EQUIPO SE ENCONTRÓ', @UpperText, @Start), 0)),
        (NULLIF(CHARINDEX(N'EQUIPO DETENIDO', @UpperText, @Start), 0)),
        (NULLIF(CHARINDEX(N'EQUIPO OPERATIVO', @UpperText, @Start), 0)),
        (NULLIF(CHARINDEX(N'EQUIPO REQUIERE MANTENIMIENTO', @UpperText, @Start), 0)),
        (NULLIF(CHARINDEX(N'PRODUCCION:', @UpperText, @Start), 0)),
        (NULLIF(CHARINDEX(N'PRODUCCIÓN:', @UpperText, @Start), 0)),
        (NULLIF(CHARINDEX(N'TPH:', @UpperText, @Start), 0)),
        (NULLIF(CHARINDEX(N'TPHCARDCOUNT:', @UpperText, @Start), 0))
    ) AS cuts(Position)
    WHERE Position IS NOT NULL;

    SET @EndPosition = LEN(@CurrentFailure) + 1;
    IF @Period > @Start AND @Period < @EndPosition SET @EndPosition = @Period;
    IF @FollowingHeader IS NOT NULL AND @FollowingHeader > @Start AND @FollowingHeader < @EndPosition SET @EndPosition = @FollowingHeader;
    IF @StatusPosition IS NOT NULL AND @StatusPosition > @Start AND @StatusPosition < @EndPosition SET @EndPosition = @StatusPosition;

    SET @Reason = LTRIM(RTRIM(SUBSTRING(@CurrentFailure, @Start, CASE WHEN @EndPosition > @Start THEN @EndPosition - @Start ELSE 0 END)));
    SET @Reason = LTRIM(RTRIM(@Reason));
    IF RIGHT(@Reason, 1) = N'.' SET @Reason = LEFT(@Reason, LEN(@Reason) - 1);

    IF NULLIF(@Reason, N'') IS NOT NULL
        INSERT @Parsed(OrdenMantenimientoId, ReporteOrigen, MaquinaId, NombreModulo, Falla)
        SELECT @OrderId, @Report, @MachineId, @ModuleName, @Reason
        WHERE NOT EXISTS
        (
            SELECT 1 FROM @Parsed p
            WHERE p.OrdenMantenimientoId = @OrderId
              AND p.ReporteOrigen = @Report
              AND UPPER(p.NombreModulo) = UPPER(@ModuleName)
              AND UPPER(p.Falla) = UPPER(@Reason)
        );

    FETCH NEXT FROM header_cursor INTO @HeaderId, @CurrentSourceId, @Start, @ModuleName, @OrderId, @Report, @MachineId, @CurrentFailure;
END;
CLOSE header_cursor;
DEALLOCATE header_cursor;

-- En DC1, los encabezados del primer embosser corresponden al modulo oficial (1).
UPDATE parsed
SET NombreModulo = N'MX - Emboser (1)'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC1'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC1')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXEMBOSER', N'MXEMBOSER01', N'MXEMBOSER1', N'MXEMBOSE01', N'MXEMBOSE08',
         N'MXEMBOSSER', N'MXEMBOSSER01', N'MXEMBOSSER1');

-- En DC1, los encabezados historicos del segundo embosser corresponden al modulo oficial (2).
UPDATE parsed
SET NombreModulo = N'MX - Emboser (2)'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC1'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC1')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXEMBOSSER09', N'MXEMBOSSER9', N'MXEMBOSSER02', N'MXEMBOSSER2',
         N'MXEMBOSER09', N'MXEMBOSER9', N'MXEMBOSER02', N'MXEMBOSER2',
         N'MXEMBOSE02', N'MXEMBOSE2', N'MXEMBOSE29',
         N'MXEMBOSSER029', N'MXEMBOSER029',
         N'MXMÓDULO092DOEMBOSSER', N'MXMODULO092DOEMBOSSER');

-- En DC1, Card Cleaning / CardCleaning corresponde al modulo oficial Cleaning.
UPDATE parsed
SET NombreModulo = N'MX - Cleaning'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC1'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC1')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN
        (N'MXCARDCLEANING', N'MXMAGNETICCLEANING', N'MXMAGNETIC/CLEANING');

-- En DC1, MagsStripe es una variante de escritura de MX - MagStripe.
UPDATE parsed
SET NombreModulo = N'MX - MagStripe'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC1'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC1')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN (N'MXMAGSSTRIPE', N'MXMAGSTRIPE');

-- En DC1, Graphic / Graphics son variantes del nombre oficial MX - Grafix.
UPDATE parsed
SET NombreModulo = N'MX - Grafix'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC1'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC1')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN
        (N'MXGRAPHIC', N'MXGRAPHICS', N'MXGRAFIX', N'MXULTRAGRAFIX', N'MXULTRAGRAFIC');

-- Graphic / Graphics tambien son variantes del MX - Grafix oficial en DC2.
UPDATE parsed
SET NombreModulo = N'MX - Grafix'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC2')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN (N'MXGRAPHIC', N'MXGRAPHICS', N'MXGRAFIX');

-- En DC1, MX - Laser es el nombre abreviado de MX - Laser Gen350.
UPDATE parsed
SET NombreModulo = N'MX - Laser Gen350'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC1'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC1')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN (N'MXLASER', N'MXLASERGEN350');

-- En DC2, MX - Laser corresponde al modulo MX - Laser Gen2.
UPDATE parsed
SET NombreModulo = N'MX - Laser Gen2'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC2')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXLASER', N'MXLASERGEN2');

-- En DC5, MX - Laser corresponde al modulo MX - Laser Gen 4.
UPDATE parsed
SET NombreModulo = N'MX - Laser Gen 4'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC5'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC5')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXLASER', N'MXLASERGEN4');

-- En DC2, CardGard y CG son variantes del nombre oficial MX - CardGad.
UPDATE parsed
SET NombreModulo = N'MX - CardGad'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC2')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN (N'MXCARDGAD', N'MXCARDGARD', N'MXCARGARD', N'MXCG');

-- En DC2, Cleaning se enlaza al modulo oficial MX - Cleaning.
UPDATE parsed
SET NombreModulo = N'MX - Cleaning'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC2')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN (N'MXCLEANING', N'MXCLENAING');

-- En DC2, el nombre sin numero y Emboser 01 corresponden al modulo oficial (1).
UPDATE parsed
SET NombreModulo = N'MX - Emboser (1)'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC2')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXEMBOSER', N'MXEMBOSER01', N'MXEMBOSER1',
         N'MXEMBOSSER', N'MXEMBOSSER01', N'MXEMBOSSER1');

-- En DC2, Embose 02 es la variante observada del modulo MX - Emboser (2).
UPDATE parsed
SET NombreModulo = N'MX - Emboser (2)'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC2')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXEMBO02', N'MXEMBO2', N'MXEMBOSE02', N'MXEMBOSE2', N'MXEMBOSER02', N'MXEMBOSER2',
         N'MXEMBOSSER02', N'MXEMBOSSER2');

-- En DC4, Embose/Emboser se normaliza al modulo oficial MX - Emboser.
UPDATE parsed
SET NombreModulo = N'MX - Emboser'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC4'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC4')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXEMBOSE', N'MXEMBOSER', N'MXEMBOSSER');

-- En DC5, MX - Embose es una variante escrita del modulo MX - Emboser.
UPDATE parsed
SET NombreModulo = N'MX - Emboser'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC5'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC5')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXEMBOSE', N'MXEMBOSER', N'MXEMBOSSER');

-- En DC4, MX - Laser corresponde a MX - Laser Gen 325 (no al Laser Gen350 de DC1).
UPDATE parsed
SET NombreModulo = N'MX - Laser Gen 325'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'DC4'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'DC4')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXLASER', N'MXLASERGEN325');

-- En MC4, Feeder 1, Station blank y Feeder 3 son modulos distintos.
-- Los encabezados combinados (por ejemplo Feeder 01 / 02) quedan sin clasificar.
UPDATE parsed
SET NombreModulo = CASE
        WHEN normalized.ModuleKey IN (N'MXIFEEDER1', N'MXIFEEDER01') THEN N'MXI - Feeder 1'
        WHEN normalized.ModuleKey IN (N'MXIFEEDER2', N'MXIFEEDER02', N'MXISTATIONBLANK') THEN N'MXI - Station blank'
        ELSE N'MXI - Feeder 3'
    END
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
CROSS APPLY
(
    SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'/', N''), N'(', N''), N')', N'')) AS ModuleKey
) normalized
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'MC4'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'MC4')
  AND normalized.ModuleKey IN
        (N'MXIFEEDER1', N'MXIFEEDER01', N'MXIFEEDER2', N'MXIFEEDER02',
         N'MXISTATIONBLANK', N'MXIFEEDER3', N'MXIFEEDER03');

-- En MC4, MXI - Vertical identifica el modulo MXI - Stacker.
UPDATE parsed
SET NombreModulo = N'MXI - Stacker'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'MC4'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'MC4')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN (N'MXIVERTICAL', N'MXISTACKER');

-- En MC3, Feeder 1, 2 y 3 son modulos independientes; el encabezado debe identificar uno.
UPDATE parsed
SET NombreModulo = CASE
        WHEN normalized.ModuleKey IN (N'MXIFEEDER', N'MXIFEEDER1', N'MXIFEEDER01', N'MXIINSERTER01') THEN N'MXI - Feeder 1'
        WHEN normalized.ModuleKey IN (N'MXIFEEDER2', N'MXIFEEDER02', N'MXIINSERTE02', N'MXIINSERTER02', N'MXIINSERTER0203') THEN N'MXI - Feeder 2'
        ELSE N'MXI - Feeder 3'
    END
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
CROSS APPLY
(
    SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'/', N''), N'(', N''), N')', N'')) AS ModuleKey
) normalized
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'MC3'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'MC3')
  AND normalized.ModuleKey IN
        (N'MXIFEEDER', N'MXIFEEDER1', N'MXIFEEDER01', N'MXIFEEDER2', N'MXIFEEDER02',
         N'MXIFEEDER3', N'MXIFEEDER03', N'MXIINSERTER01', N'MXIINSERTE02', N'MXIINSERTER02',
         N'MXIINSERTER0203', N'MXIINSERTER03');

-- En MC2, Feeder 1 y Feeder 2 tambien son modulos independientes.
UPDATE parsed
SET NombreModulo = CASE
        WHEN UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
             LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
             N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
             (N'MXIFEEDER', N'MXIFEEDER1', N'MXIFEEDER01', N'MXIINSERTADOR01', N'MXIINSERTER01', N'MXIFEEDES') THEN N'MXI - Feeder 1'
        ELSE N'MXI - Feeder 2'
    END
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'MC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'MC2')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'(', N''), N')', N'')) IN
        (N'MXIFEEDER', N'MXIFEEDER1', N'MXIFEEDER01', N'MXIFEEDES', N'MXIFEEDER2', N'MXIFEEDER02',
         N'MXIINSERTADOR01', N'MXIINSERTER01', N'MXIINSERTADOR02', N'MXIINSERTER02',
         N'MXIINSERTADOR2', N'MXIINSERTER2');

-- Variantes de escritura de CardAffixer en MC2.
UPDATE parsed
SET NombreModulo = N'MXD - CardAffixer'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
CROSS APPLY
(
    SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'/', N'')) AS ModuleKey
) normalized
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'MC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'MC2')
  AND normalized.ModuleKey IN (N'MXDCARDAFFDIXER', N'MXDCARDAFDDIXER', N'MXDCARDAFFISER', N'MXDCARDAFFIXER');

-- MC3 registra el nombre con espacio: MXD - Card Affixer.
UPDATE parsed
SET NombreModulo = N'MXD - Card Affixer'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
CROSS APPLY
(
    SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'/', N'')) AS ModuleKey
) normalized
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'MC3'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'MC3')
  AND normalized.ModuleKey IN (N'MXDCARDAFFIXING', N'MXDCARDAFFIXER', N'MXDCARDAFFDIXER');

-- En MC3, FormBuffer corresponde al modulo MXD - Form Buffer.
UPDATE parsed
SET NombreModulo = N'MXD - Form Buffer'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
CROSS APPLY
(
    SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'/', N'')) AS ModuleKey
) normalized
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'MC3'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'MC3')
  AND normalized.ModuleKey IN (N'MXIFORMBUFFER', N'MXDFORMBUFFER');

-- En MC2, MX - Folder se normaliza al modulo catalogado MXD - Folder.
UPDATE parsed
SET NombreModulo = N'MXD - Folder'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'MC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'MC2')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN (N'MXFOLDER', N'MXDFOLDER');

-- En MC2, Ultralabel se registra en el catalogo como MX - Label.
UPDATE parsed
SET NombreModulo = N'MX - Label'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) = N'MC2'
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) = N'MC2')
  AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N'')) IN (N'MXULTRALABEL', N'MXLABEL');

-- DC4 y DC5 usan MX - Smart Card; SamrtCard y SC son variantes observadas.
UPDATE parsed
SET NombreModulo = N'MX - Smart Card'
FROM @Parsed parsed
JOIN core.Maquina machine ON machine.MaquinaId = parsed.MaquinaId
CROSS APPLY
(
    SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
        LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
        N'#', N''), N'.', N''), N',', N''), N'/', N'')) AS ModuleKey
) normalized
WHERE (UPPER(LTRIM(RTRIM(machine.Nombre))) IN (N'DC4', N'DC5')
    OR UPPER(LTRIM(RTRIM(machine.Codigo))) IN (N'DC4', N'DC5'))
  AND normalized.ModuleKey IN (N'MXSMARTCARD', N'MXSAMRTCARD', N'MXSC');

BEGIN TRY
    BEGIN TRANSACTION;

    SELECT * INTO maintenance.DetalleModulo_ExtractBackup_20261209
    FROM maintenance.DetalleModulo;

    DELETE FROM maintenance.DetalleModulo;

    INSERT maintenance.DetalleModulo
        (OrdenMantenimientoId, ModuloId, NombreModulo, Falla, Accion, FechaRegistroUtc,
         PiezaOrigen, DetalleOrigen, ReporteOrigen)
    SELECT parsed.OrdenMantenimientoId,
           matched.ModuloId,
           parsed.NombreModulo,
           parsed.Falla,
           NULL,
           SYSUTCDATETIME(),
           NULL,
           NULL,
           parsed.ReporteOrigen
    FROM @Parsed parsed
    OUTER APPLY
    (
        SELECT TOP (1) module.ModuloId
        FROM maintenance.Modulo module
        WHERE module.MaquinaId = parsed.MaquinaId
          AND module.Activo = 1
          AND UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                LTRIM(RTRIM(module.Nombre)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
                N'(', N''), N')', N''), N'#', N''), N'.', N''), N',', N''))
              = UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
                LTRIM(RTRIM(parsed.NombreModulo)), N' ', N''), N'-', N''), NCHAR(8211), N''), NCHAR(8212), N''),
                N'(', N''), N')', N''), N'#', N''), N'.', N''), N',', N''))
        ORDER BY module.ModuloId
    ) matched;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT N'Ordenes fuente con ReporteOrigen' AS Resultado, COUNT_BIG(*) AS Cantidad FROM @Sources
UNION ALL
SELECT N'Fragmentos de modulo extraidos', COUNT_BIG(*) FROM @Parsed
UNION ALL
SELECT N'Detalles guardados', COUNT_BIG(*) FROM maintenance.DetalleModulo
UNION ALL
SELECT N'Detalles vinculados a maintenance.Modulo', COUNT_BIG(*) FROM maintenance.DetalleModulo WHERE ModuloId IS NOT NULL
UNION ALL
SELECT N'Detalles pendientes de vincular al catalogo', COUNT_BIG(*) FROM maintenance.DetalleModulo WHERE ModuloId IS NULL;

SELECT TOP (100) d.ReporteOrigen, m.Nombre AS Maquina, d.NombreModulo, d.Falla, d.ModuloId
FROM maintenance.DetalleModulo d
JOIN maintenance.OrdenMantenimiento o ON o.OrdenMantenimientoId = d.OrdenMantenimientoId
JOIN core.Maquina m ON m.MaquinaId = o.MaquinaId
ORDER BY d.ReporteOrigen, m.Nombre, d.NombreModulo;
