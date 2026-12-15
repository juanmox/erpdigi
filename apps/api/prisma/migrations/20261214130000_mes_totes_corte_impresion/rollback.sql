-- Los totes que estuvieran cargados ahí se vacían solos al moverse el bulto.
UPDATE produccion.estacion SET usa_tote = false WHERE codigo IN ('IMP', 'COR');
