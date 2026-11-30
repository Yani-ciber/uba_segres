/* Add-only snapshot table for the legacy FacturaReglaCosto view. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'billing.FacturaServicio', N'U') IS NULL
BEGIN
    CREATE TABLE billing.FacturaServicio (
        FacturaServicioId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_FacturaServicio PRIMARY KEY,
        Fecha date NULL,
        Reporte nvarchar(60) NULL,
        HoraLlegada time(7) NULL,
        HoraSalida time(7) NULL,
        Maquina nvarchar(50) NULL,
        TipoDia varchar(20) NOT NULL,
        Descripcion varchar(50) NULL,
        TiempoTramo75 varchar(20) NULL,
        TiempoTramo100 varchar(20) NULL,
        MontoTramo75 decimal(10,2) NOT NULL,
        MontoTramo100 decimal(10,2) NOT NULL,
        HoraSolucion varchar(20) NULL,
        MontoUsd decimal(10,2) NOT NULL,
        Moneda char(3) NOT NULL CONSTRAINT DF_FacturaServicio_Moneda DEFAULT('USD'),
        HuellaOrigen varbinary(32) NOT NULL,
        ImportadoUtc datetime2(0) NOT NULL CONSTRAINT DF_FacturaServicio_Importado DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_FacturaServicio_Huella UNIQUE(HuellaOrigen)
    );
    CREATE INDEX IX_FacturaServicio_Fecha ON billing.FacturaServicio(Fecha DESC, FacturaServicioId DESC);
    CREATE INDEX IX_FacturaServicio_MaquinaFecha ON billing.FacturaServicio(Maquina, Fecha DESC);
    CREATE INDEX IX_FacturaServicio_Reporte ON billing.FacturaServicio(Reporte);
END;
COMMIT TRANSACTION;
