/* Actualiza la lista de precios de repuestos UNIBANCA del 01/04/2026.
   Importes en USD sin IGV. Asigna los 11 códigos a ambas sedes.
   No cambia cantidades existentes; crea con stock cero solo las existencias faltantes. */
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'UBA_SEGRES_V2'
    THROW 51210, 'Selecciona UBA_SEGRES_V2 antes de ejecutar.', 1;
IF COL_LENGTH(N'inventory.Repuesto', N'CostoUnitario') IS NULL OR COL_LENGTH(N'inventory.Repuesto', N'CostoMoneda') IS NULL
    THROW 51211, 'Ejecuta primero schema/004_legacy_support.sql y schema/011_currency_correction.sql.', 1;
IF OBJECT_ID(N'tempdb..#PrecioListaUnibanca') IS NOT NULL DROP TABLE #PrecioListaUnibanca;
IF OBJECT_ID(N'tempdb..#SedesPrecio') IS NOT NULL DROP TABLE #SedesPrecio;

CREATE TABLE #PrecioListaUnibanca (
    Codigo nvarchar(100) NOT NULL PRIMARY KEY,
    Nombre nvarchar(200) NOT NULL,
    PrecioUsd decimal(12,2) NOT NULL
);
INSERT #PrecioListaUnibanca (Codigo, Nombre, PrecioUsd) VALUES
    (N'558734-401', N'Stickers, Card Affixing, MXD, Zone Coat', 28.00),
    (N'559789-503', N'Graphics Monochrome Ribbon, White', 202.00),
    (N'559789-601', N'Graphics Monochrome Ribbon, Black, High Density', 111.00),
    (N'559790-602', N'Foil, Topping, Black', 44.30),
    (N'559790-603', N'Foil, Topping, Metallic Gold', 39.00),
    (N'559790-613', N'Foil, Topping, Metallic Silver', 39.00),
    (N'559791-201', N'Cleaning, Tape, Blue', 71.60),
    (N'565697-001', N'CardGard(TM), Overlay, UV-Curable, semi-gloss', 276.00),
    (N'804091-301', N'Ribbon, Indent, Black', 10.60),
    (N'571883-002', N'Printhead, Graphics Gen2, 300dpi', 1540.00),
    (N'509856-001', N'Field Kit Filter Laser engraver', 380.00);

IF (SELECT COUNT(*) FROM #PrecioListaUnibanca) <> 11
    THROW 51212, 'La lista debe contener los 11 artículos del documento.', 1;

DECLARE @SedeIndependencia int, @SedeMiraflores int;
SELECT
    @SedeIndependencia = MAX(CASE WHEN UPPER(LTRIM(RTRIM(Nombre))) = N'INDEPENDENCIA' THEN SedeId END),
    @SedeMiraflores = MAX(CASE WHEN UPPER(LTRIM(RTRIM(Nombre))) = N'MIRAFLORES' THEN SedeId END)
FROM core.Sede
WHERE UPPER(LTRIM(RTRIM(Nombre))) IN (N'INDEPENDENCIA', N'MIRAFLORES');
IF @SedeIndependencia IS NULL OR @SedeMiraflores IS NULL
    THROW 51213, 'No se encontraron las sedes INDEPENDENCIA y MIRAFLORES.', 1;

CREATE TABLE #SedesPrecio (SedeId int NOT NULL PRIMARY KEY, Nombre nvarchar(30) NOT NULL);
INSERT #SedesPrecio (SedeId, Nombre) VALUES
    (@SedeIndependencia, N'INDEPENDENCIA'),
    (@SedeMiraflores, N'MIRAFLORES');

DECLARE @RepuestosNuevos int = (
    SELECT COUNT(*) FROM #PrecioListaUnibanca p
    WHERE NOT EXISTS (SELECT 1 FROM inventory.Repuesto r WHERE UPPER(LTRIM(RTRIM(r.Codigo))) = p.Codigo)
);
DECLARE @NombresActualizados int = (
    SELECT COUNT(*) FROM #PrecioListaUnibanca p
    JOIN inventory.Repuesto r ON UPPER(LTRIM(RTRIM(r.Codigo))) = p.Codigo
    WHERE r.Nombre <> p.Nombre
);
DECLARE @PreciosActualizados int = (
    SELECT COUNT(*) FROM #PrecioListaUnibanca p
    JOIN inventory.Repuesto r ON UPPER(LTRIM(RTRIM(r.Codigo))) = p.Codigo
    WHERE ISNULL(r.CostoUnitario, -1) <> p.PrecioUsd OR ISNULL(r.CostoMoneda, '') <> 'USD'
);
DECLARE @ExistenciasAgregadas int;

BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE r
       SET Codigo = p.Codigo,
           Nombre = p.Nombre,
           CostoUnitario = p.PrecioUsd,
           CostoMoneda = 'USD'
    FROM inventory.Repuesto r
    JOIN #PrecioListaUnibanca p ON UPPER(LTRIM(RTRIM(r.Codigo))) = p.Codigo
    WHERE r.Codigo <> p.Codigo
       OR r.Nombre <> p.Nombre
       OR ISNULL(r.CostoUnitario, -1) <> p.PrecioUsd
       OR ISNULL(r.CostoMoneda, '') <> 'USD';

    INSERT inventory.Repuesto (Codigo, Nombre, Unidad, StockMinimo, Activo, CostoUnitario, CostoMoneda)
    SELECT p.Codigo, p.Nombre, N'unidad', 0, 1, p.PrecioUsd, 'USD'
    FROM #PrecioListaUnibanca p
    WHERE NOT EXISTS (SELECT 1 FROM inventory.Repuesto r WHERE r.Codigo = p.Codigo);

    SELECT @ExistenciasAgregadas = COUNT(*)
    FROM #PrecioListaUnibanca p
    CROSS JOIN #SedesPrecio s
    JOIN inventory.Repuesto r ON UPPER(LTRIM(RTRIM(r.Codigo))) = p.Codigo
    WHERE NOT EXISTS (
        SELECT 1 FROM inventory.Existencia e
        WHERE e.RepuestoId = r.RepuestoId AND e.SedeId = s.SedeId
    );

    INSERT inventory.Existencia (RepuestoId, SedeId, StockActual)
    SELECT r.RepuestoId, s.SedeId, 0
    FROM #PrecioListaUnibanca p
    CROSS JOIN #SedesPrecio s
    JOIN inventory.Repuesto r ON UPPER(LTRIM(RTRIM(r.Codigo))) = p.Codigo
    WHERE NOT EXISTS (
        SELECT 1 FROM inventory.Existencia e
        WHERE e.RepuestoId = r.RepuestoId AND e.SedeId = s.SedeId
    );

    COMMIT TRANSACTION;

    SELECT (SELECT COUNT(*) FROM #PrecioListaUnibanca) AS ArticulosDeLaLista,
           @RepuestosNuevos AS RepuestosAgregados,
           @NombresActualizados AS NombresActualizados,
           @PreciosActualizados AS PreciosActualizados,
           @ExistenciasAgregadas AS ExistenciasDeSedeAgregadas,
           CAST(N'USD, sin IGV; lista vigente al 01/04/2026' AS nvarchar(80)) AS OrigenPrecio;

    SELECT r.Codigo, r.Nombre, s.Nombre AS Sede, e.StockActual AS Stock,
           r.CostoUnitario AS PrecioUnitarioUSD_SinIGV
    FROM #PrecioListaUnibanca p
    JOIN inventory.Repuesto r ON r.Codigo = p.Codigo
    JOIN inventory.Existencia e ON e.RepuestoId = r.RepuestoId
    JOIN #SedesPrecio s ON s.SedeId = e.SedeId
    ORDER BY r.Codigo, s.Nombre;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
