/*
  One-time, transactional, add-only copy from the verified read-only backup restore.
  Run with sqlcmd -S localhost -E -C -d UBA_SEGRES_V2 -b -i this-file.sql.
  Source: UBA_SEGRES_MIGRATION_SOURCE (read-only restore of the verified 2026-11-28 backup).
  The original UBA_SEGRES is not referenced or modified.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_ID(N'UBA_SEGRES_MIGRATION_SOURCE') IS NULL
    THROW 51000, 'La instantánea UBA_SEGRES_MIGRATION_SOURCE no existe.', 1;
IF NOT EXISTS (SELECT 1 FROM sys.databases WHERE name=N'UBA_SEGRES_MIGRATION_SOURCE' AND is_read_only=1)
    THROW 51001, 'La fuente de migración no está marcada como solo lectura.', 1;

IF EXISTS (SELECT 1 FROM migration.Batch WHERE SourceDatabase=N'UBA_SEGRES_MIGRATION_SOURCE' AND Status IN (N'Validated',N'Reconciled'))
BEGIN
    PRINT 'La migración de esta instantánea ya fue validada; no se insertaron filas.';
END
ELSE
BEGIN
    DECLARE @BatchId bigint;
    INSERT migration.Batch(SourceDatabase,SourceBackup,Status,SourceFingerprint,Notes)
    VALUES(N'UBA_SEGRES_MIGRATION_SOURCE',N'UBA_SEGRES_pre_modernizacion_20261128_164315.bak',N'Started',
        CONVERT(nvarchar(128),HASHBYTES('SHA2_256',N'UBA_SEGRES_pre_modernizacion_20261128_164315.bak|2026-11-28'),2),
        N'Copia desde restauración inmutable. Los caches se recalcularán; stock actual no existe en origen.');
    SET @BatchId = SCOPE_IDENTITY();

    BEGIN TRY
        BEGIN TRANSACTION;

        IF EXISTS (SELECT 1 FROM core.Maquina) OR EXISTS (SELECT 1 FROM maintenance.OrdenMantenimiento)
            THROW 51002, 'El destino ya contiene datos operativos; no se mezclará esta carga.', 1;

        SET IDENTITY_INSERT security.Rol ON;
        INSERT security.Rol(RolId,Codigo,Nombre)
        SELECT Id,CONCAT(N'LEGACY-',Id),Nombre FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Roles;
        SET IDENTITY_INSERT security.Rol OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|Roles|',Id)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'Roles',CONVERT(nvarchar(200),Id),N'security',N'Rol',CONVERT(nvarchar(200),Id),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Roles;

        SET IDENTITY_INSERT security.Permiso ON;
        INSERT security.Permiso(PermisoId,Codigo,Nombre)
        SELECT Id,CONCAT(N'LEGACY-',Id),Nombre FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Permisos;
        SET IDENTITY_INSERT security.Permiso OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|Permisos|',Id)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'Permisos',CONVERT(nvarchar(200),Id),N'security',N'Permiso',CONVERT(nvarchar(200),Id),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Permisos;

        INSERT security.RolPermiso(RolId,PermisoId)
        SELECT DISTINCT RolId,PermisoId FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.RolPermisos;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|RolPermisos|',Id)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'RolPermisos',CONVERT(nvarchar(200),Id),N'security',N'RolPermiso',CONCAT(RolId,N':',PermisoId),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.RolPermisos;

        SET IDENTITY_INSERT security.Usuario ON;
        INSERT security.Usuario(UsuarioId,RolId,Nombre,Apellido,Correo,NombreUsuario,HashContrasena,Activo,DebeCambiarContrasena,FechaRegistroOrigen,FechaActualizacionOrigen)
        SELECT Id,RolId,Nombre,Apellido,Correo,UsuarioNombre,Contrasena,Activo,0,FechaRegistro,FechaActualizacion
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Usuarios;
        SET IDENTITY_INSERT security.Usuario OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|Usuarios|',Id)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'Usuarios',CONVERT(nvarchar(200),Id),N'security',N'Usuario',CONVERT(nvarchar(200),Id),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Usuarios;

        SET IDENTITY_INSERT maintenance.TipoMantenimiento ON;
        INSERT maintenance.TipoMantenimiento(TipoMantenimientoId,Codigo,Nombre,Activo)
        SELECT IdTipo,CONCAT(N'LEGACY-',IdTipo),COALESCE(NULLIF(Nombre,''),Descripcion),1
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.TipoMantenimiento;
        SET IDENTITY_INSERT maintenance.TipoMantenimiento OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|TipoMantenimiento|',IdTipo)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'TipoMantenimiento',CONVERT(nvarchar(200),IdTipo),N'maintenance',N'TipoMantenimiento',CONVERT(nvarchar(200),IdTipo),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.TipoMantenimiento;

        SET IDENTITY_INSERT maintenance.Severidad ON;
        INSERT maintenance.Severidad(SeveridadId,Codigo,Nombre,Orden)
        SELECT IdSeveridad,CONCAT(N'LEGACY-',IdSeveridad),Descripcion,CONVERT(tinyint,ROW_NUMBER() OVER(ORDER BY IdSeveridad))
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.TipoSeveridad;
        SET IDENTITY_INSERT maintenance.Severidad OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|TipoSeveridad|',IdSeveridad)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'TipoSeveridad',CONVERT(nvarchar(200),IdSeveridad),N'maintenance',N'Severidad',CONVERT(nvarchar(200),IdSeveridad),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.TipoSeveridad;

        SET IDENTITY_INSERT core.Maquina ON;
        INSERT core.Maquina(MaquinaId,Codigo,Nombre,Serie,Modelo,Activa)
        SELECT IdMaquina,CONCAT(N'LEGACY-',IdMaquina),Descripcion,Serie,Modelo,1
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.TipoMaquina;
        SET IDENTITY_INSERT core.Maquina OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|TipoMaquina|',IdMaquina)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'TipoMaquina',CONVERT(nvarchar(200),IdMaquina),N'core',N'Maquina',CONVERT(nvarchar(200),IdMaquina),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.TipoMaquina;

        INSERT maintenance.CategoriaModulo(Descripcion)
        SELECT DISTINCT Descripcion FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.TipoModulo;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|TipoModulo|',IdModulo)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'TipoModulo',CONVERT(nvarchar(200),IdModulo),N'maintenance',N'CategoriaModulo',CONVERT(nvarchar(200),c.CategoriaModuloId),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.TipoModulo t
        JOIN maintenance.CategoriaModulo c ON c.Descripcion=t.Descripcion;

        INSERT maintenance.PiezaCatalogo(Codigo,Nombre)
        SELECT s.Codigo,MAX(s.Nombre)
        FROM (
            SELECT CONVERT(nvarchar(100),LTRIM(RTRIM(Codigo))) COLLATE DATABASE_DEFAULT AS Codigo,
                   CONVERT(nvarchar(200),LEFT(Descripcion,200)) AS Nombre
            FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Pieza_Costo
            UNION ALL
            SELECT CONVERT(nvarchar(100),LTRIM(RTRIM(Codigo))) COLLATE DATABASE_DEFAULT,
                   CONVERT(nvarchar(200),Pieza)
            FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Pieza
        ) s
        GROUP BY s.Codigo;

        INSERT inventory.Repuesto(Codigo,Nombre,CostoUnitario,CostoMoneda,DescripcionOrigen)
        SELECT CONVERT(nvarchar(100),LTRIM(RTRIM(Codigo))),CONVERT(nvarchar(200),Descripcion),Costo,'USD',Descripcion
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Pieza_Costo;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|Pieza_Costo|',p.IdPiezaCosto)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'Pieza_Costo',CONVERT(nvarchar(200),p.IdPiezaCosto),N'inventory',N'Repuesto',CONVERT(nvarchar(200),r.RepuestoId),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Pieza_Costo p
        JOIN inventory.Repuesto r ON r.Codigo=CONVERT(nvarchar(100),LTRIM(RTRIM(p.Codigo))) COLLATE DATABASE_DEFAULT;

        SET IDENTITY_INSERT billing.ReglaCosto ON;
        INSERT billing.ReglaCosto(ReglaCostoId,TipoDia,HoraInicio,HoraFin,EsStandBy,TarifaHora,Prioridad,Activa,Descripcion)
        SELECT IdReglaCosto,TipoDia,HoraInicio,HoraFin,EsStandBy,Costo,Prioridad,1,Descripcion
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.ReglaCosto;
        SET IDENTITY_INSERT billing.ReglaCosto OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|ReglaCosto|',IdReglaCosto)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'ReglaCosto',CONVERT(nvarchar(200),IdReglaCosto),N'billing',N'ReglaCosto',CONVERT(nvarchar(200),IdReglaCosto),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.ReglaCosto;

        INSERT core.Feriado(Fecha,Nombre)
        SELECT Fecha,Descripcion FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Feriados;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|Feriados|',CONVERT(nvarchar(10),Fecha,23))),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'Feriados',CONVERT(nvarchar(10),Fecha,23),N'core',N'Feriado',CONVERT(nvarchar(10),Fecha,23),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Feriados;

        SET IDENTITY_INSERT maintenance.OrdenMantenimiento ON;
        INSERT maintenance.OrdenMantenimiento(
            OrdenMantenimientoId,Codigo,ReporteOrigen,MaquinaId,TipoMantenimientoId,SeveridadId,Estado,
            FechaSolicitud,FechaInicio,HoraReinicio,FechaFin,ContadorInicial,ContadorFinal,ContadorInicialOrigen,ContadorFinalOrigen,
            TipoOrigen,DiaSemanaOrigen,NombreMaquinaOrigen,SeveridadOrigen,TecnicoOrigen,TipoRegistroOrigen,CriticidadOrigen,
            TiempoEspera,TiempoSolucion,TiempoTotal,HorasNoAcumuladas,AtencionOrigen,SolucionTiempoOrigen,TotalTiempoOrigen,TSolOrigen,
            SerieOrigen,ModeloOrigen,RepuestosOrigen,Falla,FallaEncontrada,AccionCorrectiva,Solucion,Observacion,Turno,NivelParalizacion,FechaRegistroOrigen)
        SELECT m.Id,CONCAT(N'LEGACY-',m.Id),m.Reporte,m.IdMaquina,m.IdTipoMantenimiento,m.IdSeveridad,
            CASE WHEN m.HoraSalida IS NOT NULL THEN N'Completado' ELSE N'Registrado' END,
            CASE WHEN m.Fecha IS NULL THEN NULL ELSE DATEADD(SECOND,DATEDIFF(SECOND,CONVERT(time(7),'00:00:00'),ISNULL(m.HoraSolicitud,CONVERT(time(7),'00:00:00'))),CONVERT(datetime2(0),m.Fecha)) END,
            CASE WHEN m.Fecha IS NULL THEN NULL WHEN m.HoraLlegada IS NULL THEN CONVERT(datetime2(0),m.Fecha) ELSE DATEADD(SECOND,DATEDIFF(SECOND,CONVERT(time(7),'00:00:00'),m.HoraLlegada),CONVERT(datetime2(0),m.Fecha)) END,
            TRY_CONVERT(time(0),m.HoraReinicio),
            CASE WHEN m.Fecha IS NULL THEN NULL WHEN m.HoraSalida IS NULL THEN NULL ELSE DATEADD(SECOND,DATEDIFF(SECOND,CONVERT(time(7),'00:00:00'),m.HoraSalida),CONVERT(datetime2(0),m.Fecha)) END,
            TRY_CONVERT(bigint,REPLACE(REPLACE(NULLIF(LTRIM(RTRIM(m.ContadorInicial)),N''),N',',N''),N'.',N'')),
            TRY_CONVERT(bigint,REPLACE(REPLACE(NULLIF(LTRIM(RTRIM(m.ContadorFinal)),N''),N',',N''),N'.',N'')),
            m.ContadorInicial,m.ContadorFinal,m.Tipo,m.Dia,m.Maquina,m.Severidad,m.Tecnico,m.TipoRegistro,m.CriticoNoCritico,
            m.T_ESPERA_AT,m.T_SOLUCION,m.T_TOTAL,m.HORAS_NO_ACUMULADAS,m.ATENCION,m.SOLUCION,m.TOTAL,m.T_SOL,
            m.Serie,m.Modelo,m.Repuestos,m.Falla,m.FallaEncontrada,m.AccionCorrectiva,m.SOLUCION,m.Observacion,m.Turno,m.NivelParalizacion,m.FechaRegistro
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Mantenimiento m;
        SET IDENTITY_INSERT maintenance.OrdenMantenimiento OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|Mantenimiento|',Id)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'Mantenimiento',CONVERT(nvarchar(200),Id),N'maintenance',N'OrdenMantenimiento',CONVERT(nvarchar(200),Id),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Mantenimiento;

        SET IDENTITY_INSERT maintenance.DetalleModulo ON;
        INSERT maintenance.DetalleModulo(DetalleModuloId,OrdenMantenimientoId,NombreModulo,PiezaOrigen,DetalleOrigen,Accion,Falla,ReporteOrigen,FechaRegistroUtc)
        SELECT IdModulo,IdMantenimiento,COALESCE(NULLIF(LTRIM(RTRIM(Modulo)),N''),N'(sin módulo)'),Pieza,Detalle,Accion,Falla,Reporte,FechaRegistro
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Modulo;
        SET IDENTITY_INSERT maintenance.DetalleModulo OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|Modulo|',IdModulo)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'Modulo',CONVERT(nvarchar(200),IdModulo),N'maintenance',N'DetalleModulo',CONVERT(nvarchar(200),IdModulo),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Modulo;

        SET IDENTITY_INSERT maintenance.PiezaMantenimiento ON;
        INSERT maintenance.PiezaMantenimiento(PiezaMantenimientoId,OrdenMantenimientoId,PiezaId,Cantidad,Cabezal,ReporteOrigen,FechaRegistroUtc,PiezaNombreOrigen)
        SELECT p.IdPieza,p.IdMantenimiento,c.PiezaId,p.Cantidad,p.Cabezal,p.Reporte,p.FechaRegistro,p.Pieza
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Pieza p
        JOIN maintenance.PiezaCatalogo c ON c.Codigo=CONVERT(nvarchar(100),LTRIM(RTRIM(p.Codigo))) COLLATE DATABASE_DEFAULT;
        SET IDENTITY_INSERT maintenance.PiezaMantenimiento OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|Pieza|',IdPieza)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'Pieza',CONVERT(nvarchar(200),IdPieza),N'maintenance',N'PiezaMantenimiento',CONVERT(nvarchar(200),IdPieza),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Pieza;

        SET IDENTITY_INSERT billing.CostoMantenimiento ON;
        INSERT billing.CostoMantenimiento(CostoMantenimientoId,OrdenMantenimientoId,CodigoReglaOrigen,Horas,Importe,Moneda,ReporteOrigen,DiaOrigen,HoraLlegada,HoraSalida,HoraIngresoDecimal,HoraSalidaDecimal)
        SELECT c.Id_Costo,c.IdMantenimiento,CONCAT(N'LEGACY-',c.Id_Costo),0,c.Costo_Total,'USD',c.Reporte,c.Dia,c.H_Llegada,c.H_Salida,c.H_Ing,c.H_Sal
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Costo c;
        SET IDENTITY_INSERT billing.CostoMantenimiento OFF;
        INSERT migration.EntityMap(SourceHash,SourceDatabase,SourceSchema,SourceTable,SourceKey,TargetSchema,TargetTable,TargetKey,BatchId)
        SELECT HASHBYTES('SHA2_256',CONCAT(N'UBA_SEGRES_MIGRATION_SOURCE|dbo|Costo|',Id_Costo)),N'UBA_SEGRES_MIGRATION_SOURCE',N'dbo',N'Costo',CONVERT(nvarchar(200),Id_Costo),N'billing',N'CostoMantenimiento',CONVERT(nvarchar(200),Id_Costo),@BatchId
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Costo;

        INSERT billing.DetalleCosto(CostoMantenimientoId,Concepto,Importe)
        SELECT c.Id_Costo,v.Concepto,v.Importe
        FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Costo c
        CROSS APPLY (VALUES
            (N'Costo_LV_75',CONVERT(decimal(14,2),c.Costo_LV_75)),
            (N'Costo_LV_100',CONVERT(decimal(14,2),c.Costo_LV_100)),
            (N'Costo_LV_100_Manana',CONVERT(decimal(14,2),c.Costo_LV_100_Manana)),
            (N'Costo_Sabado_Manana',CONVERT(decimal(14,2),c.Costo_Sabado_Manana)),
            (N'Costo_Sabado_100',CONVERT(decimal(14,2),c.Costo_Sabado_100)),
            (N'Costo_DF_100',CONVERT(decimal(14,2),c.Costo_DF_100))
        ) v(Concepto,Importe)
        WHERE v.Importe IS NOT NULL;

        IF (SELECT COUNT(*) FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Mantenimiento)<>(SELECT COUNT(*) FROM maintenance.OrdenMantenimiento)
            THROW 51003, 'El conteo de mantenimientos no coincide.', 1;
        IF (SELECT COUNT(*) FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.TipoMaquina)<>(SELECT COUNT(*) FROM core.Maquina)
            THROW 51004, 'El conteo de máquinas no coincide.', 1;
        IF (SELECT COUNT(*) FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Pieza)<>(SELECT COUNT(*) FROM maintenance.PiezaMantenimiento)
            THROW 51005, 'El conteo de eventos de pieza no coincide.', 1;
        IF (SELECT COUNT(*) FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Modulo)<>(SELECT COUNT(*) FROM maintenance.DetalleModulo)
            THROW 51006, 'El conteo de detalles de módulo no coincide.', 1;
        IF (SELECT COUNT(*) FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Costo)<>(SELECT COUNT(*) FROM billing.CostoMantenimiento)
            THROW 51007, 'El conteo de costos no coincide.', 1;
        IF (SELECT SUM(Costo_Total) FROM UBA_SEGRES_MIGRATION_SOURCE.dbo.Costo)<>(SELECT SUM(Importe) FROM billing.CostoMantenimiento)
            THROW 51008, 'La suma de costos no coincide.', 1;

        COMMIT TRANSACTION;
        UPDATE migration.Batch SET Status=N'Reconciled',CompletedUtc=SYSUTCDATETIME(),
            Notes=N'Conteos principales y suma de costos reconciliados. 8 contadores atípicos conservan texto original. caches predictivos no copiados; stock histórico no existe en origen.'
        WHERE BatchId=@BatchId;
    END TRY
    BEGIN CATCH
        IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
        UPDATE migration.Batch SET Status=N'Failed',CompletedUtc=SYSUTCDATETIME(),Notes=LEFT(ERROR_MESSAGE(),2000)
        WHERE BatchId=@BatchId;
        THROW;
    END CATCH
END;
