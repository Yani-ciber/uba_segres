/* SEGRES V2 initial schema. Select the intended empty target database before applying. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF SCHEMA_ID(N'core') IS NULL EXEC(N'CREATE SCHEMA core');
IF SCHEMA_ID(N'security') IS NULL EXEC(N'CREATE SCHEMA security');
IF SCHEMA_ID(N'maintenance') IS NULL EXEC(N'CREATE SCHEMA maintenance');
IF SCHEMA_ID(N'inventory') IS NULL EXEC(N'CREATE SCHEMA inventory');
IF SCHEMA_ID(N'billing') IS NULL EXEC(N'CREATE SCHEMA billing');

CREATE TABLE core.Sede (
    SedeId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_Sede PRIMARY KEY,
    Codigo nvarchar(30) NOT NULL,
    Nombre nvarchar(120) NOT NULL,
    Activa bit NOT NULL CONSTRAINT DF_Sede_Activa DEFAULT(1),
    CreadoUtc datetime2(0) NOT NULL CONSTRAINT DF_Sede_CreadoUtc DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_Sede_Codigo UNIQUE(Codigo)
);

/* A Maquina is a physical asset. This replaces the misleading legacy TipoMaquina label. */
CREATE TABLE core.Maquina (
    MaquinaId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_Maquina PRIMARY KEY,
    SedeId int NULL,
    Codigo nvarchar(40) NOT NULL,
    Nombre nvarchar(120) NOT NULL,
    Serie nvarchar(100) NULL,
    Modelo nvarchar(100) NULL,
    Fabricante nvarchar(100) NULL,
    FechaPuestaServicio date NULL,
    ContadorActual bigint NULL,
    UnidadContador nvarchar(30) NULL,
    Critica bit NOT NULL CONSTRAINT DF_Maquina_Critica DEFAULT(0),
    Activa bit NOT NULL CONSTRAINT DF_Maquina_Activa DEFAULT(1),
    RowVersion rowversion NOT NULL,
    CONSTRAINT UQ_Maquina_Codigo UNIQUE(Codigo),
    CONSTRAINT FK_Maquina_Sede FOREIGN KEY(SedeId) REFERENCES core.Sede(SedeId),
    CONSTRAINT CK_Maquina_Contador CHECK(ContadorActual IS NULL OR ContadorActual >= 0)
);

CREATE TABLE security.Rol (
    RolId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_Rol PRIMARY KEY,
    Codigo nvarchar(50) NOT NULL,
    Nombre nvarchar(100) NOT NULL,
    CONSTRAINT UQ_Rol_Codigo UNIQUE(Codigo)
);
CREATE TABLE security.Usuario (
    UsuarioId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_Usuario PRIMARY KEY,
    RolId int NOT NULL,
    Nombre nvarchar(100) NOT NULL,
    Apellido nvarchar(100) NOT NULL,
    Correo nvarchar(254) NOT NULL,
    NombreUsuario nvarchar(100) NOT NULL,
    HashContrasena nvarchar(500) NULL,
    Activo bit NOT NULL CONSTRAINT DF_Usuario_Activo DEFAULT(1),
    DebeCambiarContrasena bit NOT NULL CONSTRAINT DF_Usuario_DebeCambiar DEFAULT(1),
    CreadoUtc datetime2(0) NOT NULL CONSTRAINT DF_Usuario_Creado DEFAULT SYSUTCDATETIME(),
    RowVersion rowversion NOT NULL,
    CONSTRAINT FK_Usuario_Rol FOREIGN KEY(RolId) REFERENCES security.Rol(RolId),
    CONSTRAINT UQ_Usuario_Correo UNIQUE(Correo),
    CONSTRAINT UQ_Usuario_Nombre UNIQUE(NombreUsuario)
);
CREATE TABLE security.Permiso (
    PermisoId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_Permiso PRIMARY KEY,
    Codigo nvarchar(100) NOT NULL,
    Nombre nvarchar(120) NOT NULL,
    CONSTRAINT UQ_Permiso_Codigo UNIQUE(Codigo)
);
CREATE TABLE security.RolPermiso (
    RolId int NOT NULL,
    PermisoId int NOT NULL,
    CONSTRAINT PK_RolPermiso PRIMARY KEY(RolId,PermisoId),
    CONSTRAINT FK_RolPermiso_Rol FOREIGN KEY(RolId) REFERENCES security.Rol(RolId),
    CONSTRAINT FK_RolPermiso_Permiso FOREIGN KEY(PermisoId) REFERENCES security.Permiso(PermisoId)
);

CREATE TABLE maintenance.TipoMantenimiento (
    TipoMantenimientoId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_TipoMantenimiento PRIMARY KEY,
    Codigo nvarchar(40) NOT NULL,
    Nombre nvarchar(100) NOT NULL,
    Activo bit NOT NULL CONSTRAINT DF_TipoMantenimiento_Activo DEFAULT(1),
    CONSTRAINT UQ_TipoMantenimiento_Codigo UNIQUE(Codigo)
);
CREATE TABLE maintenance.Severidad (
    SeveridadId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_Severidad PRIMARY KEY,
    Codigo nvarchar(40) NOT NULL,
    Nombre nvarchar(100) NOT NULL,
    Orden tinyint NOT NULL,
    CONSTRAINT UQ_Severidad_Codigo UNIQUE(Codigo),
    CONSTRAINT UQ_Severidad_Orden UNIQUE(Orden)
);
CREATE TABLE maintenance.OrdenMantenimiento (
    OrdenMantenimientoId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_OrdenMantenimiento PRIMARY KEY,
    Codigo nvarchar(60) NOT NULL,
    ReporteOrigen nvarchar(60) NULL,
    MaquinaId int NOT NULL,
    TipoMantenimientoId int NULL,
    SeveridadId int NULL,
    TecnicoUsuarioId int NULL,
    Estado nvarchar(30) NOT NULL,
    FechaSolicitud datetime2(0) NULL,
    FechaInicio datetime2(0) NULL,
    HoraReinicio time(0) NULL,
    FechaFin datetime2(0) NULL,
    ContadorInicial bigint NULL,
    ContadorFinal bigint NULL,
    Falla nvarchar(2000) NULL,
    FallaEncontrada nvarchar(2000) NULL,
    AccionCorrectiva nvarchar(2000) NULL,
    Solucion nvarchar(2000) NULL,
    Observacion nvarchar(max) NULL,
    Turno nvarchar(50) NULL,
    NivelParalizacion nvarchar(500) NULL,
    RegistradoUtc datetime2(0) NOT NULL CONSTRAINT DF_Orden_Registrado DEFAULT SYSUTCDATETIME(),
    RowVersion rowversion NOT NULL,
    CONSTRAINT UQ_Orden_Codigo UNIQUE(Codigo),
    CONSTRAINT FK_Orden_Maquina FOREIGN KEY(MaquinaId) REFERENCES core.Maquina(MaquinaId),
    CONSTRAINT FK_Orden_Tipo FOREIGN KEY(TipoMantenimientoId) REFERENCES maintenance.TipoMantenimiento(TipoMantenimientoId),
    CONSTRAINT FK_Orden_Severidad FOREIGN KEY(SeveridadId) REFERENCES maintenance.Severidad(SeveridadId),
    CONSTRAINT FK_Orden_Tecnico FOREIGN KEY(TecnicoUsuarioId) REFERENCES security.Usuario(UsuarioId),
    CONSTRAINT CK_Orden_Contadores CHECK(ContadorInicial IS NULL OR ContadorFinal IS NULL OR ContadorFinal >= ContadorInicial)
);
CREATE INDEX IX_Orden_Maquina_Fecha ON maintenance.OrdenMantenimiento(MaquinaId,FechaInicio DESC);
CREATE INDEX IX_Orden_Estado_Fecha ON maintenance.OrdenMantenimiento(Estado,FechaSolicitud DESC);

CREATE TABLE maintenance.Modulo (
    ModuloId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_Modulo PRIMARY KEY,
    MaquinaId int NOT NULL,
    Codigo nvarchar(50) NULL,
    Nombre nvarchar(120) NOT NULL,
    Activo bit NOT NULL CONSTRAINT DF_Modulo_Activo DEFAULT(1),
    CONSTRAINT FK_Modulo_Maquina FOREIGN KEY(MaquinaId) REFERENCES core.Maquina(MaquinaId)
);
CREATE TABLE maintenance.DetalleModulo (
    DetalleModuloId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_DetalleModulo PRIMARY KEY,
    OrdenMantenimientoId bigint NOT NULL,
    ModuloId int NULL,
    NombreModulo nvarchar(120) NOT NULL,
    Falla nvarchar(2000) NULL,
    Accion nvarchar(2000) NULL,
    FechaRegistroUtc datetime2(0) NOT NULL CONSTRAINT DF_DetalleModulo_Fecha DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_DetalleModulo_Orden FOREIGN KEY(OrdenMantenimientoId) REFERENCES maintenance.OrdenMantenimiento(OrdenMantenimientoId),
    CONSTRAINT FK_DetalleModulo_Modulo FOREIGN KEY(ModuloId) REFERENCES maintenance.Modulo(ModuloId)
);
CREATE TABLE maintenance.PiezaCatalogo (
    PiezaId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_PiezaCatalogo PRIMARY KEY,
    Codigo nvarchar(100) NOT NULL,
    Nombre nvarchar(200) NOT NULL,
    VidaUtil bigint NULL,
    UnidadContador nvarchar(30) NULL,
    Activa bit NOT NULL CONSTRAINT DF_PiezaCatalogo_Activa DEFAULT(1),
    CONSTRAINT UQ_PiezaCatalogo_Codigo UNIQUE(Codigo),
    CONSTRAINT CK_PiezaCatalogo_VidaUtil CHECK(VidaUtil IS NULL OR VidaUtil > 0)
);
CREATE TABLE maintenance.PiezaInstalada (
    PiezaInstaladaId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_PiezaInstalada PRIMARY KEY,
    PiezaId int NOT NULL,
    MaquinaId int NOT NULL,
    ModuloId int NULL,
    ContadorInstalacion bigint NULL,
    FechaInstalacion date NOT NULL,
    ContadorRetiro bigint NULL,
    FechaRetiro date NULL,
    OrdenInstalacionId bigint NULL,
    OrdenRetiroId bigint NULL,
    CONSTRAINT FK_PiezaInstalada_Pieza FOREIGN KEY(PiezaId) REFERENCES maintenance.PiezaCatalogo(PiezaId),
    CONSTRAINT FK_PiezaInstalada_Maquina FOREIGN KEY(MaquinaId) REFERENCES core.Maquina(MaquinaId),
    CONSTRAINT FK_PiezaInstalada_Modulo FOREIGN KEY(ModuloId) REFERENCES maintenance.Modulo(ModuloId),
    CONSTRAINT FK_PiezaInstalada_OrdenInstalacion FOREIGN KEY(OrdenInstalacionId) REFERENCES maintenance.OrdenMantenimiento(OrdenMantenimientoId),
    CONSTRAINT FK_PiezaInstalada_OrdenRetiro FOREIGN KEY(OrdenRetiroId) REFERENCES maintenance.OrdenMantenimiento(OrdenMantenimientoId),
    CONSTRAINT CK_PiezaInstalada_Fechas CHECK(FechaRetiro IS NULL OR FechaRetiro >= FechaInstalacion)
);
CREATE INDEX IX_PiezaInstalada_Maquina ON maintenance.PiezaInstalada(MaquinaId,PiezaId,FechaInstalacion DESC);

CREATE TABLE inventory.Repuesto (
    RepuestoId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_Repuesto PRIMARY KEY,
    Codigo nvarchar(100) NOT NULL,
    Nombre nvarchar(200) NOT NULL,
    Unidad nvarchar(30) NOT NULL CONSTRAINT DF_Repuesto_Unidad DEFAULT(N'unidad'),
    StockMinimo decimal(18,3) NOT NULL CONSTRAINT DF_Repuesto_StockMin DEFAULT(0),
    Activo bit NOT NULL CONSTRAINT DF_Repuesto_Activo DEFAULT(1),
    CONSTRAINT UQ_Repuesto_Codigo UNIQUE(Codigo),
    CONSTRAINT CK_Repuesto_StockMin CHECK(StockMinimo >= 0)
);
CREATE TABLE inventory.Existencia (
    RepuestoId int NOT NULL,
    SedeId int NOT NULL,
    StockActual decimal(18,3) NOT NULL CONSTRAINT DF_Existencia_Stock DEFAULT(0),
    RowVersion rowversion NOT NULL,
    CONSTRAINT PK_Existencia PRIMARY KEY(RepuestoId,SedeId),
    CONSTRAINT FK_Existencia_Repuesto FOREIGN KEY(RepuestoId) REFERENCES inventory.Repuesto(RepuestoId),
    CONSTRAINT FK_Existencia_Sede FOREIGN KEY(SedeId) REFERENCES core.Sede(SedeId),
    CONSTRAINT CK_Existencia_Stock CHECK(StockActual >= 0)
);
CREATE TABLE inventory.Movimiento (
    MovimientoId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_Movimiento PRIMARY KEY,
    RepuestoId int NOT NULL,
    SedeId int NOT NULL,
    UsuarioId int NOT NULL,
    OrdenMantenimientoId bigint NULL,
    Tipo char(1) NOT NULL,
    Cantidad decimal(18,3) NOT NULL,
    FechaUtc datetime2(0) NOT NULL CONSTRAINT DF_Movimiento_Fecha DEFAULT SYSUTCDATETIME(),
    Referencia nvarchar(120) NULL,
    Observacion nvarchar(1000) NULL,
    CONSTRAINT FK_Movimiento_Repuesto FOREIGN KEY(RepuestoId) REFERENCES inventory.Repuesto(RepuestoId),
    CONSTRAINT FK_Movimiento_Sede FOREIGN KEY(SedeId) REFERENCES core.Sede(SedeId),
    CONSTRAINT FK_Movimiento_Usuario FOREIGN KEY(UsuarioId) REFERENCES security.Usuario(UsuarioId),
    CONSTRAINT FK_Movimiento_Orden FOREIGN KEY(OrdenMantenimientoId) REFERENCES maintenance.OrdenMantenimiento(OrdenMantenimientoId),
    CONSTRAINT CK_Movimiento_Tipo CHECK(Tipo IN ('E','S','A')),
    CONSTRAINT CK_Movimiento_Cantidad CHECK(Cantidad > 0)
);
CREATE INDEX IX_Movimiento_Repuesto_Fecha ON inventory.Movimiento(RepuestoId,SedeId,FechaUtc DESC);

CREATE TABLE billing.ReglaCosto (
    ReglaCostoId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_ReglaCosto PRIMARY KEY,
    TipoDia nvarchar(30) NOT NULL,
    HoraInicio time(0) NULL,
    HoraFin time(0) NULL,
    EsStandBy bit NOT NULL CONSTRAINT DF_ReglaCosto_Standby DEFAULT(0),
    TarifaHora decimal(12,2) NOT NULL,
    Moneda char(3) NOT NULL CONSTRAINT DF_ReglaCosto_Moneda DEFAULT('USD'),
    Prioridad int NOT NULL,
    Activa bit NOT NULL CONSTRAINT DF_ReglaCosto_Activa DEFAULT(1),
    Descripcion nvarchar(250) NULL,
    CONSTRAINT CK_ReglaCosto_Tarifa CHECK(TarifaHora >= 0)
);
CREATE TABLE billing.CostoMantenimiento (
    CostoMantenimientoId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_CostoMantenimiento PRIMARY KEY,
    OrdenMantenimientoId bigint NOT NULL,
    CodigoReglaOrigen nvarchar(60) NULL,
    Horas decimal(8,2) NOT NULL CONSTRAINT DF_Costo_Horas DEFAULT(0),
    Importe decimal(14,2) NOT NULL,
    Moneda char(3) NOT NULL CONSTRAINT DF_Costo_Moneda DEFAULT('USD'),
    CalculadoUtc datetime2(0) NOT NULL CONSTRAINT DF_Costo_Fecha DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Costo_Orden FOREIGN KEY(OrdenMantenimientoId) REFERENCES maintenance.OrdenMantenimiento(OrdenMantenimientoId),
    CONSTRAINT CK_Costo_Valores CHECK(Horas >= 0 AND Importe >= 0)
);
CREATE TABLE core.Feriado (
    Fecha date NOT NULL CONSTRAINT PK_Feriado PRIMARY KEY,
    Nombre nvarchar(150) NULL
);
CREATE TABLE security.EventoAuditoria (
    EventoAuditoriaId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_EventoAuditoria PRIMARY KEY,
    UsuarioId int NULL,
    FechaUtc datetime2(0) NOT NULL CONSTRAINT DF_Auditoria_Fecha DEFAULT SYSUTCDATETIME(),
    Accion nvarchar(100) NOT NULL,
    Entidad nvarchar(150) NOT NULL,
    ClaveEntidad nvarchar(150) NULL,
    CorrelationId nvarchar(100) NULL,
    Detalle nvarchar(max) NULL,
    CONSTRAINT FK_Auditoria_Usuario FOREIGN KEY(UsuarioId) REFERENCES security.Usuario(UsuarioId)
);
CREATE INDEX IX_Auditoria_Fecha ON security.EventoAuditoria(FechaUtc DESC);

COMMIT TRANSACTION;
