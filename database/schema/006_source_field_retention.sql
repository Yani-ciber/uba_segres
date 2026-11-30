/* Preserve original values that do not map to normalized fields without loss. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;
ALTER TABLE security.Usuario ADD
    FechaRegistroOrigen datetime2(0) NULL,
    FechaActualizacionOrigen datetime2(0) NULL;
ALTER TABLE maintenance.OrdenMantenimiento ADD
    TipoOrigen nvarchar(50) NULL,
    DiaSemanaOrigen nvarchar(50) NULL,
    NombreMaquinaOrigen nvarchar(50) NULL,
    SeveridadOrigen nvarchar(50) NULL,
    TecnicoOrigen nvarchar(50) NULL,
    TipoRegistroOrigen nvarchar(50) NULL,
    CriticidadOrigen nvarchar(50) NULL,
    TiempoEspera time(0) NULL,
    TiempoSolucion time(0) NULL,
    TiempoTotal time(0) NULL,
    HorasNoAcumuladas time(0) NULL,
    AtencionOrigen nvarchar(255) NULL,
    SolucionTiempoOrigen nvarchar(255) NULL,
    TotalTiempoOrigen nvarchar(255) NULL,
    TSolOrigen nvarchar(255) NULL,
    SerieOrigen nvarchar(100) NULL,
    ModeloOrigen nvarchar(100) NULL,
    RepuestosOrigen nvarchar(max) NULL,
    FechaRegistroOrigen datetime2(0) NULL;
COMMIT TRANSACTION;
