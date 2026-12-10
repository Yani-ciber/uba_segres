/* Add monthly operating shifts and documented machine/operator absences.
   Additive only: no existing records are changed or removed. */
IF DB_NAME() NOT IN (N'UBA_SEGRES_V2', N'SEGRES_DEMO_ANONIMIZADA')
    THROW 51901, 'Turnos y cobertura solo se pueden instalar en UBA_SEGRES_V2 o SEGRES_DEMO_ANONIMIZADA.', 1;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF SCHEMA_ID(N'operation') IS NULL EXEC(N'CREATE SCHEMA operation');

IF OBJECT_ID(N'operation.HorarioTurnoMensual', N'U') IS NULL
BEGIN
    CREATE TABLE operation.HorarioTurnoMensual
    (
        HorarioTurnoMensualId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_HorarioTurnoMensual PRIMARY KEY,
        Anio int NOT NULL,
        Mes tinyint NOT NULL,
        DiaSemana tinyint NOT NULL,
        CodigoTurno nvarchar(30) NOT NULL,
        NombreTurno nvarchar(60) NOT NULL,
        HoraInicio time(0) NOT NULL,
        HoraFin time(0) NOT NULL,
        TerminaDiaSiguiente bit NOT NULL CONSTRAINT DF_HorarioTurnoMensual_TerminaDiaSiguiente DEFAULT 0,
        Activo bit NOT NULL CONSTRAINT DF_HorarioTurnoMensual_Activo DEFAULT 1,
        ActualizadoPorUsuarioId int NOT NULL,
        ActualizadoUtc datetime2(0) NOT NULL CONSTRAINT DF_HorarioTurnoMensual_ActualizadoUtc DEFAULT SYSUTCDATETIME(),
        RowVersion rowversion NOT NULL,
        CONSTRAINT FK_HorarioTurnoMensual_Usuario FOREIGN KEY(ActualizadoPorUsuarioId) REFERENCES security.Usuario(UsuarioId),
        CONSTRAINT CK_HorarioTurnoMensual_Anio CHECK(Anio BETWEEN 2000 AND 2100),
        CONSTRAINT CK_HorarioTurnoMensual_Mes CHECK(Mes BETWEEN 1 AND 12),
        CONSTRAINT CK_HorarioTurnoMensual_Dia CHECK(DiaSemana BETWEEN 1 AND 6),
        CONSTRAINT CK_HorarioTurnoMensual_Horas CHECK(HoraInicio <> HoraFin OR TerminaDiaSiguiente = 1)
    );
    CREATE UNIQUE INDEX UX_HorarioTurnoMensual_PeriodoDiaTurno
        ON operation.HorarioTurnoMensual(Anio, Mes, DiaSemana, CodigoTurno);
END;

IF OBJECT_ID(N'operation.RegistroSinOperador', N'U') IS NULL
BEGIN
    CREATE TABLE operation.RegistroSinOperador
    (
        RegistroSinOperadorId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_RegistroSinOperador PRIMARY KEY,
        MaquinaId int NOT NULL,
        Fecha date NOT NULL,
        CodigoTurno nvarchar(30) NOT NULL,
        HorasAfectadas decimal(6,2) NOT NULL,
        Motivo nvarchar(40) NOT NULL,
        Observacion nvarchar(500) NULL,
        Anulado bit NOT NULL CONSTRAINT DF_RegistroSinOperador_Anulado DEFAULT 0,
        RegistradoPorUsuarioId int NOT NULL,
        RegistradoUtc datetime2(0) NOT NULL CONSTRAINT DF_RegistroSinOperador_RegistradoUtc DEFAULT SYSUTCDATETIME(),
        AnuladoPorUsuarioId int NULL,
        AnuladoUtc datetime2(0) NULL,
        RowVersion rowversion NOT NULL,
        CONSTRAINT FK_RegistroSinOperador_Maquina FOREIGN KEY(MaquinaId) REFERENCES core.Maquina(MaquinaId),
        CONSTRAINT FK_RegistroSinOperador_Usuario FOREIGN KEY(RegistradoPorUsuarioId) REFERENCES security.Usuario(UsuarioId),
        CONSTRAINT FK_RegistroSinOperador_UsuarioAnula FOREIGN KEY(AnuladoPorUsuarioId) REFERENCES security.Usuario(UsuarioId),
        CONSTRAINT CK_RegistroSinOperador_Horas CHECK(HorasAfectadas > 0 AND HorasAfectadas <= 24),
        CONSTRAINT CK_RegistroSinOperador_Motivo CHECK(Motivo IN (N'Salud', N'Permiso', N'Vacaciones', N'Ausencia', N'Otro')),
        CONSTRAINT CK_RegistroSinOperador_Anulacion CHECK((Anulado = 0 AND AnuladoPorUsuarioId IS NULL AND AnuladoUtc IS NULL) OR Anulado = 1)
    );
    CREATE INDEX IX_RegistroSinOperador_FechaMaquinaTurno
        ON operation.RegistroSinOperador(Fecha, MaquinaId, CodigoTurno) INCLUDE(HorasAfectadas, Motivo, Anulado);
    CREATE UNIQUE INDEX UX_RegistroSinOperador_Activo
        ON operation.RegistroSinOperador(MaquinaId, Fecha, CodigoTurno) WHERE Anulado = 0;
END;

IF NOT EXISTS (SELECT 1 FROM security.Permiso WHERE Codigo=N'turnos.manage')
    INSERT security.Permiso(Codigo, Nombre) VALUES (N'turnos.manage', N'Administrar turnos y cobertura de operadores');

INSERT security.RolPermiso(RolId, PermisoId)
SELECT r.RolId, p.PermisoId
FROM security.Rol r
CROSS JOIN security.Permiso p
WHERE r.Nombre IN (N'Administrador', N'Admin')
  AND p.Codigo=N'turnos.manage'
  AND NOT EXISTS (SELECT 1 FROM security.RolPermiso rp WHERE rp.RolId=r.RolId AND rp.PermisoId=p.PermisoId);

COMMIT TRANSACTION;
