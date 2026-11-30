/* Legacy invoice snapshots can contain negative adjustment/credit lines. */
IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE parent_object_id = OBJECT_ID(N'billing.FacturaServicio')
      AND name = N'CK_FacturaServicio_Montos'
)
    ALTER TABLE billing.FacturaServicio DROP CONSTRAINT CK_FacturaServicio_Montos;
