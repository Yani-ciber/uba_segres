/* The legacy code catalog contains different displayed names for the same part code. */
ALTER TABLE maintenance.PiezaMantenimiento ADD PiezaNombreOrigen nvarchar(100) NULL;
