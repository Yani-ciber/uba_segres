/* Keeps the equipment families listed in the supplier spare-parts catalogs. */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51200, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;

IF OBJECT_ID(N'inventory.RepuestoFamiliaEquipo', N'U') IS NULL
BEGIN
    CREATE TABLE inventory.RepuestoFamiliaEquipo (
        RepuestoId int NOT NULL,
        FamiliaEquipo nvarchar(10) NOT NULL,
        CONSTRAINT PK_RepuestoFamiliaEquipo PRIMARY KEY (RepuestoId, FamiliaEquipo),
        CONSTRAINT FK_RepuestoFamiliaEquipo_Repuesto FOREIGN KEY (RepuestoId)
            REFERENCES inventory.Repuesto(RepuestoId),
        CONSTRAINT CK_RepuestoFamiliaEquipo_Familia CHECK (FamiliaEquipo IN (N'MX', N'MXD', N'MXI'))
    );
END;
