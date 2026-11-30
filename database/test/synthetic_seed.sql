/* Synthetic demonstration records only. No production or legacy rows are used. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

INSERT security.Rol(Codigo, Nombre)
VALUES (N'ADMIN', N'Administrador'), (N'USER', N'Usuario');

DECLARE @AdminRole int = (SELECT RolId FROM security.Rol WHERE Codigo=N'ADMIN');
DECLARE @UserRole int = (SELECT RolId FROM security.Rol WHERE Codigo=N'USER');

/* Password hashes are intentionally empty. Set a local test password with PasswordTool. */
INSERT security.Usuario(RolId, Nombre, Apellido, Correo, NombreUsuario, HashContrasena, Activo, DebeCambiarContrasena)
VALUES
    (@AdminRole, N'Admin', N'Demostracion', N'admin.demo@example.test', N'admin.demo', NULL, 1, 1),
    (@UserRole, N'Usuario', N'Demostracion', N'usuario.demo@example.test', N'usuario.demo', NULL, 1, 1);

INSERT maintenance.TipoMantenimiento(Codigo, Nombre, Activo)
VALUES (N'CORRECTIVO', N'CORRECTIVO', 1), (N'PREVENTIVO', N'PREVENTIVO', 1), (N'OTROS', N'OTROS', 1);
IF NOT EXISTS (SELECT 1 FROM maintenance.TipoMantenimiento WHERE Codigo=N'STANDBY')
    INSERT maintenance.TipoMantenimiento(Codigo, Nombre, Activo) VALUES (N'STANDBY', N'STAND BY', 1);

INSERT maintenance.Severidad(Codigo, Nombre, Orden)
VALUES (N'BAJA', N'BAJA', 1), (N'MEDIA', N'MEDIA', 2), (N'CRITICA', N'CRITICA', 3);

INSERT core.Sede(Codigo, Nombre)
VALUES (N'MIRAFLORES', N'MIRAFLORES'), (N'INDEPENDENCIA', N'INDEPENDENCIA'), (N'AMBAS', N'AMBAS');

INSERT core.Maquina(SedeId, Codigo, Nombre, Serie, Modelo, Fabricante, FechaPuestaServicio, ContadorActual, UnidadContador, Critica, Activa)
SELECT s.SedeId, v.Codigo, v.Nombre, v.Serie, v.Modelo, N'DEMO INDUSTRIAL', v.FechaAlta, v.Contador, N'IMPRESIONES', v.Critica, 1
FROM (VALUES
    (N'DC1', N'DC1', N'DEMO-DC1-0001', N'MODELO-DEMO-A', CONVERT(date,'20220110'), CONVERT(bigint,1884200), CONVERT(bit,1), N'MIRAFLORES'),
    (N'DC2', N'DC2', N'DEMO-DC2-0002', N'MODELO-DEMO-B', CONVERT(date,'20230315'), CONVERT(bigint,1240700), CONVERT(bit,0), N'INDEPENDENCIA'),
    (N'MC2', N'MC2', N'DEMO-MC2-0003', N'MODELO-DEMO-C', CONVERT(date,'20240520'), CONVERT(bigint,940500), CONVERT(bit,1), N'MIRAFLORES'),
    (N'STAND BY', N'STAND BY', N'DEMO-STBY-0004', N'MODELO-DEMO-D', CONVERT(date,'20250105'), CONVERT(bigint,0), CONVERT(bit,0), N'AMBAS')
) v(Codigo, Nombre, Serie, Modelo, FechaAlta, Contador, Critica, SedeCodigo)
JOIN core.Sede s ON s.Codigo=v.SedeCodigo;

INSERT maintenance.Modulo(MaquinaId, Codigo, Nombre)
SELECT m.MaquinaId, v.Codigo, v.Nombre
FROM (VALUES (N'DC1',N'MOD-01',N'MODULO DE IMPRESION'),(N'DC2',N'MOD-02',N'MODULO DE ALIMENTACION'),(N'MC2',N'MOD-03',N'MODULO DE IMPRESION')) v(MaquinaCodigo,Codigo,Nombre)
JOIN core.Maquina m ON m.Codigo=v.MaquinaCodigo;

INSERT maintenance.PiezaCatalogo(Codigo, Nombre, VidaUtil, UnidadContador, Activa)
VALUES (N'DEMO-PZA-001', N'RODILLO DE PRUEBA', 250000, N'IMPRESIONES', 1),
       (N'DEMO-PZA-002', N'FILTRO DE PRUEBA', 180000, N'IMPRESIONES', 1);

INSERT inventory.Repuesto(Codigo, Nombre, Unidad, StockMinimo, Activo, CostoUnitario, CostoMoneda)
VALUES (N'DEMO-REP-001', N'RODILLO SINTETICO', N'unidad', 1, 1, 45.00, N'USD'),
       (N'DEMO-REP-002', N'FILTRO SINTETICO', N'unidad', 2, 1, 18.50, N'USD');

INSERT inventory.Existencia(RepuestoId, SedeId, StockActual)
SELECT r.RepuestoId, s.SedeId, v.Stock
FROM (VALUES (N'DEMO-REP-001',N'MIRAFLORES',CONVERT(decimal(18,3),4)),
             (N'DEMO-REP-002',N'INDEPENDENCIA',CONVERT(decimal(18,3),8))) v(Codigo,SedeCodigo,Stock)
JOIN inventory.Repuesto r ON r.Codigo=v.Codigo
JOIN core.Sede s ON s.Codigo=v.SedeCodigo;

INSERT billing.ReglaCosto(TipoDia, HoraInicio, HoraFin, EsStandBy, TarifaHora, Moneda, Prioridad, Activa, Descripcion)
VALUES
    (N'Semana', '09:00', '18:00', 0, 75.00, 'USD', 1, 1, N'DEMO - tarifa regular'),
    (N'Semana', '18:00', '23:59', 0, 100.00, 'USD', 2, 1, N'DEMO - tarifa extendida'),
    (N'Domingo', NULL, NULL, 1, 85.00, 'USD', 1, 1, N'DEMO - disponibilidad STAND BY'),
    (N'Feriado', NULL, NULL, 1, 85.00, 'USD', 1, 1, N'DEMO - disponibilidad STAND BY');

DECLARE @Dc1 int=(SELECT MaquinaId FROM core.Maquina WHERE Codigo=N'DC1');
DECLARE @Dc2 int=(SELECT MaquinaId FROM core.Maquina WHERE Codigo=N'DC2');
DECLARE @Mc2 int=(SELECT MaquinaId FROM core.Maquina WHERE Codigo=N'MC2');
DECLARE @Correctivo int=(SELECT TipoMantenimientoId FROM maintenance.TipoMantenimiento WHERE Codigo=N'CORRECTIVO');
DECLARE @Preventivo int=(SELECT TipoMantenimientoId FROM maintenance.TipoMantenimiento WHERE Codigo=N'PREVENTIVO');
DECLARE @Standby int=(SELECT TipoMantenimientoId FROM maintenance.TipoMantenimiento WHERE Codigo=N'STANDBY');
DECLARE @SeveridadMedia int=(SELECT SeveridadId FROM maintenance.Severidad WHERE Codigo=N'MEDIA');

INSERT maintenance.OrdenMantenimiento(Codigo, ReporteOrigen, MaquinaId, TipoMantenimientoId, SeveridadId, Estado,
    FechaSolicitud, FechaInicio, HoraReinicio, FechaFin, ContadorInicial, ContadorFinal, Falla, FallaEncontrada,
    AccionCorrectiva, Solucion, TipoOrigen, DiaSemanaOrigen, NombreMaquinaOrigen)
VALUES
    (N'DEMO-ORD-0001', N'DEMO-REP-1001', @Dc1, @Correctivo, @SeveridadMedia, N'COMPLETADO',
     '2026-10-12T09:10:00', '2026-10-12T09:30:00', '10:15', '2026-10-12T11:00:00', 1878000, 1878100,
     N'REGISTRO DE PRUEBA: ruido en alimentacion', N'REGISTRO DE PRUEBA: rodillo desgastado',
     N'REGISTRO DE PRUEBA: reemplazo y calibracion', N'REGISTRO DE PRUEBA: equipo operativo', N'CORRECTIVO', N'LUNES', N'DC1'),
    (N'DEMO-ORD-0002', N'DEMO-REP-1002', @Dc2, @Preventivo, @SeveridadMedia, N'COMPLETADO',
     '2026-10-14T13:00:00', '2026-10-14T13:15:00', NULL, '2026-10-14T14:00:00', 1239000, 1239050,
     N'REGISTRO DE PRUEBA: mantenimiento programado', N'REGISTRO DE PRUEBA: inspeccion general',
     N'REGISTRO DE PRUEBA: limpieza y ajuste', N'REGISTRO DE PRUEBA: equipo operativo', N'PREVENTIVO', N'MIERCOLES', N'DC2'),
    (N'DEMO-ORD-0003', N'DEMO-REP-1003', (SELECT MaquinaId FROM core.Maquina WHERE Codigo=N'STAND BY'), @Standby, NULL, N'COMPLETADO',
     '2026-10-18T00:00:00', '2026-10-18T00:00:00', NULL, '2026-10-18T00:00:00', NULL, NULL,
     N'REGISTRO DE PRUEBA: disponibilidad', NULL, NULL, N'REGISTRO DE PRUEBA: stand by', N'STAND BY', NULL, N'STAND BY');

INSERT maintenance.DetalleModulo(OrdenMantenimientoId, ModuloId, NombreModulo, Falla, Accion, ReporteOrigen)
SELECT o.OrdenMantenimientoId, md.ModuloId, md.Nombre, N'REGISTRO DE PRUEBA: inspeccion del modulo', N'REGISTRO DE PRUEBA: ajuste preventivo', o.ReporteOrigen
FROM maintenance.OrdenMantenimiento o
JOIN maintenance.Modulo md ON md.MaquinaId=o.MaquinaId
WHERE o.Codigo=N'DEMO-ORD-0001';

INSERT maintenance.PiezaMantenimiento(OrdenMantenimientoId, PiezaId, Cantidad, ReporteOrigen, FechaRegistroUtc)
SELECT o.OrdenMantenimientoId, p.PiezaId, 1, o.ReporteOrigen, SYSUTCDATETIME()
FROM maintenance.OrdenMantenimiento o
CROSS JOIN maintenance.PiezaCatalogo p
WHERE o.Codigo=N'DEMO-ORD-0001' AND p.Codigo=N'DEMO-PZA-001';

INSERT maintenance.PiezaInstalada(PiezaId, MaquinaId, ContadorInstalacion, FechaInstalacion, OrdenInstalacionId)
SELECT p.PiezaId, @Mc2, 900000, '2026-10-01', o.OrdenMantenimientoId
FROM maintenance.PiezaCatalogo p
JOIN maintenance.OrdenMantenimiento o ON o.Codigo=N'DEMO-ORD-0002'
WHERE p.Codigo=N'DEMO-PZA-002';

INSERT billing.CostoMantenimiento(OrdenMantenimientoId, CodigoReglaOrigen, Horas, Importe, Moneda, ReporteOrigen, DiaOrigen, HoraLlegada, HoraSalida)
SELECT o.OrdenMantenimientoId, N'DEMO-REGLA-75', 1.50, 112.50, N'USD', o.ReporteOrigen, N'Semana', '09:30', '11:00'
FROM maintenance.OrdenMantenimiento o WHERE o.Codigo=N'DEMO-ORD-0001';

COMMIT TRANSACTION;
