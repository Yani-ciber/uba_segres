/*
   Registra la lista de repuestos facturables de insumos Unibanca,
   vigente desde el 01/04/2026. Precios en USD sin IGV.
   Conserva el costo de inventario: esta tabla guarda la tarifa para facturación
   y su vigencia, enlazada al catálogo inventory.Repuesto.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51250, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;
IF OBJECT_ID(N'inventory.Repuesto', N'U') IS NULL
    THROW 51251, 'No existe inventory.Repuesto.', 1;
IF SCHEMA_ID(N'billing') IS NULL
    THROW 51252, 'No existe el esquema billing.', 1;

IF OBJECT_ID(N'billing.RepuestoFacturable', N'U') IS NULL
BEGIN
    CREATE TABLE billing.RepuestoFacturable (
        RepuestoId int NOT NULL,
        VigenteDesde date NOT NULL,
        VigenteHasta date NULL,
        PrecioUnitario decimal(12,2) NOT NULL,
        Moneda char(3) NOT NULL CONSTRAINT DF_RepuestoFacturable_Moneda DEFAULT ('USD'),
        IncluyeIGV bit NOT NULL CONSTRAINT DF_RepuestoFacturable_IncluyeIGV DEFAULT (0),
        Fuente nvarchar(200) NOT NULL,
        Activo bit NOT NULL CONSTRAINT DF_RepuestoFacturable_Activo DEFAULT (1),
        CreadoUtc datetime2(0) NOT NULL CONSTRAINT DF_RepuestoFacturable_CreadoUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT PK_RepuestoFacturable PRIMARY KEY (RepuestoId, VigenteDesde),
        CONSTRAINT FK_RepuestoFacturable_Repuesto FOREIGN KEY (RepuestoId)
            REFERENCES inventory.Repuesto(RepuestoId),
        CONSTRAINT CK_RepuestoFacturable_Precio CHECK (PrecioUnitario >= 0),
        CONSTRAINT CK_RepuestoFacturable_Vigencia CHECK (VigenteHasta IS NULL OR VigenteHasta >= VigenteDesde)
    );

    CREATE INDEX IX_RepuestoFacturable_Vigencia
        ON billing.RepuestoFacturable (Activo, VigenteDesde, VigenteHasta, RepuestoId);
END;

IF OBJECT_ID(N'tempdb..#ListaFacturable') IS NOT NULL DROP TABLE #ListaFacturable;
CREATE TABLE #ListaFacturable (
    Codigo nvarchar(100) NOT NULL PRIMARY KEY,
    PrecioUnitario decimal(12,2) NOT NULL,
    Fuente nvarchar(200) NOT NULL
);

INSERT #ListaFacturable (Codigo, PrecioUnitario, Fuente) VALUES
    (N'558734-401', 28.00,   N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'559789-503', 202.00,  N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'559789-601', 111.00,  N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'559790-602', 44.30,   N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'559790-603', 39.00,   N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'559790-613', 39.00,   N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'559791-201', 71.60,   N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'565697-001', 276.00,  N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'804091-301', 10.60,   N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'571883-002', 1540.00, N'Lista de precios de insumos Unibanca al 01/04/2026'),
    (N'509856-001', 380.00,  N'Lista de precios de insumos Unibanca al 01/04/2026');

IF (SELECT COUNT(*) FROM #ListaFacturable) <> 11
    THROW 51253, 'La lista de precios debe tener exactamente 11 códigos.', 1;

IF EXISTS (
    SELECT 1
    FROM #ListaFacturable AS l
    WHERE NOT EXISTS (
        SELECT 1 FROM inventory.Repuesto AS r
        WHERE UPPER(LTRIM(RTRIM(r.Codigo))) = UPPER(LTRIM(RTRIM(l.Codigo)))
    )
)
    THROW 51254, 'Falta al menos un código de la lista en inventory.Repuesto. Revisa los códigos antes de continuar.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE target
       SET target.VigenteHasta = NULL,
           target.PrecioUnitario = list.PrecioUnitario,
           target.Moneda = 'USD',
           target.IncluyeIGV = 0,
           target.Fuente = list.Fuente,
           target.Activo = 1
    FROM billing.RepuestoFacturable AS target
    JOIN inventory.Repuesto AS r ON r.RepuestoId = target.RepuestoId
    JOIN #ListaFacturable AS list
      ON UPPER(LTRIM(RTRIM(r.Codigo))) = UPPER(LTRIM(RTRIM(list.Codigo)))
    WHERE target.VigenteDesde = CONVERT(date, '20260401', 112);

    INSERT billing.RepuestoFacturable (
        RepuestoId, VigenteDesde, VigenteHasta, PrecioUnitario,
        Moneda, IncluyeIGV, Fuente, Activo
    )
    SELECT r.RepuestoId, CONVERT(date, '20260401', 112), NULL, list.PrecioUnitario,
           'USD', 0, list.Fuente, 1
    FROM #ListaFacturable AS list
    JOIN inventory.Repuesto AS r
      ON UPPER(LTRIM(RTRIM(r.Codigo))) = UPPER(LTRIM(RTRIM(list.Codigo)))
    WHERE NOT EXISTS (
        SELECT 1
        FROM billing.RepuestoFacturable AS target
        WHERE target.RepuestoId = r.RepuestoId
          AND target.VigenteDesde = CONVERT(date, '20260401', 112)
    );

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT r.Codigo, r.Nombre, t.PrecioUnitario, t.Moneda,
       t.IncluyeIGV, t.VigenteDesde, t.VigenteHasta, t.Fuente
FROM billing.RepuestoFacturable AS t
JOIN inventory.Repuesto AS r ON r.RepuestoId = t.RepuestoId
JOIN #ListaFacturable AS list
  ON UPPER(LTRIM(RTRIM(r.Codigo))) = UPPER(LTRIM(RTRIM(list.Codigo)))
WHERE t.VigenteDesde = CONVERT(date, '20260401', 112)
ORDER BY r.Codigo;
