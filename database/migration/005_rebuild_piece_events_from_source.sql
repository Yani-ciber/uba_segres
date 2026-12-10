/*
   Reconstruye maintenance.PiezaMantenimiento desde OrdenMantenimiento.RepuestosOrigen.
   Solo crea eventos para códigos presentes en inventory.Repuesto.
   Copia los vínculos actuales a una tabla de respaldo antes de reemplazarlos.
   No modifica OrdenMantenimiento.RepuestosOrigen, inventory.Repuesto ni el stock.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51220, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;
IF COL_LENGTH(N'maintenance.PiezaMantenimiento', N'PiezaNombreOrigen') IS NULL
    THROW 51221, 'Ejecuta primero schema/007_piece_event_name.sql.', 1;
IF COL_LENGTH(N'maintenance.OrdenMantenimiento', N'RepuestosOrigen') IS NULL
    THROW 51222, 'No existe maintenance.OrdenMantenimiento.RepuestosOrigen.', 1;

IF OBJECT_ID(N'tempdb..#PiezasParseadas') IS NOT NULL DROP TABLE #PiezasParseadas;
IF OBJECT_ID(N'tempdb..#Marcadores') IS NOT NULL DROP TABLE #Marcadores;
IF OBJECT_ID(N'tempdb..#Tokens') IS NOT NULL DROP TABLE #Tokens;

IF OBJECT_ID(N'maintenance.PiezaMantenimiento_RebuildBackupV2', N'U') IS NULL
BEGIN
    SELECT
        CAST(NULL AS uniqueidentifier) AS BackupBatchId,
        CAST(NULL AS datetime2(0)) AS BackupUtc,
        CAST(pm.PiezaMantenimientoId AS bigint) AS PiezaMantenimientoIdOrigen,
        pm.OrdenMantenimientoId,
        pm.PiezaId,
        pm.Cantidad,
        pm.Cabezal,
        pm.ReporteOrigen,
        pm.FechaRegistroUtc,
        pm.PiezaNombreOrigen
    INTO maintenance.PiezaMantenimiento_RebuildBackupV2
    FROM maintenance.PiezaMantenimiento AS pm
    WHERE 1 = 0;
END;

CREATE TABLE #Tokens (
    OrdenMantenimientoId bigint NOT NULL,
    Numero int NOT NULL,
    Token nvarchar(max) NOT NULL,
    CONSTRAINT PK_Tokens PRIMARY KEY (OrdenMantenimientoId, Numero)
);

DECLARE
    @OrdenId bigint,
    @Texto nvarchar(max),
    @Pos int,
    @Fin int,
    @Numero int,
    @Token nvarchar(max),
    @Longitud int;

DECLARE source_cursor CURSOR LOCAL FAST_FORWARD FOR
    SELECT OrdenMantenimientoId, RepuestosOrigen
    FROM maintenance.OrdenMantenimiento
    WHERE NULLIF(LTRIM(RTRIM(RepuestosOrigen)), N'') IS NOT NULL;

OPEN source_cursor;
FETCH NEXT FROM source_cursor INTO @OrdenId, @Texto;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @Texto = REPLACE(REPLACE(REPLACE(@Texto, CHAR(13), N' '), CHAR(10), N' '), CHAR(9), N' ');
    WHILE CHARINDEX(N'  ', @Texto) > 0 SET @Texto = REPLACE(@Texto, N'  ', N' ');
    SET @Texto = LTRIM(RTRIM(@Texto));
    SET @Pos = 1;
    SET @Numero = 0;
    SET @Longitud = LEN(@Texto);

    WHILE @Pos <= @Longitud
    BEGIN
        SET @Fin = CHARINDEX(N' ', @Texto, @Pos);
        IF @Fin = 0
        BEGIN
            SET @Token = SUBSTRING(@Texto, @Pos, @Longitud - @Pos + 1);
            SET @Pos = @Longitud + 1;
        END
        ELSE
        BEGIN
            SET @Token = SUBSTRING(@Texto, @Pos, @Fin - @Pos);
            SET @Pos = @Fin + 1;
        END;

        IF @Token <> N''
        BEGIN
            SET @Numero += 1;
            INSERT #Tokens (OrdenMantenimientoId, Numero, Token)
            VALUES (@OrdenId, @Numero, @Token);
        END;
    END;

    FETCH NEXT FROM source_cursor INTO @OrdenId, @Texto;
END;
CLOSE source_cursor;
DEALLOCATE source_cursor;

/* A marker is a quantity token followed by a 6–8 digit code and a 3–4 digit suffix. */
CREATE TABLE #Marcadores (
    OrdenMantenimientoId bigint NOT NULL,
    NumeroCantidad int NOT NULL,
    NumeroCodigo int NOT NULL,
    Cantidad int NOT NULL,
    Codigo nvarchar(100) NOT NULL,
    CONSTRAINT PK_Marcadores PRIMARY KEY (OrdenMantenimientoId, NumeroCantidad)
);

INSERT #Marcadores (OrdenMantenimientoId, NumeroCantidad, NumeroCodigo, Cantidad, Codigo)
SELECT q.OrdenMantenimientoId, q.Numero, c.Numero, TRY_CONVERT(int, q.Token), c.Token
FROM #Tokens AS q
JOIN #Tokens AS c
  ON c.OrdenMantenimientoId = q.OrdenMantenimientoId
 AND c.Numero = q.Numero + 1
CROSS APPLY (VALUES (CHARINDEX(N'-', c.Token))) AS dash(Posicion)
WHERE LEN(q.Token) BETWEEN 1 AND 3
  AND q.Token COLLATE Latin1_General_100_BIN2 NOT LIKE N'%[^0-9]%'
  AND TRY_CONVERT(int, q.Token) > 0
  AND dash.Posicion BETWEEN 7 AND 9
  AND LEN(c.Token) - dash.Posicion BETWEEN 3 AND 4
  AND LEFT(c.Token, dash.Posicion - 1) COLLATE Latin1_General_100_BIN2 NOT LIKE N'%[^0-9]%'
  AND SUBSTRING(c.Token, dash.Posicion + 1, LEN(c.Token) - dash.Posicion)
      COLLATE Latin1_General_100_BIN2 NOT LIKE N'%[^0-9]%';

;WITH MarkersWithNext AS (
    SELECT m.*,
           LEAD(m.NumeroCantidad) OVER (
               PARTITION BY m.OrdenMantenimientoId ORDER BY m.NumeroCantidad
           ) AS SiguienteCantidad
    FROM #Marcadores AS m
)
SELECT m.OrdenMantenimientoId, m.Cantidad, m.Codigo,
       LTRIM(RTRIM(COALESCE(descriptionText.Nombre, N''))) AS NombreOrigen
INTO #PiezasParseadas
FROM MarkersWithNext AS m
OUTER APPLY (
    SELECT STRING_AGG(CONVERT(nvarchar(max), t.Token), N' ')
               WITHIN GROUP (ORDER BY t.Numero) AS Nombre
    FROM #Tokens AS t
    WHERE t.OrdenMantenimientoId = m.OrdenMantenimientoId
      AND t.Numero > m.NumeroCodigo
      AND (m.SiguienteCantidad IS NULL OR t.Numero < m.SiguienteCantidad)
) AS descriptionText;

IF EXISTS (SELECT 1 FROM maintenance.PiezaMantenimiento)
   AND NOT EXISTS (
       SELECT 1
       FROM #PiezasParseadas AS p
       JOIN inventory.Repuesto AS i
         ON UPPER(LTRIM(RTRIM(i.Codigo))) = UPPER(LTRIM(RTRIM(p.Codigo)))
       WHERE NULLIF(p.NombreOrigen, N'') IS NOT NULL
   )
    THROW 51223, 'No se detectaron piezas válidas en RepuestosOrigen; no se limpió PiezaMantenimiento.', 1;

DECLARE @Respaldo int, @VinculosPrevios int, @Insertados int;
DECLARE @Lote uniqueidentifier = NEWID();

BEGIN TRY
    BEGIN TRANSACTION;

    SELECT @VinculosPrevios = COUNT(*) FROM maintenance.PiezaMantenimiento;
    INSERT maintenance.PiezaMantenimiento_RebuildBackupV2 (
        BackupBatchId, BackupUtc, PiezaMantenimientoIdOrigen, OrdenMantenimientoId,
        PiezaId, Cantidad, Cabezal, ReporteOrigen, FechaRegistroUtc, PiezaNombreOrigen
    )
    SELECT @Lote, SYSUTCDATETIME(), pm.PiezaMantenimientoId, pm.OrdenMantenimientoId,
           pm.PiezaId, pm.Cantidad, pm.Cabezal, pm.ReporteOrigen, pm.FechaRegistroUtc,
           pm.PiezaNombreOrigen
    FROM maintenance.PiezaMantenimiento AS pm;
    SET @Respaldo = @@ROWCOUNT;

    /* Reuse the maintenance catalog when present; add only inventory-known codes. */
    INSERT maintenance.PiezaCatalogo (Codigo, Nombre, VidaUtil, UnidadContador, Activa)
    SELECT DISTINCT LTRIM(RTRIM(i.Codigo)), i.Nombre, NULL, NULL, 0
    FROM #PiezasParseadas AS p
    JOIN inventory.Repuesto AS i
      ON UPPER(LTRIM(RTRIM(i.Codigo))) = UPPER(LTRIM(RTRIM(p.Codigo)))
    WHERE NULLIF(p.NombreOrigen, N'') IS NOT NULL
      AND NOT EXISTS (
          SELECT 1 FROM maintenance.PiezaCatalogo AS c
          WHERE UPPER(LTRIM(RTRIM(c.Codigo))) = UPPER(LTRIM(RTRIM(i.Codigo)))
      );

    DELETE FROM maintenance.PiezaMantenimiento;

    INSERT maintenance.PiezaMantenimiento (
        OrdenMantenimientoId, PiezaId, Cantidad, ReporteOrigen,
        FechaRegistroUtc, PiezaNombreOrigen
    )
    SELECT p.OrdenMantenimientoId, c.PiezaId, p.Cantidad, o.ReporteOrigen,
           SYSUTCDATETIME(), LEFT(p.NombreOrigen, 100)
    FROM #PiezasParseadas AS p
    JOIN maintenance.OrdenMantenimiento AS o
      ON o.OrdenMantenimientoId = p.OrdenMantenimientoId
    JOIN inventory.Repuesto AS i
      ON UPPER(LTRIM(RTRIM(i.Codigo))) = UPPER(LTRIM(RTRIM(p.Codigo)))
    JOIN maintenance.PiezaCatalogo AS c
      ON UPPER(LTRIM(RTRIM(c.Codigo))) = UPPER(LTRIM(RTRIM(i.Codigo)))
    WHERE NULLIF(p.NombreOrigen, N'') IS NOT NULL;
    SET @Insertados = @@ROWCOUNT;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT @Lote AS LoteDeRespaldo,
       @VinculosPrevios AS VinculosAntes,
       @Respaldo AS VinculosRespaldados,
       @Insertados AS VinculosReconstruidos,
       (SELECT COUNT(*) FROM #PiezasParseadas) AS PartesDetectadasEnOrigen,
       (SELECT COUNT(*)
        FROM #PiezasParseadas AS p
        WHERE NOT EXISTS (
            SELECT 1 FROM inventory.Repuesto AS i
            WHERE UPPER(LTRIM(RTRIM(i.Codigo))) = UPPER(LTRIM(RTRIM(p.Codigo)))
        )) AS PartesOmitidasCodigoNoInventariado,
       (SELECT COUNT(*) FROM maintenance.PiezaMantenimiento) AS VinculosActuales;

/* Detalle de códigos reconocidos en el texto, pero ausentes del inventario. */
SELECT o.ReporteOrigen, m.Nombre AS Maquina, p.Cantidad, p.Codigo,
       LEFT(p.NombreOrigen, 200) AS DescripcionOrigen
FROM #PiezasParseadas AS p
JOIN maintenance.OrdenMantenimiento AS o
  ON o.OrdenMantenimientoId = p.OrdenMantenimientoId
LEFT JOIN core.Maquina AS m
  ON m.MaquinaId = o.MaquinaId
WHERE NOT EXISTS (
    SELECT 1 FROM inventory.Repuesto AS i
    WHERE UPPER(LTRIM(RTRIM(i.Codigo))) = UPPER(LTRIM(RTRIM(p.Codigo)))
)
ORDER BY o.ReporteOrigen, p.Codigo;

/* Source rows that did not contain a recognizable quantity + code pattern. */
SELECT o.ReporteOrigen, m.Nombre AS Maquina, o.RepuestosOrigen
FROM maintenance.OrdenMantenimiento AS o
LEFT JOIN core.Maquina AS m ON m.MaquinaId = o.MaquinaId
WHERE NULLIF(LTRIM(RTRIM(o.RepuestosOrigen)), N'') IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM #Marcadores AS marker
      WHERE marker.OrdenMantenimientoId = o.OrdenMantenimientoId
  )
ORDER BY o.ReporteOrigen;

/* Muestra la relación final con la llave del reporte de la orden. */
SELECT o.ReporteOrigen, m.Nombre AS Maquina, c.Codigo, c.Nombre AS Repuesto,
       pm.Cantidad, pm.PiezaNombreOrigen AS DescripcionEnReporte
FROM maintenance.PiezaMantenimiento AS pm
JOIN maintenance.OrdenMantenimiento AS o
  ON o.OrdenMantenimientoId = pm.OrdenMantenimientoId
JOIN core.Maquina AS m ON m.MaquinaId = o.MaquinaId
JOIN maintenance.PiezaCatalogo AS c ON c.PiezaId = pm.PiezaId
ORDER BY o.ReporteOrigen, c.Codigo;
