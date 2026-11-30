/* Additive account features. Run once against UBA_SEGRES_V2 before restarting the API. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'security.PerfilUsuario', N'U') IS NULL
BEGIN
    CREATE TABLE security.PerfilUsuario (
        UsuarioId int NOT NULL CONSTRAINT PK_PerfilUsuario PRIMARY KEY,
        Foto varbinary(max) NOT NULL,
        ContentType nvarchar(80) NOT NULL,
        ActualizadoUtc datetime2(0) NOT NULL CONSTRAINT DF_PerfilUsuario_ActualizadoUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_PerfilUsuario_Usuario FOREIGN KEY(UsuarioId) REFERENCES security.Usuario(UsuarioId) ON DELETE CASCADE
    );
END;

IF OBJECT_ID(N'security.SolicitudRegistro', N'U') IS NULL
BEGIN
    CREATE TABLE security.SolicitudRegistro (
        SolicitudRegistroId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_SolicitudRegistro PRIMARY KEY,
        Nombre nvarchar(100) NOT NULL,
        Apellido nvarchar(100) NOT NULL,
        Correo nvarchar(254) NOT NULL,
        NombreUsuario nvarchar(100) NOT NULL,
        HashContrasena nvarchar(500) NOT NULL,
        CreadoUtc datetime2(0) NOT NULL CONSTRAINT DF_SolicitudRegistro_CreadoUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_SolicitudRegistro_Correo UNIQUE(Correo),
        CONSTRAINT UQ_SolicitudRegistro_NombreUsuario UNIQUE(NombreUsuario)
    );
END;

IF OBJECT_ID(N'security.TokenRecuperacionContrasena', N'U') IS NULL
BEGIN
    CREATE TABLE security.TokenRecuperacionContrasena (
        TokenRecuperacionContrasenaId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_TokenRecuperacionContrasena PRIMARY KEY,
        UsuarioId int NOT NULL,
        TokenHash char(64) NOT NULL,
        ExpiraUtc datetime2(0) NOT NULL,
        UsadoUtc datetime2(0) NULL,
        CreadoUtc datetime2(0) NOT NULL CONSTRAINT DF_TokenRecuperacion_CreadoUtc DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_TokenRecuperacion_Usuario FOREIGN KEY(UsuarioId) REFERENCES security.Usuario(UsuarioId) ON DELETE CASCADE
    );
    CREATE INDEX IX_TokenRecuperacion_Usuario_Expira ON security.TokenRecuperacionContrasena(UsuarioId, ExpiraUtc);
END;

COMMIT TRANSACTION;
