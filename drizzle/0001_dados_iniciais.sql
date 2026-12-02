-- Custom SQL migration file, put your code below! --
-- Categorias iniciais (tela 12) e feriados nacionais usados no ajuste de dia útil.

INSERT INTO categories (id, name, color, sort_order) VALUES
  ('mercado', 'Mercado', '#3451D1', 1),
  ('alimentacao', 'Alimentação e restaurantes', '#C2610F', 2),
  ('delivery', 'Delivery', '#0E7490', 3),
  ('pets', 'Pets', '#7A3FB8', 4),
  ('saude', 'Saúde', '#3451D1', 5),
  ('farmacia', 'Farmácia', '#C2610F', 6),
  ('beleza', 'Beleza e cuidados pessoais', '#0E7490', 7),
  ('roupas', 'Roupas e acessórios', '#7A3FB8', 8),
  ('moradia', 'Moradia', '#3451D1', 9),
  ('transporte', 'Transporte', '#C2610F', 10),
  ('viagens', 'Viagens', '#0E7490', 11),
  ('assinaturas', 'Assinaturas', '#7A3FB8', 12),
  ('lazer', 'Lazer e hobbies', '#3451D1', 13),
  ('educacao', 'Educação', '#C2610F', 14),
  ('trabalho', 'Trabalho', '#0E7490', 15),
  ('impostos', 'Impostos e serviços financeiros', '#7A3FB8', 16),
  ('outros', 'Outros', '#C5CAD3', 17);
--> statement-breakpoint

-- Feriados nacionais e dias sem expediente bancário (Carnaval).
-- Atualizar uma vez por ano. Estaduais e municipais ficam para depois.
INSERT INTO holidays (date, name) VALUES
  ('2026-01-01', 'Confraternização Universal'),
  ('2026-02-16', 'Carnaval'),
  ('2026-02-17', 'Carnaval'),
  ('2026-04-03', 'Sexta-feira Santa'),
  ('2026-04-21', 'Tiradentes'),
  ('2026-05-01', 'Dia do Trabalho'),
  ('2026-06-04', 'Corpus Christi'),
  ('2026-09-07', 'Independência'),
  ('2026-10-12', 'Nossa Senhora Aparecida'),
  ('2026-11-02', 'Finados'),
  ('2026-11-15', 'Proclamação da República'),
  ('2026-11-20', 'Consciência Negra'),
  ('2026-12-25', 'Natal'),
  ('2027-01-01', 'Confraternização Universal'),
  ('2027-02-08', 'Carnaval'),
  ('2027-02-09', 'Carnaval'),
  ('2027-03-26', 'Sexta-feira Santa'),
  ('2027-04-21', 'Tiradentes'),
  ('2027-05-01', 'Dia do Trabalho'),
  ('2027-05-27', 'Corpus Christi'),
  ('2027-09-07', 'Independência'),
  ('2027-10-12', 'Nossa Senhora Aparecida'),
  ('2027-11-02', 'Finados'),
  ('2027-11-15', 'Proclamação da República'),
  ('2027-11-20', 'Consciência Negra'),
  ('2027-12-25', 'Natal');
