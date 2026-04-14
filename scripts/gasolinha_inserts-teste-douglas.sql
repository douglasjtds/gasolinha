-- =============================================================
-- Script de insercao - App Gasolinha
-- Tabela: public.refuels
-- Veiculo: Iron 883 (69074bab-c0f2-4179-bd17-667146d3c380)
-- Usuario: 7609a4e3-a3b3-4ff0-adc9-b2a7b4d71174
-- Periodo: 07/06/2025 a 13/04/2026 | Total: 54 registros
-- Odometro inicial (07/06/2025): 14778.5
--   Calculo: odometro atual 23367 - total km percorridos 8588.5
-- km_per_liter    = ROUND(km_driven / liters, 2)
-- price_per_liter = ROUND(total_cost / liters, 2)
-- =============================================================

DO $$
DECLARE
  v_vehicle_id uuid := '69074bab-c0f2-4179-bd17-667146d3c380';
  v_user_id    uuid := '7609a4e3-a3b3-4ff0-adc9-b2a7b4d71174';
  v_fuel       text := 'gasoline';
BEGIN

  INSERT INTO public.refuels
    (vehicle_id, user_id, date, km_driven, liters, total_cost,
     fuel_type, km_per_liter, price_per_liter, odometer, notes)
  VALUES
  (v_vehicle_id,v_user_id,'2025-06-07',NULL,8.2,48.3,v_fuel,NULL,ROUND(48.3/8.2,2),14778.5,NULL),
  (v_vehicle_id,v_user_id,'2025-06-11',115.0,8.94,52.67,v_fuel,ROUND(115.0/8.94,2),ROUND(52.67/8.94,2),14893.5,NULL),
  (v_vehicle_id,v_user_id,'2025-06-25',143.1,9.34,62.48,v_fuel,ROUND(143.1/9.34,2),ROUND(62.48/9.34,2),15036.6,NULL),
  (v_vehicle_id,v_user_id,'2025-06-27',158.0,8.63,50.0,v_fuel,ROUND(158.0/8.63,2),ROUND(50.0/8.63,2),15194.6,NULL),
  (v_vehicle_id,v_user_id,'2025-06-28',191.7,8.55,51.21,v_fuel,ROUND(191.7/8.55,2),ROUND(51.21/8.55,2),15386.3,'Ida Tiradentes'),
  (v_vehicle_id,v_user_id,'2025-06-29',179.6,9.22,55.97,v_fuel,ROUND(179.6/9.22,2),ROUND(55.97/9.22,2),15565.9,NULL),
  (v_vehicle_id,v_user_id,'2025-07-02',188.1,9.39,57.1,v_fuel,ROUND(188.1/9.39,2),ROUND(57.1/9.39,2),15754.0,NULL),
  (v_vehicle_id,v_user_id,'2025-07-04',117.9,6.14,37.33,v_fuel,ROUND(117.9/6.14,2),ROUND(37.33/6.14,2),15871.9,NULL),
  (v_vehicle_id,v_user_id,'2025-07-21',134.7,8.75,50.69,v_fuel,ROUND(134.7/8.75,2),ROUND(50.69/8.75,2),16006.6,'Ida pra Marataizes'),
  (v_vehicle_id,v_user_id,'2025-07-22',143.3,6.31,38.43,v_fuel,ROUND(143.3/6.31,2),ROUND(38.43/6.31,2),16149.9,NULL),
  (v_vehicle_id,v_user_id,'2025-07-22',220.5,9.0,62.17,v_fuel,ROUND(220.5/9.0,2),ROUND(62.17/9.0,2),16370.4,NULL),
  (v_vehicle_id,v_user_id,'2025-07-22',202.7,10.38,69.97,v_fuel,ROUND(202.7/10.38,2),ROUND(69.97/10.38,2),16573.1,NULL),
  (v_vehicle_id,v_user_id,'2025-07-26',168.0,8.6,54.0,v_fuel,ROUND(168.0/8.6,2),ROUND(54.0/8.6,2),16741.1,NULL),
  (v_vehicle_id,v_user_id,'2025-07-26',212.3,9.36,57.94,v_fuel,ROUND(212.3/9.36,2),ROUND(57.94/9.36,2),16953.4,NULL),
  (v_vehicle_id,v_user_id,'2025-07-26',190.0,8.07,49.15,v_fuel,ROUND(190.0/8.07,2),ROUND(49.15/8.07,2),17143.4,NULL),
  (v_vehicle_id,v_user_id,'2025-08-03',200.0,8.9,51.9,v_fuel,ROUND(200.0/8.9,2),ROUND(51.9/8.9,2),17343.4,NULL),
  (v_vehicle_id,v_user_id,'2025-08-09',142.2,9.37,57.08,v_fuel,ROUND(142.2/9.37,2),ROUND(57.08/9.37,2),17485.6,NULL),
  (v_vehicle_id,v_user_id,'2025-08-13',182.5,9.41,57.31,v_fuel,ROUND(182.5/9.41,2),ROUND(57.31/9.41,2),17668.1,NULL),
  (v_vehicle_id,v_user_id,'2025-08-24',157.8,8.6,49.91,v_fuel,ROUND(157.8/8.6,2),ROUND(49.91/8.6,2),17825.9,NULL),
  (v_vehicle_id,v_user_id,'2025-08-29',119.7,6.65,41.86,v_fuel,ROUND(119.7/6.65,2),ROUND(41.86/6.65,2),17945.6,'Viagem Tres Marias'),
  (v_vehicle_id,v_user_id,'2025-08-29',236.2,10.4,65.13,v_fuel,ROUND(236.2/10.4,2),ROUND(65.13/10.4,2),18181.8,NULL),
  (v_vehicle_id,v_user_id,'2025-08-31',197.6,9.09,53.54,v_fuel,ROUND(197.6/9.09,2),ROUND(53.54/9.09,2),18379.4,NULL),
  (v_vehicle_id,v_user_id,'2025-09-04',163.1,8.8,51.15,v_fuel,ROUND(163.1/8.8,2),ROUND(51.15/8.8,2),18542.5,NULL),
  (v_vehicle_id,v_user_id,'2025-09-12',141.1,8.11,46.93,v_fuel,ROUND(141.1/8.11,2),ROUND(46.93/8.11,2),18683.6,NULL),
  (v_vehicle_id,v_user_id,'2025-09-30',179.6,9.76,58.11,v_fuel,ROUND(179.6/9.76,2),ROUND(58.11/9.76,2),18863.2,NULL),
  (v_vehicle_id,v_user_id,'2025-10-03',166.7,10.16,59.46,v_fuel,ROUND(166.7/10.16,2),ROUND(59.46/10.16,2),19029.9,NULL),
  (v_vehicle_id,v_user_id,'2025-10-06',160.0,9.09,54.44,v_fuel,ROUND(160.0/9.09,2),ROUND(54.44/9.09,2),19189.9,NULL),
  (v_vehicle_id,v_user_id,'2025-10-11',145.0,8.88,53.19,v_fuel,ROUND(145.0/8.88,2),ROUND(53.19/8.88,2),19334.9,NULL),
  (v_vehicle_id,v_user_id,'2025-10-15',148.0,7.74,45.27,v_fuel,ROUND(148.0/7.74,2),ROUND(45.27/7.74,2),19482.9,NULL),
  (v_vehicle_id,v_user_id,'2025-10-16',88.8,6.07,35.55,v_fuel,ROUND(88.8/6.07,2),ROUND(35.55/6.07,2),19571.7,'Ida pra Serra do Cipo'),
  (v_vehicle_id,v_user_id,'2025-10-18',158.2,8.73,52.33,v_fuel,ROUND(158.2/8.73,2),ROUND(52.33/8.73,2),19729.9,NULL),
  (v_vehicle_id,v_user_id,'2025-10-19',156.2,8.22,50.72,v_fuel,ROUND(156.2/8.22,2),ROUND(50.72/8.22,2),19886.1,NULL),
  (v_vehicle_id,v_user_id,'2025-10-23',153.2,8.86,51.85,v_fuel,ROUND(153.2/8.86,2),ROUND(51.85/8.86,2),20039.3,NULL),
  (v_vehicle_id,v_user_id,'2025-10-27',148.2,9.32,54.53,v_fuel,ROUND(148.2/9.32,2),ROUND(54.53/9.32,2),20187.5,NULL),
  (v_vehicle_id,v_user_id,'2025-11-19',156.2,8.22,50.72,v_fuel,ROUND(156.2/8.22,2),ROUND(50.72/8.22,2),20343.7,NULL),
  (v_vehicle_id,v_user_id,'2025-12-04',155.2,9.17,53.67,v_fuel,ROUND(155.2/9.17,2),ROUND(53.67/9.17,2),20498.9,NULL),
  (v_vehicle_id,v_user_id,'2025-12-12',150.8,9.46,55.34,v_fuel,ROUND(150.8/9.46,2),ROUND(55.34/9.46,2),20649.7,NULL),
  (v_vehicle_id,v_user_id,'2025-12-17',164.4,7.88,47.2,v_fuel,ROUND(164.4/7.88,2),ROUND(47.2/7.88,2),20814.1,NULL),
  (v_vehicle_id,v_user_id,'2025-12-23',109.0,8.7,50.97,v_fuel,ROUND(109.0/8.7,2),ROUND(50.97/8.7,2),20923.1,NULL),
  (v_vehicle_id,v_user_id,'2025-12-25',189.0,9.19,53.79,v_fuel,ROUND(189.0/9.19,2),ROUND(53.79/9.19,2),21112.1,NULL),
  (v_vehicle_id,v_user_id,'2025-12-26',220.6,10.18,63.01,v_fuel,ROUND(220.6/10.18,2),ROUND(63.01/10.18,2),21332.7,'Viagem Muriae'),
  (v_vehicle_id,v_user_id,'2026-01-04',191.4,9.23,60.32,v_fuel,ROUND(191.4/9.23,2),ROUND(60.32/9.23,2),21524.1,'Viagem Muriae - parada 2'),
  (v_vehicle_id,v_user_id,'2026-01-04',182.0,8.88,56.74,v_fuel,ROUND(182.0/8.88,2),ROUND(56.74/8.88,2),21706.1,NULL),
  (v_vehicle_id,v_user_id,'2026-01-08',180.9,8.73,53.71,v_fuel,ROUND(180.9/8.73,2),ROUND(53.71/8.73,2),21887.0,NULL),
  (v_vehicle_id,v_user_id,'2026-01-12',158.1,8.05,48.86,v_fuel,ROUND(158.1/8.05,2),ROUND(48.86/8.05,2),22045.1,NULL),
  (v_vehicle_id,v_user_id,'2026-01-16',126.4,7.87,47.63,v_fuel,ROUND(126.4/7.87,2),ROUND(47.63/7.87,2),22171.5,NULL),
  (v_vehicle_id,v_user_id,'2026-01-26',191.1,10.81,65.42,v_fuel,ROUND(191.1/10.81,2),ROUND(65.42/10.81,2),22362.6,NULL),
  (v_vehicle_id,v_user_id,'2026-02-08',127.0,5.82,35.23,v_fuel,ROUND(127.0/5.82,2),ROUND(35.23/5.82,2),22489.6,NULL),
  (v_vehicle_id,v_user_id,'2026-02-11',121.1,8.78,54.21,v_fuel,ROUND(121.1/8.78,2),ROUND(54.21/8.78,2),22610.7,NULL),
  (v_vehicle_id,v_user_id,'2026-02-17',161.8,9.47,57.31,v_fuel,ROUND(161.8/9.47,2),ROUND(57.31/9.47,2),22772.5,NULL),
  (v_vehicle_id,v_user_id,'2026-02-28',145.0,7.77,45.78,v_fuel,ROUND(145.0/7.77,2),ROUND(45.78/7.77,2),22917.5,NULL),
  (v_vehicle_id,v_user_id,'2026-04-11',92.0,4.28,27.36,v_fuel,ROUND(92.0/4.28,2),ROUND(27.36/4.28,2),23009.5,'Viagem pra Claudio'),
  (v_vehicle_id,v_user_id,'2026-04-12',186.0,8.87,57.3,v_fuel,ROUND(186.0/8.87,2),ROUND(57.3/8.87,2),23195.5,NULL),
  (v_vehicle_id,v_user_id,'2026-04-13',171.5,9.2,57.91,v_fuel,ROUND(171.5/9.2,2),ROUND(57.91/9.2,2),23367.0,NULL);

  RAISE NOTICE 'Insercao concluida: 54 registros inseridos.';
END $$;

-- =============================================================
-- Odometro inicial 07/06/2025 : 14778.5
-- Odometro final  13/04/2026  : 23367.0
-- Registro duplicado 11/10/2025: desconsiderado
-- 07/06/2025 sem km_driven: km_per_liter = NULL
-- =============================================================
