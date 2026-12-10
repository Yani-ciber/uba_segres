/* Production rate stored per machine; nullable because existing machines may not have a verified rate. */
IF COL_LENGTH(N'core.Maquina', N'ProduccionPorHora') IS NULL
BEGIN
    ALTER TABLE core.Maquina
        ADD ProduccionPorHora decimal(12,2) NULL;
END;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = N'CK_Maquina_ProduccionPorHora_NonNegative'
      AND parent_object_id = OBJECT_ID(N'core.Maquina')
)
BEGIN
    ALTER TABLE core.Maquina WITH CHECK
        ADD CONSTRAINT CK_Maquina_ProduccionPorHora_NonNegative
        CHECK (ProduccionPorHora IS NULL OR ProduccionPorHora >= 0);
END;
GO
