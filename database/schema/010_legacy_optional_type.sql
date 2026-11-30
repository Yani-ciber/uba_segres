/* Historical maintenance rows have no type in three source records. */
ALTER TABLE maintenance.OrdenMantenimiento ALTER COLUMN TipoMantenimientoId int NULL;
