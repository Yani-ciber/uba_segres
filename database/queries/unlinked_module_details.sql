/* Read-only: failure details that are not linked to a catalog module. */
SET NOCOUNT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51200, 'Select UBA_SEGRES_V2 before running this query.', 1;

-- Detail list: use ReporteOrigen to identify each record for correction.
SELECT
    detail.ReporteOrigen,
    machine.Nombre AS Maquina,
    COALESCE(NULLIF(LTRIM(RTRIM(detail.NombreModulo)), N''), N'(sin nombre de modulo)') AS ModuloDetectado,
    detail.Falla
FROM maintenance.DetalleModulo AS detail
JOIN maintenance.OrdenMantenimiento AS orderRow
    ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
JOIN core.Maquina AS machine
    ON machine.MaquinaId = orderRow.MaquinaId
WHERE detail.ModuloId IS NULL
ORDER BY machine.Nombre, detail.NombreModulo, detail.ReporteOrigen;

-- Summary: repeated unresolved names, to prioritize alias normalization.
SELECT
    machine.Nombre AS Maquina,
    COALESCE(NULLIF(LTRIM(RTRIM(detail.NombreModulo)), N''), N'(sin nombre de modulo)') AS ModuloDetectado,
    COUNT_BIG(*) AS CantidadReportes,
    MIN(detail.ReporteOrigen) AS PrimerReporte,
    MAX(detail.ReporteOrigen) AS UltimoReporte
FROM maintenance.DetalleModulo AS detail
JOIN maintenance.OrdenMantenimiento AS orderRow
    ON orderRow.OrdenMantenimientoId = detail.OrdenMantenimientoId
JOIN core.Maquina AS machine
    ON machine.MaquinaId = orderRow.MaquinaId
WHERE detail.ModuloId IS NULL
GROUP BY machine.Nombre,
         COALESCE(NULLIF(LTRIM(RTRIM(detail.NombreModulo)), N''), N'(sin nombre de modulo)')
ORDER BY machine.Nombre, COUNT_BIG(*) DESC, ModuloDetectado;
