/*
   KPI-5: reportes correctivos y otros por máquina y módulo durante 2026.
   Usa el catálogo oficial activo de maintenance.ModuloAlias (EsCanonico = 1),
   reconoce varios encabezados MX en la misma FallaEncontrada y no modifica datos.
   Requiere haber ejecutado schema/027_machine_module_catalog.sql.
*/
SET NOCOUNT ON;

DECLARE @Desde date = '20260101';
DECLARE @Hasta date = '20270101';

;WITH OrdenesElegibles AS
(
    SELECT
        o.OrdenMantenimientoId,
        o.ReporteOrigen,
        o.MaquinaId,
        m.Nombre AS Maquina,
        COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) AS Fecha,
        COALESCE(o.FallaEncontrada, N'') AS FallaEncontrada
    FROM maintenance.OrdenMantenimiento AS o
    INNER JOIN maintenance.TipoMantenimiento AS t
        ON t.TipoMantenimientoId = o.TipoMantenimientoId
    INNER JOIN core.Maquina AS m
        ON m.MaquinaId = o.MaquinaId
    WHERE UPPER(LTRIM(RTRIM(t.Nombre))) IN (N'CORRECTIVO', N'OTROS')
      AND REPLACE(REPLACE(REPLACE(UPPER(LTRIM(RTRIM(m.Nombre))), N' ', N''), N'-', N''), N'_', N'') <> N'STANDBY'
      AND COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) >= @Desde
      AND COALESCE(o.FechaSolicitud, o.FechaInicio, o.FechaFin) < @Hasta
),
ModulosOficiales AS
(
    SELECT DISTINCT
        modulo.MaquinaId,
        modulo.ModuloId,
        modulo.Nombre AS NombreModulo
    FROM maintenance.Modulo AS modulo
    INNER JOIN maintenance.ModuloAlias AS canonico
        ON canonico.MaquinaId = modulo.MaquinaId
       AND canonico.ModuloId = modulo.ModuloId
       AND canonico.Activo = 1
       AND canonico.EsCanonico = 1
    WHERE modulo.Activo = 1
),
AliasCatalogo AS
(
    SELECT
        oficial.MaquinaId,
        oficial.ModuloId,
        oficial.NombreModulo,
        oficial.NombreModulo AS Alias
    FROM ModulosOficiales AS oficial

    UNION

    SELECT
        oficial.MaquinaId,
        oficial.ModuloId,
        oficial.NombreModulo,
        alias.Alias
    FROM ModulosOficiales AS oficial
    INNER JOIN maintenance.ModuloAlias AS alias
        ON alias.MaquinaId = oficial.MaquinaId
       AND alias.ModuloId = oficial.ModuloId
       AND alias.Activo = 1
),
AliasClavesBase AS
(
    SELECT DISTINCT
        catalogo.MaquinaId,
        catalogo.ModuloId,
        catalogo.NombreModulo,
        clave.RawKey
    FROM AliasCatalogo AS catalogo
    CROSS APPLY
    (
        SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            LTRIM(RTRIM(catalogo.Alias)),
            N' ', N''), NCHAR(9), N''), N'-', N''), N'–', N''), N'—', N''),
            N'(', N''), N')', N''), N'#', N''), N'.', N''), N',', N'')) AS RawKey
    ) AS clave
),
AliasClaves AS
(
    SELECT
        base.MaquinaId,
        base.ModuloId,
        base.NombreModulo,
        CASE
            WHEN LEFT(base.RawKey, 3) IN (N'MXD', N'MXI') THEN SUBSTRING(base.RawKey, 4, 160)
            WHEN LEFT(base.RawKey, 2) = N'MX' THEN SUBSTRING(base.RawKey, 3, 160)
            ELSE base.RawKey
        END AS ModuleKey
    FROM AliasClavesBase AS base
),
Marcadores AS
(
    SELECT
        orden.OrdenMantenimientoId,
        orden.ReporteOrigen,
        orden.MaquinaId,
        orden.Maquina,
        orden.Fecha,
        orden.FallaEncontrada,
        CONVERT(int, CHARINDEX(N'MX', UPPER(orden.FallaEncontrada), 1)) AS Posicion,
        CONVERT(int, 1) AS NumeroMarcador
    FROM OrdenesElegibles AS orden
    WHERE CHARINDEX(N'MX', UPPER(orden.FallaEncontrada), 1) > 0

    UNION ALL

    SELECT
        marcador.OrdenMantenimientoId,
        marcador.ReporteOrigen,
        marcador.MaquinaId,
        marcador.Maquina,
        marcador.Fecha,
        marcador.FallaEncontrada,
        CONVERT(int, CHARINDEX(N'MX', UPPER(marcador.FallaEncontrada), marcador.Posicion + 2)),
        marcador.NumeroMarcador + 1
    FROM Marcadores AS marcador
    WHERE marcador.Posicion > 0
      AND marcador.NumeroMarcador < 200
),
EncabezadosBase AS
(
    SELECT
        marcador.OrdenMantenimientoId,
        marcador.ReporteOrigen,
        marcador.MaquinaId,
        marcador.Maquina,
        marcador.Fecha,
        encabezado.Texto AS Encabezado,
        clave.RawKey
    FROM Marcadores AS marcador
    CROSS APPLY
    (
        SELECT CHARINDEX(N':', marcador.FallaEncontrada, marcador.Posicion) AS PosicionDosPuntos
    ) AS dosPuntos
    CROSS APPLY
    (
        SELECT LTRIM(RTRIM(SUBSTRING(
            marcador.FallaEncontrada,
            marcador.Posicion,
            CASE WHEN dosPuntos.PosicionDosPuntos > marcador.Posicion
                THEN dosPuntos.PosicionDosPuntos - marcador.Posicion ELSE 0 END))) AS Texto
    ) AS encabezado
    CROSS APPLY
    (
        SELECT UPPER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            encabezado.Texto,
            N' ', N''), NCHAR(9), N''), N'-', N''), N'–', N''), N'—', N''),
            N'(', N''), N')', N''), N'#', N''), N'.', N''), N',', N'')) AS RawKey
    ) AS clave
    WHERE marcador.Posicion > 0
      AND dosPuntos.PosicionDosPuntos > marcador.Posicion
      AND (marcador.Posicion = 1 OR SUBSTRING(UPPER(marcador.FallaEncontrada), marcador.Posicion - 1, 1) NOT LIKE N'[A-Z0-9]')
      AND SUBSTRING(UPPER(marcador.FallaEncontrada), marcador.Posicion + 2, 1) IN (N'D', N'I', N' ', N'-', N'–', N'—')
),
Encabezados AS
(
    SELECT
        encabezado.OrdenMantenimientoId,
        encabezado.ReporteOrigen,
        encabezado.MaquinaId,
        encabezado.Maquina,
        encabezado.Fecha,
        encabezado.Encabezado,
        CASE
            WHEN LEFT(encabezado.RawKey, 3) IN (N'MXD', N'MXI') THEN SUBSTRING(encabezado.RawKey, 4, 160)
            WHEN LEFT(encabezado.RawKey, 2) = N'MX' THEN SUBSTRING(encabezado.RawKey, 3, 160)
            ELSE encabezado.RawKey
        END AS ModuleKey
    FROM EncabezadosBase AS encabezado
),
OrdenModulo AS
(
    -- Distinct evita contar dos veces un módulo si se menciona más de una vez en el mismo reporte.
    SELECT DISTINCT
        encabezado.OrdenMantenimientoId,
        encabezado.ReporteOrigen,
        encabezado.Fecha,
        encabezado.MaquinaId,
        encabezado.Maquina,
        alias.ModuloId,
        alias.NombreModulo
    FROM Encabezados AS encabezado
    INNER JOIN AliasClaves AS alias
        ON alias.MaquinaId = encabezado.MaquinaId
       AND alias.ModuleKey = encabezado.ModuleKey
)
SELECT
    Maquina,
    NombreModulo AS Modulo,
    COUNT(*) AS OrdenesConFalla,
    CASE WHEN COUNT(*) > 1 THEN COUNT(*) - 1 ELSE 0 END AS Repeticiones,
    MIN(Fecha) AS PrimeraFecha,
    MAX(Fecha) AS UltimaFecha
FROM OrdenModulo
GROUP BY MaquinaId, Maquina, ModuloId, NombreModulo
ORDER BY Maquina, OrdenesConFalla DESC, NombreModulo
OPTION (MAXRECURSION 0);
