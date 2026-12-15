-- MES: en Impresión y Corte también se trabaja con totes.
UPDATE produccion.estacion SET usa_tote = true WHERE codigo IN ('IMP', 'COR');
