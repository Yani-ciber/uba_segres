/* Adapt the audited legacy billing view to V2 maintenance and billing tables. */
IF DB_NAME() NOT IN (N'UBA_SEGRES_V2', N'SEGRES_DEMO_ANONIMIZADA')
    THROW 51700, 'FacturaReglaCosto solo puede instalarse en UBA_SEGRES_V2 o SEGRES_DEMO_ANONIMIZADA.', 1;
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER VIEW billing.FacturaReglaCosto
AS
WITH MantenimientoV2 AS
(
    SELECT
        o.MaquinaId,
        CONVERT(date, COALESCE(o.FechaSolicitud, o.FechaInicio)) AS Fecha,
        o.ReporteOrigen AS Reporte,
        /* Legacy rows may store empty STAND BY times as midnight sentinels. */
        CASE
            WHEN standby.EsStandBy = 1 THEN NULL
            WHEN o.FechaInicio IS NULL THEN NULL
            WHEN CONVERT(time(0), o.FechaInicio) = CONVERT(time(0), '00:00')
                 AND o.FechaFin IS NULL THEN NULL
            ELSE CONVERT(time(0), o.FechaInicio)
        END AS HoraLlegada,
        CASE WHEN standby.EsStandBy = 1 THEN NULL ELSE CONVERT(time(0), o.FechaFin) END AS HoraSalida,
        m.Nombre AS Maquina,
        COALESCE(NULLIF(o.TipoOrigen, N''), NULLIF(t.Codigo, N''), t.Nombre) AS Tipo,
        COALESCE(NULLIF(LTRIM(RTRIM(o.DiaSemanaOrigen)), N''),
            CASE ((DATEPART(WEEKDAY, CONVERT(date, COALESCE(o.FechaSolicitud, o.FechaInicio))) + @@DATEFIRST - 2) % 7) + 1
                WHEN 7 THEN N'DOMINGO'
                WHEN 6 THEN N'SABADO'
                ELSE N'SEMANA'
            END) AS Dia,
        CASE WHEN f.Fecha IS NULL THEN CONVERT(bit, 0) ELSE CONVERT(bit, 1) END AS EsFeriado
    FROM maintenance.OrdenMantenimiento o
    INNER JOIN core.Maquina m ON m.MaquinaId = o.MaquinaId
    LEFT JOIN maintenance.TipoMantenimiento t ON t.TipoMantenimientoId = o.TipoMantenimientoId
    LEFT JOIN core.Feriado f ON f.Fecha = CONVERT(date, COALESCE(o.FechaSolicitud, o.FechaInicio))
    CROSS APPLY
    (
        SELECT CASE
            WHEN o.HoraReinicio IS NULL
                 AND (o.FechaInicio IS NULL OR CONVERT(time(0), o.FechaInicio) = CONVERT(time(0), '00:00'))
                 AND (o.FechaFin IS NULL OR CONVERT(time(0), o.FechaFin) = CONVERT(time(0), '00:00'))
                 AND
                 (
                    UPPER(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(o.TipoOrigen)), N' ', N''), N'-', N''), N'_', N'')) = N'STANDBY'
                    OR UPPER(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(t.Codigo)), N' ', N''), N'-', N''), N'_', N'')) = N'STANDBY'
                    OR UPPER(REPLACE(REPLACE(REPLACE(LTRIM(RTRIM(t.Nombre)), N' ', N''), N'-', N''), N'_', N'')) = N'STANDBY'
                 )
                THEN CONVERT(bit, 1)
            ELSE CONVERT(bit, 0)
        END AS EsStandBy
    ) standby
),
DiaServicio AS
(
    SELECT *,
        CASE
            WHEN EsFeriado = 1 THEN N'Feriado'
            WHEN UPPER(Dia) = N'DOMINGO' THEN N'Domingo'
            WHEN UPPER(Dia) COLLATE Latin1_General_100_CI_AI = N'SABADO' THEN N'Sabado'
            ELSE N'Semana'
        END AS TipoDia,
        CASE WHEN HoraLlegada IS NULL AND HoraSalida IS NULL THEN CONVERT(bit, 1) ELSE CONVERT(bit, 0) END AS EsStandBy
    FROM MantenimientoV2
),
DetalleRegla AS
(
    SELECT
        d.Fecha, d.Reporte, d.HoraLlegada, d.HoraSalida, d.MaquinaId, d.Maquina, d.TipoDia,
        r.Descripcion, r.TarifaHora,
        CASE WHEN r.EsStandBy = 1 THEN 0
            WHEN DATEDIFF(MINUTE,
                    CASE WHEN d.HoraLlegada > r.HoraInicio THEN d.HoraLlegada ELSE r.HoraInicio END,
                    CASE WHEN d.HoraSalida < r.HoraFin THEN d.HoraSalida ELSE r.HoraFin END) > 0
                THEN DATEDIFF(MINUTE,
                    CASE WHEN d.HoraLlegada > r.HoraInicio THEN d.HoraLlegada ELSE r.HoraInicio END,
                    CASE WHEN d.HoraSalida < r.HoraFin THEN d.HoraSalida ELSE r.HoraFin END)
                ELSE 0 END AS Minutos,
        CASE WHEN r.EsStandBy = 1 THEN r.TarifaHora
            ELSE DATEDIFF(MINUTE,
                    CASE WHEN d.HoraLlegada > r.HoraInicio THEN d.HoraLlegada ELSE r.HoraInicio END,
                    CASE WHEN d.HoraSalida < r.HoraFin THEN d.HoraSalida ELSE r.HoraFin END) / 60.0 * r.TarifaHora
            END AS Monto
    FROM DiaServicio d
    INNER JOIN billing.ReglaCosto r
        ON r.TipoDia = d.TipoDia
        AND r.EsStandBy = d.EsStandBy
        AND (r.EsStandBy = 1 OR (d.HoraLlegada < r.HoraFin AND d.HoraSalida > r.HoraInicio))
    WHERE d.Tipo <> N'P'
        AND r.Descripcion IS NOT NULL
        AND
        (
            d.TipoDia = N'Feriado'
            OR d.TipoDia = N'Domingo'
            OR (d.HoraLlegada IS NULL AND d.HoraSalida IS NULL)
            OR (d.TipoDia = N'Sabado' AND (d.HoraLlegada < CONVERT(time(0), '09:00') OR d.HoraSalida > CONVERT(time(0), '12:00')))
            OR (d.TipoDia = N'Semana' AND (d.HoraLlegada < CONVERT(time(0), '09:00') OR d.HoraSalida > CONVERT(time(0), '18:00')))
        )
),
Resumen AS
(
    SELECT
        Fecha, Reporte, HoraLlegada, HoraSalida, MaquinaId, Maquina, TipoDia, Descripcion, TarifaHora,
        SUM(CASE WHEN TarifaHora = 75 THEN Minutos ELSE 0 END) AS Minutos75,
        SUM(CASE WHEN TarifaHora = 100 THEN Minutos ELSE 0 END) AS Minutos100,
        SUM(CASE WHEN TarifaHora = 75 THEN Monto ELSE 0 END) AS MontoTramo75,
        SUM(CASE WHEN TarifaHora = 100 THEN Monto ELSE 0 END) AS MontoTramo100,
        SUM(Monto) AS MontoUsd,
        SUM(Minutos) AS MinutosSolucion
    FROM DetalleRegla
    GROUP BY Fecha, Reporte, HoraLlegada, HoraSalida, MaquinaId, Maquina, TipoDia, Descripcion, TarifaHora
)
SELECT
    ROW_NUMBER() OVER (ORDER BY Fecha, Reporte, MaquinaId, Descripcion) AS RowId,
    Fecha, Reporte, HoraLlegada, HoraSalida, MaquinaId, Maquina, TipoDia, Descripcion,
    RIGHT('00' + CONVERT(varchar(10), Minutos75 / 60), 2) + ':' + RIGHT('00' + CONVERT(varchar(10), Minutos75 % 60), 2) AS TiempoTramo75,
    RIGHT('00' + CONVERT(varchar(10), Minutos100 / 60), 2) + ':' + RIGHT('00' + CONVERT(varchar(10), Minutos100 % 60), 2) AS TiempoTramo100,
    CONVERT(decimal(10,2), MontoTramo75) AS MontoTramo75,
    CONVERT(decimal(10,2), MontoTramo100) AS MontoTramo100,
    CONVERT(decimal(10,2), MontoUsd) AS MontoUsd,
    CONVERT(decimal(10,2), TarifaHora) AS TarifaHora,
    RIGHT('00' + CONVERT(varchar(10), MinutosSolucion / 60), 2) + ':' + RIGHT('00' + CONVERT(varchar(10), MinutosSolucion % 60), 2) AS HoraSolucion
FROM Resumen;
GO
