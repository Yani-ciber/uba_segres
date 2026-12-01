/* Creates a single module catalog while retaining maintenance.Modulo as the
   historical machine-to-module link used by maintenance details and parts. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'maintenance.CatalogoModulo', N'U') IS NULL
BEGIN
    CREATE TABLE maintenance.CatalogoModulo (
        CatalogoModuloId int IDENTITY(1,1) NOT NULL CONSTRAINT PK_CatalogoModulo PRIMARY KEY,
        Codigo nvarchar(50) NULL,
        Nombre nvarchar(120) NOT NULL,
        Activo bit NOT NULL CONSTRAINT DF_CatalogoModulo_Activo DEFAULT(1),
        CreadoUtc datetime2(0) NOT NULL CONSTRAINT DF_CatalogoModulo_CreadoUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_CatalogoModulo_Nombre UNIQUE(Nombre)
    );

    INSERT maintenance.CatalogoModulo(Codigo, Nombre, Activo)
    SELECT MIN(NULLIF(LTRIM(RTRIM(Codigo)), N'')), LTRIM(RTRIM(Nombre)), CONVERT(bit, MAX(CONVERT(int, Activo)))
    FROM maintenance.Modulo
    WHERE NULLIF(LTRIM(RTRIM(Nombre)), N'') IS NOT NULL
    GROUP BY LTRIM(RTRIM(Nombre));
END;

COMMIT TRANSACTION;
