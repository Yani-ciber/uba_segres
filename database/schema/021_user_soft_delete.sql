/* Additive account retirement marker. Existing users and their history are preserved. */
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF COL_LENGTH(N'security.Usuario', N'EliminadoUtc') IS NULL
    ALTER TABLE security.Usuario ADD EliminadoUtc datetime2(0) NULL;

COMMIT TRANSACTION;
