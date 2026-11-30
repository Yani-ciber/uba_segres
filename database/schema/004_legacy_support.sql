/* Preserve legacy maintenance and cost fields during the first source-data load. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

ALTER TABLE inventory.Repuesto ADD CostoUnitario decimal(12,2) NULL;
ALTER TABLE billing.CostoMantenimiento ADD
    ReporteOrigen nvarchar(50) NULL,
    DiaOrigen nvarchar(20) NULL,
    HoraLlegada time(0) NULL,
    HoraSalida time(0) NULL,
    HoraIngresoDecimal decimal(5,2) NULL,
    HoraSalidaDecimal decimal(5,2) NULL;
ALTER TABLE maintenance.DetalleModulo ADD PiezaOrigen nvarchar(100) NULL;

CREATE TABLE maintenance.PiezaMantenimiento (
    PiezaMantenimientoId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_PiezaMantenimiento PRIMARY KEY,
    OrdenMantenimientoId bigint NOT NULL,
    PiezaId int NOT NULL,
    Cantidad int NULL,
    Cabezal nvarchar(100) NULL,
    ReporteOrigen nvarchar(100) NULL,
    FechaRegistroUtc datetime2(0) NULL,
    CONSTRAINT FK_PiezaMantenimiento_Orden FOREIGN KEY(OrdenMantenimientoId) REFERENCES maintenance.OrdenMantenimiento(OrdenMantenimientoId),
    CONSTRAINT FK_PiezaMantenimiento_Pieza FOREIGN KEY(PiezaId) REFERENCES maintenance.PiezaCatalogo(PiezaId)
);
CREATE INDEX IX_PiezaMantenimiento_Orden ON maintenance.PiezaMantenimiento(OrdenMantenimientoId);

CREATE TABLE maintenance.CategoriaModulo (
    CategoriaModuloId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_CategoriaModulo PRIMARY KEY,
    Descripcion nvarchar(50) NOT NULL,
    Activo bit NOT NULL CONSTRAINT DF_CategoriaModulo_Activo DEFAULT(1),
    CONSTRAINT UQ_CategoriaModulo_Descripcion UNIQUE(Descripcion)
);
COMMIT TRANSACTION;
