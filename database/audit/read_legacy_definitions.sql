/* Run against the read-only backup restore to preserve business rule source text. */
SELECT o.type_desc, SCHEMA_NAME(o.schema_id) AS [Schema],o.name AS [ObjectName],m.definition AS [Definition]
FROM UBA_SEGRES_MIGRATION_SOURCE.sys.objects o
JOIN UBA_SEGRES_MIGRATION_SOURCE.sys.sql_modules m ON m.object_id=o.object_id
WHERE o.name IN (
    N'Factura',N'FacturaReglaCosto',N'VistaResumenMantenimiento',N'VistaResumenMantenimientoP',
    N'vw_PrediccionPiezas',N'vw_PrediccionPiezasProduccion',N'vw_ControlVidaUtilPiezas',
    N'vw_ProyeccionPiezasPreventivo',N'vw_ForecastPiezas',N'vw_HistorialPiezas',
    N'vw_CronogramaMantenimiento',N'vw_TopPiezas',N'vw_PiezasPorMaquina',N'vw_MantenimientoPorHora',
    N'sp_AnalisisPredictivo',N'sp_ForecastPiezas',N'RegistrarEntradaRepuesto',N'RegistrarSalidaRepuesto',
    N'sp_ActualizarControlVidaUtil',N'sp_ActualizarDetalleVidaUtilPieza'
)
ORDER BY o.type_desc,o.name;
