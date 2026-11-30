-- Datos de ejemplo para probar con Supabase (club, grupos y alumnos inventados).
-- Sustitúyelos por los de tu club. El id del club es el que va en CLUB_ID.

insert into clubs (id, name, info, makeup_valid_days) values (
  '00000000-0000-0000-0000-000000000001',
  'Club Demo Pádel & Tenis',
  'Dirección: Calle del Ejemplo 12, Madrid.
Horario de recepción: lunes a viernes de 9:00 a 21:00, sábados de 9:00 a 14:00.
Escuela de pádel y tenis para adultos y niños (desde 5 años).
Grupos de máximo 4 alumnos en pádel y 6 en tenis, una hora por semana.
Precio orientativo: 45 €/mes adultos, 40 €/mes infantil. Matrícula: 20 € (una vez).
Clase de prueba gratuita para alumnos nuevos, sujeta a hueco en un grupo de su nivel.
Recuperaciones: si el club cancela una clase (lluvia, pista no disponible...), el alumno puede recuperarla en otro grupo de su mismo deporte, nivel y edad durante los 30 días siguientes, si hay hueco. Las faltas del alumno no se recuperan.
Material: el club presta palas y raquetas en las clases de iniciación.
Pagos: domiciliación mensual. Para cambios de pago o bajas, habla con coordinación.',
  30
);

insert into groups (id, club_id, name, sport, level, audience, weekday, start_time, court, coach_name, capacity, monthly_price_eur) values
  ('00000000-0000-0000-0001-000000000001', '00000000-0000-0000-0000-000000000001', 'Pádel iniciación lunes',   'padel', 'iniciacion', 'adultos',  1, '19:00', 'Pista 1', 'Lucía',  4, 45),
  ('00000000-0000-0000-0001-000000000002', '00000000-0000-0000-0000-000000000001', 'Pádel iniciación jueves',  'padel', 'iniciacion', 'adultos',  4, '20:00', 'Pista 2', 'Lucía',  4, 45),
  ('00000000-0000-0000-0001-000000000003', '00000000-0000-0000-0000-000000000001', 'Pádel intermedio martes',  'padel', 'intermedio', 'adultos',  2, '20:00', 'Pista 1', 'Marcos', 4, 45),
  ('00000000-0000-0000-0001-000000000004', '00000000-0000-0000-0000-000000000001', 'Pádel intermedio sábado',  'padel', 'intermedio', 'adultos',  6, '10:00', 'Pista 3', 'Marcos', 4, 45),
  ('00000000-0000-0000-0001-000000000005', '00000000-0000-0000-0000-000000000001', 'Pádel infantil miércoles', 'padel', 'iniciacion', 'infantil', 3, '17:30', 'Pista 2', 'Lucía',  4, 40),
  ('00000000-0000-0000-0001-000000000006', '00000000-0000-0000-0000-000000000001', 'Tenis infantil martes',    'tenis', 'iniciacion', 'infantil', 2, '17:30', 'Pista tenis 1', 'Javier', 6, 40),
  ('00000000-0000-0000-0001-000000000007', '00000000-0000-0000-0000-000000000001', 'Tenis infantil jueves',    'tenis', 'iniciacion', 'infantil', 4, '17:30', 'Pista tenis 1', 'Javier', 6, 40),
  ('00000000-0000-0000-0001-000000000008', '00000000-0000-0000-0000-000000000001', 'Tenis adultos viernes',    'tenis', 'intermedio', 'adultos',  5, '19:00', 'Pista tenis 2', 'Javier', 6, 45);

insert into students (id, club_id, full_name, phone, guardian_name, sport, level) values
  ('00000000-0000-0000-0002-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana García',     '34600000001', null,           'padel', 'intermedio'),
  ('00000000-0000-0000-0002-000000000002', '00000000-0000-0000-0000-000000000001', 'Pedro López',    '34600000002', null,           'padel', 'intermedio'),
  ('00000000-0000-0000-0002-000000000003', '00000000-0000-0000-0000-000000000001', 'Marta Ruiz',     '34600000003', null,           'padel', 'intermedio'),
  ('00000000-0000-0000-0002-000000000004', '00000000-0000-0000-0000-000000000001', 'Luis Fernández', '34600000004', null,           'padel', 'iniciacion'),
  ('00000000-0000-0000-0002-000000000005', '00000000-0000-0000-0000-000000000001', 'Carmen Díaz',    '34600000005', null,           'padel', 'iniciacion'),
  ('00000000-0000-0000-0002-000000000006', '00000000-0000-0000-0000-000000000001', 'Hugo Martín',    '34600000006', 'Elena Martín', 'tenis', 'iniciacion'),
  ('00000000-0000-0000-0002-000000000007', '00000000-0000-0000-0000-000000000001', 'Lola Martín',    '34600000006', 'Elena Martín', 'tenis', 'iniciacion'),
  ('00000000-0000-0000-0002-000000000008', '00000000-0000-0000-0000-000000000001', 'Daniel Sánchez', '34600000007', 'Raúl Sánchez', 'tenis', 'iniciacion'),
  ('00000000-0000-0000-0002-000000000009', '00000000-0000-0000-0000-000000000001', 'Irene Gómez',    '34600000008', null,           'tenis', 'intermedio');

insert into enrollments (club_id, student_id, group_id) values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000001', '00000000-0000-0000-0001-000000000003'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000002', '00000000-0000-0000-0001-000000000003'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000003', '00000000-0000-0000-0001-000000000003'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000003', '00000000-0000-0000-0001-000000000004'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000004', '00000000-0000-0000-0001-000000000001'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000005', '00000000-0000-0000-0001-000000000001'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000006', '00000000-0000-0000-0001-000000000006'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000007', '00000000-0000-0000-0001-000000000006'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000008', '00000000-0000-0000-0001-000000000007'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0002-000000000009', '00000000-0000-0000-0001-000000000008');
