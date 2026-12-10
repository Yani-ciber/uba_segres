/* Additive follow-up for KPI-VI module inspections. Keeps recommendation and actual date. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'maintenance.RevisionModuloPlan', N'U') IS NULL
BEGIN
    CREATE TABLE maintenance.RevisionModuloPlan (
        RevisionModuloPlanId bigint IDENTITY(1,1) NOT NULL
            CONSTRAINT PK_RevisionModuloPlan PRIMARY KEY,
        ModuloId int NOT NULL,
        FechaRecomendada date NOT NULL,
        FechaProgramada date NOT NULL,
        FechaRevisada date NULL,
        Estado nvarchar(20) NOT NULL
            CONSTRAINT DF_RevisionModuloPlan_Estado DEFAULT N'Programada',
        Observacion nvarchar(500) NULL,
        CreadoPorUsuarioId int NOT NULL,
        CreadoUtc datetime2(0) NOT NULL
            CONSTRAINT DF_RevisionModuloPlan_CreadoUtc DEFAULT SYSUTCDATETIME(),
        ActualizadoUtc datetime2(0) NOT NULL
            CONSTRAINT DF_RevisionModuloPlan_ActualizadoUtc DEFAULT SYSUTCDATETIME(),
        RowVersion rowversion NOT NULL,
        CONSTRAINT FK_RevisionModuloPlan_Modulo FOREIGN KEY (ModuloId)
            REFERENCES maintenance.Modulo(ModuloId),
        CONSTRAINT FK_RevisionModuloPlan_Usuario FOREIGN KEY (CreadoPorUsuarioId)
            REFERENCES security.Usuario(UsuarioId),
        CONSTRAINT CK_RevisionModuloPlan_Estado CHECK
            (Estado IN (N'Programada', N'Revisada', N'Cancelada')),
        CONSTRAINT CK_RevisionModuloPlan_FechaRevisada CHECK
            ((Estado = N'Revisada' AND FechaRevisada IS NOT NULL)
             OR (Estado <> N'Revisada' AND FechaRevisada IS NULL))
    );

    CREATE INDEX IX_RevisionModuloPlan_Estado_Fecha
        ON maintenance.RevisionModuloPlan(Estado, FechaProgramada)
        INCLUDE (ModuloId, FechaRecomendada, FechaRevisada);
    CREATE UNIQUE INDEX UX_RevisionModuloPlan_Modulo_FechaProgramada
        ON maintenance.RevisionModuloPlan(ModuloId, FechaProgramada)
        WHERE Estado <> N'Cancelada';
END;

COMMIT TRANSACTION;
