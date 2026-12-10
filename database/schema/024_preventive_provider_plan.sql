/* Additive provider preventive schedule; existing maintenance records remain unchanged. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'maintenance.PlanPreventivoProveedor', N'U') IS NULL
BEGIN
    CREATE TABLE maintenance.PlanPreventivoProveedor (
        PlanPreventivoProveedorId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_PlanPreventivoProveedor PRIMARY KEY,
        MaquinaId int NOT NULL,
        Proveedor nvarchar(120) NOT NULL,
        FechaProgramada date NOT NULL,
        HoraProgramada time(0) NOT NULL CONSTRAINT DF_PlanPreventivoProveedor_HoraProgramada DEFAULT '09:00:00',
        Observacion nvarchar(500) NULL,
        Estado nvarchar(20) NOT NULL CONSTRAINT DF_PlanPreventivoProveedor_Estado DEFAULT N'Programado',
        OrdenMantenimientoId bigint NULL,
        CreadoPorUsuarioId int NOT NULL,
        CreadoUtc datetime2(0) NOT NULL CONSTRAINT DF_PlanPreventivoProveedor_CreadoUtc DEFAULT SYSUTCDATETIME(),
        ActualizadoUtc datetime2(0) NOT NULL CONSTRAINT DF_PlanPreventivoProveedor_ActualizadoUtc DEFAULT SYSUTCDATETIME(),
        RowVersion rowversion NOT NULL,
        CONSTRAINT FK_PlanPreventivoProveedor_Maquina FOREIGN KEY(MaquinaId) REFERENCES core.Maquina(MaquinaId),
        CONSTRAINT FK_PlanPreventivoProveedor_Orden FOREIGN KEY(OrdenMantenimientoId) REFERENCES maintenance.OrdenMantenimiento(OrdenMantenimientoId),
        CONSTRAINT FK_PlanPreventivoProveedor_Usuario FOREIGN KEY(CreadoPorUsuarioId) REFERENCES security.Usuario(UsuarioId),
        CONSTRAINT CK_PlanPreventivoProveedor_Estado CHECK(Estado IN (N'Programado', N'Atendido', N'Cancelado'))
    );
    CREATE INDEX IX_PlanPreventivoProveedor_Maquina_Fecha
        ON maintenance.PlanPreventivoProveedor(MaquinaId, FechaProgramada);
    CREATE UNIQUE INDEX UX_PlanPreventivoProveedor_Orden
        ON maintenance.PlanPreventivoProveedor(OrdenMantenimientoId)
        WHERE OrdenMantenimientoId IS NOT NULL;
END;

COMMIT TRANSACTION;
